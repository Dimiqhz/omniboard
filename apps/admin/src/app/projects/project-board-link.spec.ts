import { buildBoardLink } from './project-board-link';

describe('buildBoardLink', () => {
  it('ведёт на доску в workspace', () => {
    expect(buildBoardLink('https://app.omniboard.devstand24.ru', 'b1')).toBe(
      'https://app.omniboard.devstand24.ru/boards/b1',
    );
  });

  it('экранирует идентификатор в пути', () => {
    expect(buildBoardLink('https://app.example.test', 'a/b?c')).toBe(
      'https://app.example.test/boards/a%2Fb%3Fc',
    );
  });
});
