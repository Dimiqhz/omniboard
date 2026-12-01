import { chatPath, parseChatRoute } from './chat-location';

const CHANNEL = '00000000-0000-4000-8000-000000000031';

describe('parseChatRoute', () => {
  it('разбирает раздел без канала и с каналом', () => {
    expect(parseChatRoute('/chat')).toEqual({ channelId: null });
    expect(parseChatRoute('/chat/')).toEqual({ channelId: null });
    expect(parseChatRoute(`/chat/${CHANNEL}`)).toEqual({ channelId: CHANNEL });
  });

  it('отвергает идентификатор не в форме UUID и чужие адреса', () => {
    expect(parseChatRoute('/chat/general')).toBeNull();
    expect(parseChatRoute(`/chat/${CHANNEL}/x`)).toBeNull();
    expect(parseChatRoute('/chatter')).toBeNull();
    expect(parseChatRoute('/board')).toBeNull();
  });

  it('строит адрес, который сам же разбирает', () => {
    expect(parseChatRoute(chatPath(CHANNEL))).toEqual({ channelId: CHANNEL });
    expect(chatPath()).toBe('/chat');
  });
});
