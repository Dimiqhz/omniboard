import { buildTokensStylesheet } from '@omniboard/tokens';

export const TOKENS_STYLE_ATTRIBUTE = 'data-ob-tokens';

const installedDocuments = new WeakSet<Document>();

/**
 * Installs the token CSS variables, preferring a constructed stylesheet so that `style-src
 * 'unsafe-inline'` is not required; otherwise adds one `<style>` element. Repeated calls duplicate
 * nothing.
 */
export function installTokenStyles(doc: Document): void {
  if (installedDocuments.has(doc)) return;
  installedDocuments.add(doc);
  const css = buildTokensStylesheet();
  const view = doc.defaultView;
  if (view !== null && 'adoptedStyleSheets' in doc && typeof view.CSSStyleSheet === 'function') {
    try {
      const sheet = new view.CSSStyleSheet();
      sheet.replaceSync(css);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      return;
    } catch {}
  }
  const style = doc.createElement('style');
  style.setAttribute(TOKENS_STYLE_ATTRIBUTE, '');
  style.textContent = css;
  doc.head.append(style);
}
