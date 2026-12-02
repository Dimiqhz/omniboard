import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import type { Action } from '@ngrx/store';
import type { Invitation } from '@omniboard/contracts';
import { Subject } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { InvitationsActions } from './invitations.actions';
import { InvitationsEffects } from './invitations.effects';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const URL = `${API}/organizations/${ORGANIZATION_ID}/invitations`;

const invitation: Invitation = {
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  email: 'e.vasileva@example.com',
  role: 'member',
  customRoleId: null,
  createdAt: '2026-11-20T10:00:00.000Z',
  expiresAt: '2026-11-27T10:00:00.000Z',
};
const TOKEN = 'B'.repeat(43);

describe('InvitationsEffects', () => {
  let actions$: Subject<Action>;
  let effects: InvitationsEffects;
  let http: HttpTestingController;
  let results: Action[];

  beforeEach(() => {
    actions$ = new Subject<Action>();
    results = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockActions(() => actions$),
        { provide: API_ORIGIN, useValue: API },
        InvitationsEffects,
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    effects = TestBed.inject(InvitationsEffects);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('load$: GET invitations → loadSucceeded', () => {
    effects.load$.subscribe((action) => results.push(action));

    actions$.next(InvitationsActions.opened());
    http.expectOne(URL).flush({ items: [invitation] });

    expect(results).toEqual([InvitationsActions.loadSucceeded({ invitations: [invitation] })]);
  });

  it('create$: POST → createSucceeded с токеном из ответа', () => {
    effects.create$.subscribe((action) => results.push(action));
    const request = { email: 'e.vasileva@example.com', role: 'member' } as const;

    actions$.next(InvitationsActions.createRequested({ request }));
    const call = http.expectOne(URL);
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual(request);
    call.flush({ invitation, token: TOKEN });

    expect(results).toEqual([
      InvitationsActions.createSucceeded({ created: { invitation, token: TOKEN } }),
    ]);
  });

  it('create$: токен не по контракту — createFailed, а не падение потока', () => {
    effects.create$.subscribe((action) => results.push(action));

    actions$.next(
      InvitationsActions.createRequested({ request: { email: 'x@example.com', role: 'member' } }),
    );
    http.expectOne(URL).flush({ invitation, token: 'коротко' });

    expect(results.map((action) => action.type)).toEqual([InvitationsActions.createFailed.type]);
  });

  it('create$: PLAN_LIMIT_EXCEEDED показывается как лимит мест', () => {
    effects.create$.subscribe((action) => results.push(action));

    actions$.next(
      InvitationsActions.createRequested({ request: { email: 'x@example.com', role: 'member' } }),
    );
    http.expectOne(URL).flush(
      {
        error: {
          code: 'PLAN_LIMIT_EXCEEDED',
          message: 'internal',
          details: { resource: 'seats', limit: 5, plan: 'free' },
        },
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(results).toEqual([
      InvitationsActions.createFailed({
        message: 'Достигнут лимит мест тарифа. Перейдите на тариф побольше в разделе «Биллинг»',
      }),
    ]);
  });

  it('create$: двойной клик не создаёт второе приглашение, пока идёт первое', () => {
    effects.create$.subscribe((action) => results.push(action));
    const request = { email: 'x@example.com', role: 'member' } as const;

    actions$.next(InvitationsActions.createRequested({ request }));
    actions$.next(InvitationsActions.createRequested({ request }));

    http.expectOne(URL).flush({ invitation, token: TOKEN });
    expect(results).toHaveLength(1);
  });

  it('revoke$: DELETE по id → revokeSucceeded; сбой → revokeFailed', () => {
    effects.revoke$.subscribe((action) => results.push(action));

    actions$.next(InvitationsActions.revokeRequested({ invitationId: invitation.id }));
    http
      .expectOne(`${URL}/${invitation.id}`)
      .flush(null, { status: 204, statusText: 'No Content' });
    actions$.next(InvitationsActions.revokeRequested({ invitationId: invitation.id }));
    http.expectOne(`${URL}/${invitation.id}`).flush({}, { status: 403, statusText: 'Forbidden' });

    expect(results).toEqual([
      InvitationsActions.revokeSucceeded({ invitationId: invitation.id }),
      InvitationsActions.revokeFailed({ message: 'Недостаточно прав для этого действия' }),
    ]);
  });
});
