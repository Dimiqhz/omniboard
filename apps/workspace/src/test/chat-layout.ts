/**
 * Stub layout needed because jsdom reports zero scroll height: gives the chat timeline a viewport,
 * a height based on message count and a persistent `scrollTop`.
 */
export const LOG_VIEWPORT = 300;
export const MESSAGE_HEIGHT = 100;

const LOG_SELECTOR = '.ob-message-log__list';

function isLog(element: Element): boolean {
  return element.matches(LOG_SELECTOR);
}

/** Installs the stubs and returns a function that removes them. */
export function stubChatLayout(): () => void {
  const scrollTops = new WeakMap<Element, number>();
  const scrollHeight = vi
    .spyOn(Element.prototype, 'scrollHeight', 'get')
    .mockImplementation(function (this: Element) {
      return isLog(this) ? this.querySelectorAll('li.ob-message').length * MESSAGE_HEIGHT : 0;
    });
  const clientHeight = vi
    .spyOn(Element.prototype, 'clientHeight', 'get')
    .mockImplementation(function (this: Element) {
      return isLog(this) ? LOG_VIEWPORT : 0;
    });
  const scrollTop = vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (
    this: Element,
  ) {
    return scrollTops.get(this) ?? 0;
  });
  const setScrollTop = vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (
    this: Element,
    value: number,
  ) {
    scrollTops.set(this, value);
  });
  return () => {
    scrollHeight.mockRestore();
    clientHeight.mockRestore();
    scrollTop.mockRestore();
    setScrollTop.mockRestore();
  };
}
