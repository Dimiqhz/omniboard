import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiConsumes, ApiOperation, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  DISPLAY_NAME_MAX_LENGTH,
  ORGANIZATION_NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  currentUserProfileSchema,
  loginRequestSchema,
  registerRequestSchema,
  sessionResponseSchema,
  type CurrentUserProfile,
  type SessionResponse,
} from '@omniboard/contracts';
import type { Request, Response } from 'express';
import type { OpenedSession, RefreshedSession } from '../../application/auth/auth-session.js';
import { GetCurrentUserProfileQuery } from '../../application/auth/get-current-user-profile.query.js';
import { LoginCommand } from '../../application/auth/login.command.js';
import { LogoutAllCommand } from '../../application/auth/logout-all.command.js';
import { LogoutCommand } from '../../application/auth/logout.command.js';
import { RefreshSessionCommand } from '../../application/auth/refresh-session.command.js';
import { RegisterUserCommand } from '../../application/auth/register-user.command.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { APP_CONFIG, type AppConfig } from '../../infrastructure/config/app-config.js';
import {
  readRefreshCookie,
  serializeClearedRefreshCookie,
  serializeRefreshCookie,
} from './auth-cookie.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import {
  CONSENT_REQUIRED_MESSAGE,
  RETRY_AFTER_HEADER,
  mapKnownError,
} from './domain-error.filter.js';
import { renderLegalPage, type LegalPageKind } from './legal-pages.js';
import {
  AUTH_STYLESHEET,
  CONSENT_FIELD_ACCEPTED_VALUE,
  CONSENT_FIELD_NAME,
  authPageContentSecurityPolicy,
  renderAuthPage,
  type AuthPageModel,
} from './login-page.js';
import { OriginGuard, OriginPolicy } from './origin-check.js';
import { Public } from './public.decorator.js';
import { RateLimitGuard, clientAddress, type RateLimitScope } from './rate-limit.guard.js';
import { parseRedirectTarget } from './redirect-target.js';
import { ValidationFailedException } from './validation-failed.exception.js';
import { ApiJsonResult } from './openapi-decorators.js';

const AUTH_PAGE_REFERRER_POLICY = 'same-origin';
const LOGIN_FORM_INVALID_MESSAGE = 'Введите email и пароль';
const REGISTER_FORM_INVALID_MESSAGE = 'Проверьте заполнение полей';
const REGISTER_FIELD_MESSAGES: Readonly<Record<string, string>> = {
  email: 'Недопустимый email',
  password: `Пароль должен быть длиной от ${String(PASSWORD_MIN_LENGTH)} до ${String(PASSWORD_MAX_LENGTH)} символов`,
  displayName: `Укажите имя, не длиннее ${String(DISPLAY_NAME_MAX_LENGTH)} символов`,
  organizationName: `Укажите название организации, не длиннее ${String(ORGANIZATION_NAME_MAX_LENGTH)} символов`,
  consentAccepted: CONSENT_REQUIRED_MESSAGE,
};

function formText(body: unknown, name: string): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const value: unknown = Reflect.get(body, name);
  return typeof value === 'string' ? value : undefined;
}

/**
 * Sign-in and registration for both clients: HTML pages served by the API (single sign-on for the
 * workspace and the admin), JSON session endpoints and the shared refresh cookie.
 */
