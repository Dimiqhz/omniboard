import { buildInvitationLink } from './invitation-link';

describe('buildInvitationLink', () => {
  it('токен во фрагменте, а не в строке запроса', () => {
    const link = buildInvitationLink('https://omniboard.devstand24.ru', 'abc_DEF-123');

    const url = new URL(link);

    expect(url.origin).toBe('https://omniboard.devstand24.ru');
    expect(url.pathname).toBe('/invitations/accept');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#token=abc_DEF-123');
  });
});
