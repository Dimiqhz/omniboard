import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideEffects } from '@ngrx/effects';
import { provideState, provideStore } from '@ngrx/store';
import type { Member } from '@omniboard/contracts';
import { of } from 'rxjs';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { FORM_FIELD_DEFAULTS_PROVIDER } from '../core/form-field-defaults';
import { RolesEffects } from '../roles/roles.effects';
import { rolesFeature } from '../roles/roles.feature';
import type { ChangeRoleResult } from './change-role-dialog.component';
import { InvitationsEffects } from './invitations.effects';
import { invitationsFeature } from './invitations.feature';
import { MEMBER_SEARCH_DEBOUNCE_MS, MembersPageComponent } from './members-page.component';
import { MembersEffects } from './members.effects';
import { membersFeature } from './members.feature';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const BASE = `${API}/organizations/${ORGANIZATION_ID}`;

const anna: Member = {
  userId: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
  role: 'member',
  customRole: null,
  joinedAt: '2026-11-01T10:00:00.000Z',
};
const maksim: Member = {
  ...anna,
  userId: '7c1d9a52-2b3e-4d6f-8a10-1e2f3a4b5c6d',
  email: 'maksim.odintsov@example.com',
  displayName: 'Максим Одинцов',
  role: 'admin',
  customRole: { id: '8f0d2a14-6c3b-4e57-9a21-5b7c8d9e0f13', name: 'Тимлид' },
};

const page = (items: Member[], total = items.length) => ({ items, total, page: 1, limit: 25 });

const expectVisiblePlaceholder = (
  control: HTMLInputElement,
  placeholder: string,
  label: string,
): void => {
  const field = control.closest('mat-form-field');
  expect(control.placeholder).toBe(placeholder);
  expect(field?.classList.contains('mat-form-field-hide-placeholder')).toBe(false);
  expect(field?.querySelector('mat-label')?.textContent.trim()).toBe(label);
};

