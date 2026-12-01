import { THEME_TOKENS } from '@omniboard/tokens';
import { installTokenStyles, TOKENS_STYLE_ATTRIBUTE } from './install-tokens';

function createDocument(): Document {
  return document.implementation.createHTMLDocument('tokens');
}

describe('installTokenStyles', () => {
  it('добавляет <style> с переменными обеих тем, если конструируемых таблиц нет', () => {
    const doc = createDocument();

    installTokenStyles(doc);

    const style = doc.head.querySelector(`style[${TOKENS_STYLE_ATTRIBUTE}]`);
    expect(style?.textContent).toContain(
      `--ob-color-bg-page: ${THEME_TOKENS.dark.color['bg-page']};`,
    );
    expect(style?.textContent).toContain('[data-theme="light"]');
  });

  it('не дублирует стили при повторном вызове', () => {
    const doc = createDocument();

    installTokenStyles(doc);
    installTokenStyles(doc);

    expect(doc.head.querySelectorAll(`style[${TOKENS_STYLE_ATTRIBUTE}]`)).toHaveLength(1);
  });

  it('использует конструируемую таблицу стилей, когда браузер её поддерживает', () => {
    const doc = createDocument();
    const replaceSync = vi.fn<(css: string) => void>();
    class FakeSheet {
      replaceSync = replaceSync;
    }
    const fakeView = { CSSStyleSheet: FakeSheet };
    Object.defineProperty(doc, 'defaultView', { value: fakeView, configurable: true });
    Object.defineProperty(doc, 'adoptedStyleSheets', {
      value: [],
      writable: true,
      configurable: true,
    });

    installTokenStyles(doc);

    expect(replaceSync).toHaveBeenCalledWith(expect.stringContaining('--ob-color-bg-page'));
    expect(doc.adoptedStyleSheets).toHaveLength(1);
    expect(doc.head.querySelector('style')).toBeNull();
  });
});
