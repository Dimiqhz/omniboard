import type { CreatedInvitation, Invitation } from '@omniboard/contracts';
import { InvitationsActions } from './invitations.actions';
import {
  initialInvitationsState,
  invitationsFeature,
  type InvitationsState,
} from './invitations.feature';

const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  email: 'e.vasileva@example.com',
  role: 'member',
  customRoleId: null,
  createdAt: '2026-11-20T10:00:00.000Z',
  expiresAt: '2026-11-27T10:00:00.000Z',
  ...overrides,
});

const TOKEN = 'A'.repeat(43);
const created = (): CreatedInvitation => ({ invitation: invitation(), token: TOKEN });

const loaded = (items: Invitation[]): InvitationsState =>
  invitationsFeature.reducer(
    initialInvitationsState,
    InvitationsActions.loadSucceeded({ invitations: items }),
  );

describe('invitations reducer', () => {
  it('opened → loading, loadSucceeded → loaded, новые сверху', () => {
    const older = invitation({
      id: 'a0000000-0000-4000-8000-000000000001',
      createdAt: '2026-11-01T10:00:00.000Z',
    });

    const state = loaded([older, invitation()]);

    expect(
      invitationsFeature.reducer(initialInvitationsState, InvitationsActions.opened()).status,
    ).toBe('loading');
    expect(state.status).toBe('loaded');
    expect(state.ids).toEqual([invitation().id, older.id]);
  });

  it('loadFailed: статус failed и сообщение', () => {
    const state = invitationsFeature.reducer(
      initialInvitationsState,
      InvitationsActions.loadFailed({ message: 'Сервер недоступен' }),
    );

    expect(state).toMatchObject({ status: 'failed', errorMessage: 'Сервер недоступен' });
  });

  it('createRequested: блокирует повторную отправку и сбрасывает прошлую ссылку', () => {
    const withLink = invitationsFeature.reducer(
      loaded([]),
      InvitationsActions.createSucceeded({ created: created() }),
    );

    const state = invitationsFeature.reducer(
      withLink,
      InvitationsActions.createRequested({ request: { email: 'x@example.com', role: 'member' } }),
    );

    expect(state).toMatchObject({ isCreating: true, issued: null, errorMessage: null });
  });

  it('createSucceeded: приглашение в списке, токен отдельно и только в issued', () => {
    const state = invitationsFeature.reducer(
      loaded([]),
      InvitationsActions.createSucceeded({ created: created() }),
    );

    expect(state.entities[invitation().id]).toEqual(invitation());
    expect(state.issued).toEqual({ email: invitation().email, token: TOKEN });
    expect(JSON.stringify(state.entities)).not.toContain(TOKEN);
    expect(state.isCreating).toBe(false);
  });

  it('issuedLinkDismissed: ссылка показана один раз и забывается', () => {
    const withLink = invitationsFeature.reducer(
      loaded([]),
      InvitationsActions.createSucceeded({ created: created() }),
    );

    const state = invitationsFeature.reducer(withLink, InvitationsActions.issuedLinkDismissed());

    expect(state.issued).toBeNull();
    expect(JSON.stringify(state)).not.toContain(TOKEN);
  });

  it('createFailed: разблокирует форму и показывает ошибку', () => {
    const creating = invitationsFeature.reducer(
      loaded([]),
      InvitationsActions.createRequested({ request: { email: 'x@example.com', role: 'member' } }),
    );

    const state = invitationsFeature.reducer(
      creating,
      InvitationsActions.createFailed({ message: 'Этот пользователь уже состоит в организации' }),
    );

    expect(state).toMatchObject({
      isCreating: false,
      errorMessage: 'Этот пользователь уже состоит в организации',
    });
  });

  it('revokeSucceeded убирает приглашение; revokeFailed оставляет и показывает ошибку', () => {
    const removed = invitationsFeature.reducer(
      loaded([invitation()]),
      InvitationsActions.revokeSucceeded({ invitationId: invitation().id }),
    );
    const failed = invitationsFeature.reducer(
      loaded([invitation()]),
      InvitationsActions.revokeFailed({ message: 'Запись не найдена' }),
    );

    expect(removed.ids).toEqual([]);
    expect(failed.ids).toEqual([invitation().id]);
    expect(failed.errorMessage).toBe('Запись не найдена');
  });
});
