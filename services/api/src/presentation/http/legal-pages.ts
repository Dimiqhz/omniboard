import { CONSENT_PAGE_PATH, POLICY_PAGE_PATH, renderHtmlDocument } from './login-page.js';
import { escapeHtml } from './html-escape.js';

export type LegalPageKind = 'policy' | 'consent';

interface LegalSection {
  readonly heading?: string;
  readonly paragraphs?: readonly string[];
  readonly items?: readonly string[];
}

interface LegalDocument {
  readonly title: string;
  readonly sections: readonly LegalSection[];
  readonly otherKind: LegalPageKind;
  readonly otherTitle: string;
}

const REVISION_DATE_ISO = '2026-11-28';
const REVISION_DATE_TEXT = '28 ноября 2026';
const DRAFT_NOTE = 'Черновик. Окончательный текст утверждает юрист.';
const LOGIN_PATH = '/auth/login';

const DOCUMENTS: Readonly<Record<LegalPageKind, LegalDocument>> = {
  policy: {
    title: 'Политика обработки данных',
    otherKind: 'consent',
    otherTitle: 'Согласие на обработку данных',
    sections: [
      {
        heading: 'Оператор',
        paragraphs: [
          'Оператор данных: [нужно: наименование, ИНН, ОГРН и адрес оператора]. По вопросам о данных пишите на [нужно: адрес почты для обращений].',
        ],
      },
      {
        heading: 'Какие данные собираем',
        items: [
          'Имя и рабочая почта.',
          'Название организации и роль в ней.',
          'Пароль в виде хеша.',
          'Почта коллеги, которого вы приглашаете: её вводит администратор до того, как приглашённый даст своё согласие.',
          '[нужно: переписка и содержимое карточек и схем]',
          '[нужно: действия в продукте: присутствие, аналитика]',
          '[нужно: данные из подключённых репозиториев]',
          '[нужно: технические данные входа: перечень от разработки]',
        ],
      },
      {
        heading: 'Зачем',
        paragraphs: [
          'Чтобы создать учётную запись, пустить вас в Рабочее пространство и Администрирование и отправлять служебные письма: приглашение и ссылку для нового пароля.',
        ],
      },
      {
        heading: 'Где хранятся',
        paragraphs: ['[нужно: подтвердить размещение серверов и баз данных в России]'],
      },
      { heading: 'Как долго', paragraphs: ['[нужно: сроки хранения и удаления данных]'] },
      {
        heading: 'Ваши права',
        paragraphs: [
          'Отозвать согласие, узнать, какие данные хранятся, или потребовать удалить их можно обращением к оператору. Порядок и срок ответа: [нужно: от юриста].',
        ],
      },
    ],
  },
  consent: {
    title: 'Согласие на обработку персональных данных',
    otherKind: 'policy',
    otherTitle: 'Политика обработки данных',
    sections: [
      {
        paragraphs: [
          'Я даю согласие оператору ([нужно: наименование и адрес оператора]) на обработку моих персональных данных на условиях ниже.',
        ],
      },
      {
        heading: 'Какие данные',
        paragraphs: [
          'Имя, рабочая почта, название организации, роль, хеш пароля. Дополнительно: [нужно: переписка и содержимое карточек и схем], [нужно: действия в продукте: присутствие, аналитика], [нужно: данные из подключённых репозиториев].',
        ],
      },
      {
        heading: 'Зачем',
        paragraphs: [
          'Создание и ведение учётной записи, доступ в Рабочее пространство и Администрирование, служебные письма.',
        ],
      },
      {
        heading: 'Что делаем с данными',
        paragraphs: [
          'Собираем, записываем, храним, уточняем, используем, удаляем. Передача третьим лицам: [нужно: перечень получателей от юриста].',
        ],
      },
      {
        heading: 'Срок и отзыв',
        paragraphs: [
          'Согласие действует, пока есть учётная запись: [нужно: срок от юриста]. Отозвать его можно в любой момент обращением к оператору на [нужно: адрес почты для обращений]. Что будет с учётной записью после отзыва: [нужно: от юриста].',
        ],
      },
    ],
  },
};

const PLACEHOLDER_PATTERN = /(\[нужно:[^\]]*\])/;

function renderText(text: string): string {
  return text
    .split(PLACEHOLDER_PATTERN)
    .map((part) =>
      PLACEHOLDER_PATTERN.test(part)
        ? `<span class="need">${escapeHtml(part)}</span>`
        : escapeHtml(part),
    )
    .join('');
}

function renderSection(section: LegalSection): string {
  const heading = section.heading === undefined ? '' : `<h2>${escapeHtml(section.heading)}</h2>`;
  const paragraphs = (section.paragraphs ?? []).map((text) => `<p>${renderText(text)}</p>`);
  const items = section.items?.map((text) => `<li>${renderText(text)}</li>`) ?? [];
  const list = items.length === 0 ? '' : `<ul>${items.join('')}</ul>`;
  return `${heading}${paragraphs.join('')}${list}`;
}

const PAGE_PATHS: Readonly<Record<LegalPageKind, string>> = {
  policy: POLICY_PAGE_PATH,
  consent: CONSENT_PAGE_PATH,
};

/**
 * Renders a document page; `redirect` is the validated client address, kept so links can lead back
 * to the forms.
 */
export function renderLegalPage(kind: LegalPageKind, redirect: string): string {
  const legalDocument = DOCUMENTS[kind];
  const query = `?redirect=${encodeURIComponent(redirect)}`;
  const otherHref = `${PAGE_PATHS[legalDocument.otherKind]}${query}`;
  return renderHtmlDocument(
    legalDocument.title,
    `<main class="doc">
<div class="brand">OmniBoard</div>
<article class="body">
<h1>${escapeHtml(legalDocument.title)}</h1>
<p class="doc-meta">Редакция от <time datetime="${REVISION_DATE_ISO}">${REVISION_DATE_TEXT}</time></p>
<p class="doc-note" role="note">${escapeHtml(DRAFT_NOTE)}</p>
${legalDocument.sections.map(renderSection).join('\n')}
<div class="foot">
<a class="doc-link" href="${escapeHtml(otherHref)}">${escapeHtml(legalDocument.otherTitle)}</a>
<br><a class="doc-link" href="${escapeHtml(`${LOGIN_PATH}${query}`)}">Вернуться ко входу</a>
</div>
</article>
</main>`,
  );
}
