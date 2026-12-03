import {
  DISPLAY_NAME_MAX_LENGTH,
  ORGANIZATION_NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '@omniboard/contracts';
import { escapeHtml } from './html-escape.js';

export type AuthPageKind = 'login' | 'register';

export interface AuthPageModel {
  readonly kind: AuthPageKind;
  /** The validated client address the form returns to; sent in a hidden field. */
  readonly redirect: string;
  /** What the user typed into the email field; the password is never echoed. */
  readonly email?: string;
  readonly displayName?: string;
  readonly organizationName?: string;
  readonly message?: string;
}

export const AUTH_STYLESHEET_PATH = '/auth/login.css';
/** Documents linked from the registration form; each takes the same `redirect` as the forms. */
export const POLICY_PAGE_PATH = '/auth/policy';
export const CONSENT_PAGE_PATH = '/auth/consent';
export const CONSENT_FIELD_NAME = 'consent';
export const CONSENT_FIELD_ACCEPTED_VALUE = 'on';

const AUTH_PATHS: Readonly<Record<AuthPageKind, string>> = {
  login: '/auth/login',
  register: '/auth/register',
};

/**
 * CSP header of the page: `style-src 'self'` allows only the stylesheet, with no inline style or
 * script. `form-action` lists the client origins because Chrome also applies it to the redirect
 * after the POST.
 */
export function authPageContentSecurityPolicy(allowedOrigins: readonly string[]): string {
  return [
    "default-src 'none'",
    "style-src 'self'",
    `form-action ${["'self'", ...allowedOrigins].join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join('; ');
}

const DARK_TOKENS: Readonly<Record<string, string>> = {
  'bg-page': '#0B0D10',
  'bg-raised': '#181B21',
  'bg-base': '#14171C',
  'bg-sunken': '#101317',
  'bg-hover': '#1C2026',
  'border-default': '#2B3139',
  'border-strong': '#68717D',
  'text-primary': '#ECEAE4',
  'text-muted': '#9CA3AD',
  'accent-fill': '#F2A33A',
  'accent-fill-hover': '#F5B35C',
  'accent-fill-active': '#E0922A',
  'text-on-accent': '#14171C',
  'status-danger': '#F0605D',
  'focus-ring': '#ECEAE4',
};

const LIGHT_TOKENS: Readonly<Record<string, string>> = {
  'bg-page': '#E6E4DD',
  'bg-raised': '#FAF9F6',
  'bg-base': '#F4F3EF',
  'bg-sunken': '#ECEBE5',
  'bg-hover': '#E9E8E1',
  'border-default': '#D6D4CC',
  'border-strong': '#85898F',
  'text-primary': '#1A1D22',
  'text-muted': '#5A616B',
  'accent-fill': '#F2A33A',
  'accent-fill-hover': '#E9972A',
  'accent-fill-active': '#DB8A1D',
  'text-on-accent': '#1A1D22',
  'status-danger': '#B3342F',
  'focus-ring': '#1A1D22',
};

function customProperties(tokens: Readonly<Record<string, string>>): string {
  return Object.entries(tokens)
    .map(([name, value]) => `--${name}:${value};`)
    .join('');
}

export const AUTH_STYLESHEET = `:root{${customProperties(DARK_TOKENS)}color-scheme:dark}
@media (prefers-color-scheme:light){:root{${customProperties(LIGHT_TOKENS)}color-scheme:light}}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg-page);color:var(--text-primary);font:14px/20px "Golos Text",system-ui,sans-serif}
main{width:100%;max-width:440px;border:1px solid var(--border-strong);background:var(--bg-raised)}
.brand{padding:8px 12px;border-bottom:1px solid var(--border-strong);color:var(--text-muted);font:500 12px/16px "JetBrains Mono",ui-monospace,monospace}
.body{padding:28px}
h1{margin:0 0 24px;font:600 22px/26px "JetBrains Mono",ui-monospace,monospace;letter-spacing:-.02em}
form{display:flex;flex-direction:column;gap:14px}
label{display:flex;flex-direction:column;gap:6px;font-weight:500}
.hint{color:var(--text-muted);font-size:12px;line-height:16px;font-weight:400}
input:not([type=checkbox]){width:100%;height:40px;padding:0 12px;border:1px solid var(--border-strong);border-radius:4px;background:var(--bg-base);color:inherit;font:inherit}
input::placeholder{color:var(--text-muted);opacity:1}
input:not([type=checkbox]):hover,input:not([type=checkbox]):focus{border-color:var(--text-primary)}
:is(a,button,input):focus-visible{outline:2px solid var(--focus-ring);outline-offset:2px}
button{height:42px;margin-top:6px;border:1px solid var(--accent-fill);border-radius:4px;background:var(--accent-fill);color:var(--text-on-accent);font:500 14px/20px inherit;cursor:pointer}
button:hover{background:var(--accent-fill-hover);border-color:var(--accent-fill-hover)}
button:active{background:var(--accent-fill-active);border-color:var(--accent-fill-active)}
.error{margin:0 0 18px;padding:12px 16px;border:1px solid var(--status-danger);background:var(--bg-base);font-weight:500}
.switch{display:inline-block;margin-top:18px;color:var(--text-primary);text-underline-offset:3px}
.consent{display:flex;flex-direction:column;gap:4px}
.consent label{flex-direction:row;align-items:flex-start;gap:10px;font-weight:400}
.consent input{flex:none;width:18px;height:18px;margin:1px 0 0;accent-color:var(--accent-fill)}
.consent-links{display:flex;flex-direction:column;gap:2px;margin-left:28px}
.doc-link{color:var(--text-primary);font-size:13px;line-height:20px;text-underline-offset:3px}
.foot{margin-top:18px;padding-top:12px;border-top:1px solid var(--border-default)}
.doc{max-width:680px}
.doc .body{padding:28px 32px 32px}
.doc h2{margin:28px 0 8px;font:600 16px/24px "Golos Text",system-ui,sans-serif}
.doc p,.doc li{margin:0 0 8px}
.doc ul{margin:0 0 8px;padding-left:20px}
.doc-meta{color:var(--text-muted);font:500 12px/16px "JetBrains Mono",ui-monospace,monospace}
.doc-note{padding:10px 12px;border:1px solid var(--border-strong);background:var(--bg-sunken)}
.need{padding:0 4px;border:1px dashed var(--border-strong);background:var(--bg-sunken);font:500 12px/16px "JetBrains Mono",ui-monospace,monospace;overflow-wrap:anywhere}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

function textField(options: {
  readonly label: string;
  readonly name: string;
  readonly type: string;
  readonly autocomplete: string;
  readonly placeholder: string;
  readonly value?: string;
  readonly maxLength: number;
  readonly minLength?: number;
  readonly hint?: string;
  readonly isAutofocus?: boolean;
}): string {
  const value = options.value === undefined ? '' : ` value="${escapeHtml(options.value)}"`;
  const minLength =
    options.minLength === undefined ? '' : ` minlength="${String(options.minLength)}"`;
  const hint =
    options.hint === undefined ? '' : `<span class="hint">${escapeHtml(options.hint)}</span>`;
  const autofocus = options.isAutofocus === true ? ' autofocus' : '';
  return (
    `<label>${escapeHtml(options.label)}${hint}` +
    `<input type="${options.type}" name="${options.name}" autocomplete="${options.autocomplete}"` +
    ` placeholder="${escapeHtml(options.placeholder)}"` +
    `${value} maxlength="${String(options.maxLength)}"${minLength} required${autofocus}></label>`
  );
}

const EMAIL_MAX_LENGTH = 254;
const EMAIL_PLACEHOLDER = 'name@company.ru';
const PASSWORD_PLACEHOLDER = `Не меньше ${String(PASSWORD_MIN_LENGTH)} символов`;

function documentHref(path: string, redirect: string): string {
  return `${path}?redirect=${encodeURIComponent(redirect)}`;
}

function consentField(redirect: string): string {
  const link = (path: string, text: string): string =>
    `<a class="doc-link" href="${escapeHtml(documentHref(path, redirect))}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  return (
    `<div class="consent"><label>` +
    `<input type="checkbox" name="${CONSENT_FIELD_NAME}" value="${CONSENT_FIELD_ACCEPTED_VALUE}" required>` +
    `<span>Согласен на обработку моих персональных данных</span></label>` +
    `<div class="consent-links">${link(POLICY_PAGE_PATH, 'Политика обработки данных')}` +
    `${link(CONSENT_PAGE_PATH, 'Согласие на обработку данных')}</div></div>`
  );
}

function loginFields(model: AuthPageModel): string {
  return [
    textField({
      label: 'Email',
      name: 'email',
      type: 'email',
      autocomplete: 'username',
      placeholder: EMAIL_PLACEHOLDER,
      value: model.email,
      maxLength: EMAIL_MAX_LENGTH,
      isAutofocus: true,
    }),
    textField({
      label: 'Пароль',
      name: 'password',
      type: 'password',
      autocomplete: 'current-password',
      placeholder: PASSWORD_PLACEHOLDER,
      maxLength: PASSWORD_MAX_LENGTH,
    }),
  ].join('');
}

function registerFields(model: AuthPageModel): string {
  return [
    textField({
      label: 'Ваше имя',
      name: 'displayName',
      type: 'text',
      autocomplete: 'name',
      placeholder: 'Анна Смирнова',
      value: model.displayName,
      maxLength: DISPLAY_NAME_MAX_LENGTH,
      isAutofocus: true,
    }),
    textField({
      label: 'Название организации',
      name: 'organizationName',
      type: 'text',
      autocomplete: 'organization',
      placeholder: 'Вектор Софт',
      value: model.organizationName,
      maxLength: ORGANIZATION_NAME_MAX_LENGTH,
    }),
    textField({
      label: 'Email',
      name: 'email',
      type: 'email',
      autocomplete: 'username',
      placeholder: EMAIL_PLACEHOLDER,
      value: model.email,
      maxLength: EMAIL_MAX_LENGTH,
    }),
    textField({
      label: 'Пароль',
      name: 'password',
      type: 'password',
      autocomplete: 'new-password',
      placeholder: PASSWORD_PLACEHOLDER,
      maxLength: PASSWORD_MAX_LENGTH,
      minLength: PASSWORD_MIN_LENGTH,
      hint: `От ${String(PASSWORD_MIN_LENGTH)} до ${String(PASSWORD_MAX_LENGTH)} символов`,
    }),
    consentField(model.redirect),
  ].join('');
}

const PAGE_TEXTS: Readonly<
  Record<
    AuthPageKind,
    { title: string; submit: string; switchText: string; switchTo: AuthPageKind }
  >
> = {
  login: {
    title: 'Вход',
    submit: 'Войти',
    switchText: 'Создать аккаунт',
    switchTo: 'register',
  },
  register: {
    title: 'Регистрация',
    submit: 'Создать аккаунт',
    switchText: 'Уже есть аккаунт? Войти',
    switchTo: 'login',
  },
};

/**
 * Renders the head and stylesheet link shared by forms and documents; `mainHtml` must already be
 * HTML-encoded by the caller.
 */
export function renderHtmlDocument(title: string, mainHtml: string): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>${escapeHtml(title)} — OmniBoard</title>
<link rel="stylesheet" href="${AUTH_STYLESHEET_PATH}">
</head>
<body>
${mainHtml}
</body>
</html>
`;
}

/** Link under the form to the policy page, which links on to the consent. */
export function policyFooter(redirect: string): string {
  return `<div class="foot"><a class="doc-link" href="${escapeHtml(documentHref(POLICY_PAGE_PATH, redirect))}">Политика обработки данных</a></div>`;
}

/** Renders the whole page; every non-constant value is encoded by `escapeHtml`. */
export function renderAuthPage(model: AuthPageModel): string {
  const texts = PAGE_TEXTS[model.kind];
  const fields = model.kind === 'login' ? loginFields(model) : registerFields(model);
  const message =
    model.message === undefined
      ? ''
      : `<p class="error" role="alert">${escapeHtml(model.message)}</p>`;
  const switchHref = `${AUTH_PATHS[texts.switchTo]}?redirect=${encodeURIComponent(model.redirect)}`;
  return renderHtmlDocument(
    texts.title,
    `<main>
<div class="brand">OmniBoard</div>
<div class="body">
<h1>${escapeHtml(texts.title)}</h1>
${message}<form method="post" action="${AUTH_PATHS[model.kind]}">
<input type="hidden" name="redirect" value="${escapeHtml(model.redirect)}">
${fields}
<button type="submit">${escapeHtml(texts.submit)}</button>
</form>
<a class="switch" href="${escapeHtml(switchHref)}">${escapeHtml(texts.switchText)}</a>
${policyFooter(model.redirect)}
</div>
</main>`,
  );
}
