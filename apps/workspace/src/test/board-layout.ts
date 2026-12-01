/**
 * Stub dimensions needed because jsdom does no layout, while the virtualizer and dnd-kit depend on
 * sizes: card list viewport, row height and the rectangles of columns, lists and cards.
 */
export const LIST_HEIGHT = 600;
export const ROW_HEIGHT = 96;
const COLUMN_WIDTH = 260;
const COLUMN_STEP = 300;
const HEADER_HEIGHT = 40;

function isElement(element: Element, selector: string): boolean {
  return element.matches(selector);
}

function columnIndexOf(element: Element): number {
  const column = element.closest('.ob-column');
  const siblings = column?.parentElement?.children;
  return siblings === undefined || column === null ? 0 : Array.from(siblings).indexOf(column);
}

function rectOf(element: Element): DOMRect {
  if (isElement(element, '.ob-card--overlay')) {
    const source = document.querySelector('.ob-card--dragging');
    if (source !== null) return rectOf(source);
  }
  let x = 0;
  let y = 0;
  let width = 0;
  let height = 0;
  if (isElement(element, '.ob-card-list')) {
    x = columnIndexOf(element) * COLUMN_STEP;
    y = HEADER_HEIGHT;
    width = COLUMN_WIDTH;
    height = LIST_HEIGHT;
  } else if (isElement(element, '[data-card-id]')) {
    const row = element.closest<HTMLElement>('.ob-card-list__row');
    x = columnIndexOf(element) * COLUMN_STEP;
    y = HEADER_HEIGHT + Number(row?.dataset.index ?? 0) * ROW_HEIGHT;
    width = COLUMN_WIDTH;
    height = ROW_HEIGHT;
  }
  return new DOMRect(x, y, width, height);
}

/** Installs the size stubs and returns a function that removes them. */
export function stubBoardLayout(): () => void {
  const clientHeight = vi
    .spyOn(Element.prototype, 'clientHeight', 'get')
    .mockImplementation(function (this: Element) {
      return isElement(this, '.ob-card-list') ? LIST_HEIGHT : 0;
    });
  const clientWidth = vi
    .spyOn(Element.prototype, 'clientWidth', 'get')
    .mockImplementation(function (this: Element) {
      return isElement(this, '.ob-card-list') ? COLUMN_WIDTH : 0;
    });
  const offsetHeight = vi
    .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    .mockImplementation(function (this: HTMLElement) {
      return isElement(this, '.ob-card-list__row') ? ROW_HEIGHT : 0;
    });
  const boundingRect = vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      return rectOf(this);
    });
  return () => {
    clientHeight.mockRestore();
    clientWidth.mockRestore();
    offsetHeight.mockRestore();
    boundingRect.mockRestore();
  };
}