@ApiTags('auth')
@Controller('auth')
@UseGuards(OriginGuard)
export class AuthController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly rateLimits: RateLimitGuard,
  ) {}

  @Get('login.css')
  @Public()
  @ApiOperation({ summary: 'Стили страниц входа и регистрации' })
  @ApiProduces('text/css')
  getStylesheet(@Res() response: Response): void {
    response.type('css').send(AUTH_STYLESHEET);
  }

  @Get('login')
  @Public()
  @ApiOperation({ summary: 'Страница входа; redirect — адрес клиента из белого списка' })
  @ApiProduces('text/html')
  showLogin(@Query('redirect') redirect: unknown, @Res() response: Response): void {
    this.sendPage(response, HttpStatus.OK, {
      kind: 'login',
      redirect: this.requireRedirect(redirect),
    });
  }

  @Get('register')
  @Public()
  @ApiOperation({ summary: 'Страница регистрации; redirect — адрес клиента из белого списка' })
  @ApiProduces('text/html')
  showRegister(@Query('redirect') redirect: unknown, @Res() response: Response): void {
    this.sendPage(response, HttpStatus.OK, {
      kind: 'register',
      redirect: this.requireRedirect(redirect),
    });
  }

  @Get('policy')
  @Public()
  @ApiOperation({ summary: 'Политика обработки данных (черновик); redirect — адрес клиента' })
  @ApiProduces('text/html')
  showPolicy(@Query('redirect') redirect: unknown, @Res() response: Response): void {
    this.sendLegalPage(response, 'policy', redirect);
  }

  @Get('consent')
  @Public()
  @ApiOperation({ summary: 'Согласие на обработку данных (черновик); redirect — адрес клиента' })
  @ApiProduces('text/html')
  showConsent(@Query('redirect') redirect: unknown, @Res() response: Response): void {
    this.sendLegalPage(response, 'consent', redirect);
  }

  @Post('login')
  @Public()
  @OriginPolicy('form')
  @ApiOperation({ summary: 'Вход из формы: 303 на redirect и cookie, при ошибке — та же страница' })
  @ApiConsumes('application/x-www-form-urlencoded')
  @ApiProduces('text/html')
  async submitLogin(@Req() request: Request, @Res() response: Response): Promise<void> {
    const body: unknown = request.body;
    const redirect = this.requireRedirect(formText(body, 'redirect'));
    const email = formText(body, 'email') ?? '';
    const page: AuthPageModel = { kind: 'login', redirect, email };
    const parsed = loginRequestSchema.safeParse({ email, password: formText(body, 'password') });
    if (!parsed.success) {
      this.sendPage(response, HttpStatus.UNPROCESSABLE_ENTITY, {
        ...page,
        message: LOGIN_FORM_INVALID_MESSAGE,
      });
      return;
    }
    const command = new LoginCommand(
      parsed.data.email,
      parsed.data.password,
      clientAddress(request),
      request.headers['user-agent'] ?? '',
    );
    await this.completeSignIn(response, page, () => this.openSession('login', request, command));
  }

  @Post('register')
  @Public()
  @OriginPolicy('form')
  @ApiOperation({
    summary: 'Регистрация из формы: организация, владелец, 303 на redirect и cookie',
  })
  @ApiConsumes('application/x-www-form-urlencoded')
  @ApiProduces('text/html')
  async submitRegister(@Req() request: Request, @Res() response: Response): Promise<void> {
    const body: unknown = request.body;
    const redirect = this.requireRedirect(formText(body, 'redirect'));
    const page: AuthPageModel = {
      kind: 'register',
      redirect,
      email: formText(body, 'email') ?? '',
      displayName: formText(body, 'displayName') ?? '',
      organizationName: formText(body, 'organizationName') ?? '',
    };
    const parsed = registerRequestSchema.safeParse({
      email: formText(body, 'email'),
      password: formText(body, 'password'),
      displayName: formText(body, 'displayName'),
      organizationName: formText(body, 'organizationName'),
      consentAccepted: formText(body, CONSENT_FIELD_NAME) === CONSENT_FIELD_ACCEPTED_VALUE,
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      const message =
        typeof field === 'string'
          ? (REGISTER_FIELD_MESSAGES[field] ?? REGISTER_FORM_INVALID_MESSAGE)
          : REGISTER_FORM_INVALID_MESSAGE;
      const status =
        field === 'consentAccepted' ? HttpStatus.BAD_REQUEST : HttpStatus.UNPROCESSABLE_ENTITY;
      this.sendPage(response, status, { ...page, message });
      return;
    }
    const { email, password, displayName, organizationName, consentAccepted } = parsed.data;
    const command = new RegisterUserCommand(
      email,
      password,
      displayName,
      organizationName,
      consentAccepted,
    );
    await this.completeSignIn(response, page, () => this.openSession('register', request, command));
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @OriginPolicy('cookie')
  @ApiOperation({ summary: 'Новый access JWT по refresh-cookie; ротирует cookie' })
  @ApiJsonResult(HttpStatus.OK, sessionResponseSchema)
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Cookie нет или она недействительна',
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Origin не из белого списка' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    const refreshToken = readRefreshCookie(request.headers.cookie);
    if (refreshToken === undefined) throw new InvalidSessionError('No refresh cookie.');
    const refreshed = await this.commandBus.execute<RefreshSessionCommand, RefreshedSession>(
      new RefreshSessionCommand(refreshToken),
    );
    if (refreshed.refreshToken !== null) {
      response.setHeader('Set-Cookie', serializeRefreshCookie(refreshed.refreshToken));
    }
    return refreshed.session;
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @OriginPolicy('cookie')
  @ApiOperation({ summary: 'Выход: отзывает текущее семейство refresh и очищает cookie' })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Выполнено' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Origin не из белого списка' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.commandBus.execute(new LogoutCommand(readRefreshCookie(request.headers.cookie)));
    response.setHeader('Set-Cookie', serializeClearedRefreshCookie());
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Выход со всех устройств: отзывает все семейства refresh (Bearer)' })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Выполнено' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Access JWT нет или он недействителен',
  })
  async logoutAll(
    @CurrentPrincipal() principal: Principal,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.commandBus.execute(new LogoutAllCommand(principal.userId));
    response.setHeader('Set-Cookie', serializeClearedRefreshCookie());
  }

  @Get('me')
  @ApiOperation({ summary: 'Текущий пользователь и его членства в организациях (Bearer)' })
  @ApiJsonResult(HttpStatus.OK, currentUserProfileSchema)
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Access JWT нет или он недействителен',
  })
  async getCurrentUser(@CurrentPrincipal() principal: Principal): Promise<CurrentUserProfile> {
    return this.queryBus.execute<GetCurrentUserProfileQuery, CurrentUserProfile>(
      new GetCurrentUserProfileQuery(principal.userId),
    );
  }

  /** Runs a sign-in or registration; a domain refusal re-renders the page, success redirects. */
  private async completeSignIn(
    response: Response,
    page: AuthPageModel,
    open: () => Promise<OpenedSession>,
  ): Promise<void> {
    let opened: OpenedSession;
    try {
      opened = await open();
    } catch (error) {
      const refusal = mapKnownError(error);
      if (refusal === undefined) throw error;
      this.sendPage(
        response,
        refusal.status,
        { ...page, message: refusal.message },
        refusal.retryAfterSeconds,
      );
      return;
    }
    response.setHeader('Set-Cookie', serializeRefreshCookie(opened.refreshToken));
    response.redirect(HttpStatus.SEE_OTHER, page.redirect);
  }

  /** Applies the per-address limit first, so that a refused attempt costs no password hashing. */
  private async openSession(
    scope: RateLimitScope,
    request: Request,
    command: LoginCommand | RegisterUserCommand,
  ): Promise<OpenedSession> {
    await this.rateLimits.enforce(scope, request);
    return this.commandBus.execute<LoginCommand | RegisterUserCommand, OpenedSession>(command);
  }

  private sendLegalPage(response: Response, kind: LegalPageKind, redirect: unknown): void {
    const html = renderLegalPage(kind, this.requireRedirect(redirect));
    response.status(HttpStatus.OK);
    this.setPageHeaders(response);
    response.type('html').send(html);
  }

  private sendPage(
    response: Response,
    status: number,
    page: AuthPageModel,
    retryAfterSeconds?: number,
  ): void {
    response.status(status);
    if (retryAfterSeconds !== undefined) {
      response.setHeader(RETRY_AFTER_HEADER, String(retryAfterSeconds));
    }
    this.setPageHeaders(response);
    response.type('html').send(renderAuthPage(page));
  }

  private setPageHeaders(response: Response): void {
    response.setHeader(
      'Content-Security-Policy',
      authPageContentSecurityPolicy(this.config.authAllowedOrigins),
    );
    response.setHeader('Referrer-Policy', AUTH_PAGE_REFERRER_POLICY);
  }

  /**
   * Validates the redirect target on every request that carries it; a bad one gives a 400, never a
   * redirect.
   */
  private requireRedirect(raw: unknown): string {
    const redirect = parseRedirectTarget(raw, this.config.authAllowedOrigins);
    if (redirect === null) throw new ValidationFailedException(['redirect']);
    return redirect;
  }
}