describe('MembersPageComponent', () => {
  const openDialog = vi.fn();
  let http: HttpTestingController;
  let fixture: ComponentFixture<MembersPageComponent>;

  beforeEach(() => {
    openDialog.mockReset();
    TestBed.configureTestingModule({
      imports: [MembersPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideState(membersFeature),
        provideState(invitationsFeature),
        provideState(rolesFeature),
        provideEffects(MembersEffects, InvitationsEffects, RolesEffects),
        FORM_FIELD_DEFAULTS_PROVIDER,
        { provide: API_ORIGIN, useValue: API },
        { provide: MatDialog, useValue: { open: openDialog } },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  const membersList = (): TestRequest[] =>
    http.match(
      (request) =>
        request.url === `${BASE}/members` &&
        request.method === 'GET' &&
        request.params.get('limit') !== '1',
    );

  function start(): HTMLElement {
    fixture = TestBed.createComponent(MembersPageComponent);
    fixture.detectChanges();
    const [list] = membersList();
    list?.flush(page([anna, maksim], 38));
    http.expectOne((request) => request.params.get('role') === 'owner').flush(page([], 2));
    http.expectOne(`${BASE}/invitations`).flush({ items: [] });
    http.expectOne(`${BASE}/roles`).flush({ items: [] });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('показывает участников, число подходящих и роли по-русски', () => {
    const element = start();

    const rows = [...element.querySelectorAll('tr.mat-mdc-row')].map((row) =>
      row.textContent.replace(/\s+/g, ' ').trim(),
    );

    expect(element.querySelector('.sub')?.textContent).toBe('38 пользователей');
    expect(rows[0]).toContain('Анна Соколова');
    expect(rows[0]).toContain('Участник');
    expect(rows[1]).toContain('Администратор');
    expect(rows[1]).toContain('Тимлид');
  });

  it('shows a placeholder in the search field', () => {
    const search = start().querySelector<HTMLInputElement>('input[type="search"]');
    if (search === null) throw new Error('нет поля поиска');
    expectVisiblePlaceholder(search, 'Смирнова или anna@company.ru', 'Имя или адрес');
  });

  it('поиск: один запрос после паузы, а не на каждый символ', async () => {
    vi.useFakeTimers();
    const element = start();
    const input = element.querySelector<HTMLInputElement>('input[type="search"]');

    for (const text of ['а', 'ан', 'анн']) {
      if (input === null) throw new Error('нет поля поиска');
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(MEMBER_SEARCH_DEBOUNCE_MS - 100);
    }
    expect(membersList()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(100);
    const requests = membersList();

    expect(requests).toHaveLength(1);
    expect(requests[0]?.request.params.get('q')).toBe('анн');
    expect(requests[0]?.request.params.get('page')).toBe('1');
    requests[0]?.flush(page([anna], 1));
  });

  it('сортировка по колонке отправляет sort и order', () => {
    const element = start();

    element.querySelector<HTMLElement>('th.mat-column-email .mat-sort-header-container')?.click();
    const [request] = membersList();

    expect(request?.request.params.get('sort')).toBe('email');
    expect(request?.request.params.get('order')).toBe('asc');
    request?.flush(page([anna]));
  });

  it('фильтр по роли сбрасывает страницу и отправляет role', () => {
    const element = start();

    element.querySelector<HTMLElement>('.filters mat-select .mat-mdc-select-trigger')?.click();
    fixture.detectChanges();
    const options = [...document.body.querySelectorAll<HTMLElement>('mat-option')];
    options.find((option) => option.textContent.trim() === 'Администратор')?.click();
    fixture.detectChanges();
    const [request] = membersList();

    expect(request?.request.params.get('role')).toBe('admin');
    expect(request?.request.params.get('page')).toBe('1');
    request?.flush(page([maksim]));
  });

  it('переход на другую страницу отправляет page и limit', () => {
    const element = start();

    element.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')?.click();
    const [request] = membersList();

    expect(request?.request.params.get('page')).toBe('2');
    expect(request?.request.params.get('limit')).toBe('25');
    request?.flush(page([anna]));
  });

  it('пустой ответ: подсказка вместо пустой таблицы', () => {
    fixture = TestBed.createComponent(MembersPageComponent);
    fixture.detectChanges();
    membersList()[0]?.flush(page([], 0));
    http.expectOne((request) => request.params.get('role') === 'owner').flush(page([], 1));
    http.expectOne(`${BASE}/invitations`).flush({ items: [] });
    http.expectOne(`${BASE}/roles`).flush({ items: [] });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Никого не найдено');
  });

  describe('смена роли', () => {
    const confirmed: ChangeRoleResult = {
      change: { role: 'viewer' },
      optimistic: { role: 'viewer', customRole: null },
    };

    function clickChangeRole(element: HTMLElement): void {
      element
        .querySelector<HTMLButtonElement>('button[aria-label="Сменить роль: Анна Соколова"]')
        ?.click();
    }

    it('отмена диалога не отправляет запрос и не меняет таблицу', () => {
      openDialog.mockReturnValue({ afterClosed: () => of(undefined) });
      const element = start();

      clickChangeRole(element);
      fixture.detectChanges();

      http.expectNone(`${BASE}/members/${anna.userId}`);
      expect(element.querySelector('tr.mat-mdc-row')?.textContent).toContain('Участник');
    });

    it('подтверждение сразу меняет роль в таблице и отправляет PATCH', () => {
      openDialog.mockReturnValue({ afterClosed: () => of(confirmed) });
      const element = start();

      clickChangeRole(element);
      fixture.detectChanges();

      const request = http.expectOne(`${BASE}/members/${anna.userId}`);
      expect(request.request.body).toEqual({ role: 'viewer' });
      expect(element.querySelector('tr.mat-mdc-row')?.textContent).toContain('Наблюдатель');
      request.flush({ ...anna, role: 'viewer' });
      http.expectOne((candidate) => candidate.params.get('role') === 'owner').flush(page([], 2));
    });

    it('409 откатывает таблицу и показывает сообщение', () => {
      openDialog.mockReturnValue({ afterClosed: () => of(confirmed) });
      const element = start();

      clickChangeRole(element);
      fixture.detectChanges();
      http
        .expectOne(`${BASE}/members/${anna.userId}`)
        .flush(
          { error: { code: 'LAST_OWNER_REQUIRED', message: 'x' } },
          { status: 409, statusText: 'Conflict' },
        );
      fixture.detectChanges();

      expect(element.querySelector('tr.mat-mdc-row')?.textContent).toContain('Участник');
      expect(element.querySelector('[role="alert"]')?.textContent).toContain(
        'должен остаться хотя бы один владелец',
      );
    });
  });
});
