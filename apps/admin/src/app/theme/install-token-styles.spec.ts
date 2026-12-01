import { buildTokensStylesheet } from '@omniboard/tokens';
import { TOKENS_STYLE_ATTRIBUTE, installTokenStyles } from './install-token-styles';

function freshDocument(): Document {
  return document.implementation.createHTMLDocument('tokens');
}

describe('installTokenStyles', () => {
  it('подключает токены обеих тем один раз, повторный вызов ничего не дублирует', () => {
    const doc = freshDocument();

    installTokenStyles(doc);
    installTokenStyles(doc);

    const styles = doc.head.querySelectorAll(`style[${TOKENS_STYLE_ATTRIBUTE}]`);
    expect(styles).toHaveLength(1);
    expect(styles[0]?.textContent).toBe(buildTokensStylesheet());
    expect(styles[0]?.textContent).toContain('[data-theme="light"]');
    expect(styles[0]?.textContent).toContain('--ob-color-accent-fill');
  });

  it('использует конструируемую таблицу стилей, если браузер её поддерживает', () => {
    const doc = freshDocument();
    const replaceSync = vi.fn();
    const fakeView = {
      CSSStyleSheet: class {
        replaceSync = replaceSync;
      },
    };
    Object.defineProperty(doc, 'defaultView', { value: fakeView });
    Object.defineProperty(doc, 'adoptedStyleSheets', { value: [], writable: true });

    installTokenStyles(doc);

    expect(replaceSync).toHaveBeenCalledWith(buildTokensStylesheet());
    expect(doc.adoptedStyleSheets).toHaveLength(1);
    expect(doc.head.querySelector('style')).toBeNull();
  });
});
