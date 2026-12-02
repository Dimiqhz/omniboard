import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { InvalidateCiRunsCommand } from '../../application/ci/invalidate-ci-runs.command.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { WebhookSignatureInvalidError } from '../../domain/errors/webhook-signature-invalid.error.js';
import { APP_CONFIG, type AppConfig } from '../../infrastructure/config/app-config.js';
import {
  isValidGithubSignature,
  isValidGitlabToken,
} from '../../infrastructure/ci/webhook-signature.js';
import { Public } from './public.decorator.js';
import { RateLimit, RateLimitGuard } from './rate-limit.guard.js';
import { ValidationFailedException } from './validation-failed.exception.js';

const connectionIdSchema = z.uuid();
const GITHUB_SIGNATURE_HEADER = 'x-hub-signature-256';
const GITLAB_TOKEN_HEADER = 'x-gitlab-token';

/**
 * Anonymous provider webhooks, authenticated only by the signature; an authentic delivery just
 * drops the cached runs of the connection in the path, and the body is never parsed or stored.
 * Without a secret the route answers 404; wrong, malformed and missing signatures all get the same
 * 401.
 */
@ApiTags('ci')
@Controller('webhooks')
@Public()
@UseGuards(RateLimitGuard)
export class CiWebhooksController {
  constructor(
    private readonly commandBus: CommandBus,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('github/:connectionId')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit('webhook')
  @ApiOperation({ summary: 'Вебхук GitHub: подпись X-Hub-Signature-256, сбрасывает кэш прогонов' })
  @ApiResponse({ status: HttpStatus.ACCEPTED, description: 'Принято' })
  async github(
    @Param('connectionId') connectionId: string,
    @Req() request: RawBodyRequest<Request>,
    @Headers(GITHUB_SIGNATURE_HEADER) signature: string | undefined,
  ): Promise<void> {
    const secret = this.config.githubWebhookSecret;
    if (secret === undefined) throw new NotFoundError('The GitHub webhook is not enabled.');
    const { rawBody } = request;
    if (rawBody === undefined || !isValidGithubSignature(secret, rawBody, signature)) {
      throw new WebhookSignatureInvalidError('The webhook signature is not valid.');
    }
    await this.invalidate(connectionId);
  }

  @Post('gitlab/:connectionId')
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit('webhook')
  @ApiOperation({ summary: 'Вебхук GitLab: токен X-Gitlab-Token, сбрасывает кэш прогонов' })
  @ApiResponse({ status: HttpStatus.ACCEPTED, description: 'Принято' })
  async gitlab(
    @Param('connectionId') connectionId: string,
    @Headers(GITLAB_TOKEN_HEADER) token: string | undefined,
  ): Promise<void> {
    const secret = this.config.gitlabWebhookToken;
    if (secret === undefined) throw new NotFoundError('The GitLab webhook is not enabled.');
    if (!isValidGitlabToken(secret, token)) {
      throw new WebhookSignatureInvalidError('The webhook token is not valid.');
    }
    await this.invalidate(connectionId);
  }

  /**
   * The path parameter is checked after the signature, so the caller learns nothing before proving
   * knowledge of the secret.
   */
  private async invalidate(connectionId: string): Promise<void> {
    if (!connectionIdSchema.safeParse(connectionId).success) {
      throw new ValidationFailedException(['connectionId']);
    }
    await this.commandBus.execute(new InvalidateCiRunsCommand(connectionId));
  }
}
