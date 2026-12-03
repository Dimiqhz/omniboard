import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { provideEffects } from '@ngrx/effects';
import { provideState, provideStore, Store } from '@ngrx/store';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { FORM_FIELD_DEFAULTS_PROVIDER } from '../core/form-field-defaults';
import { WORKSPACE_ORIGIN } from '../shell/workspace-origin.token';
import { rolesFeature } from '../roles/roles.feature';
import { InvitationsEffects } from './invitations.effects';
import { InvitationsActions } from './invitations.actions';
import { invitationsFeature } from './invitations.feature';
import { InviteDialogComponent } from './invite-dialog.component';

const API = 'https://api.omniboard.devstand24.ru';
const WORKSPACE = 'https://omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const URL = `${API}/organizations/${ORGANIZATION_ID}/invitations`;
const TOKEN = 'C'.repeat(43);

const invitation = {
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  email: 'e.vasileva@example.com',
  role: 'member',
  customRoleId: null,
  createdAt: '2026-11-20T10:00:00.000Z',
  expiresAt: '2026-11-27T10:00:00.000Z',
};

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

describe('InviteDialogComponent', () => {
  const copy = vi.fn<(text: string) => boolean>();
  const close = vi.fn();
  let http: HttpTestingController;
  let fixture: ComponentFixture<InviteDialogComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    copy.mockReset().mockReturnValue(true);
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [InviteDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideState(invitationsFeature),
        provideState(rolesFeature),
        provideEffects(InvitationsEffects),
        FORM_FIELD_DEFAULTS_PROVIDER,
        { provide: API_ORIGIN, useValue: API },
        { provide: WORKSPACE_ORIGIN, useValue: WORKSPACE },
        { provide: MatDialogRef, useValue: { close } },
        { provide: Clipboard, useValue: { copy } },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(InviteDialogComponent);
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    http.verify();
  });

  const button = (label: string) =>
    [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent.trim() === label,
    );

  it('shows a placeholder in the email field', () => {
    const email = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[type="email"]',
    );
    if (email === null) throw new Error('нет поля почты');
    expectVisiblePlaceholder(email, 'name@company.ru', 'Почта');
  });

  it('пустая и некорректная почта не отправляются', () => {
    expect(button('Создать приглашение')?.disabled).toBe(true);

    fixture.componentInstance.form.controls.email.setValue('не-почта');
    fixture.detectChanges();
    expect(button('Создать приглашение')?.disabled).toBe(true);

    fixture.componentInstance.submit();
    http.expectNone(URL);
  });

  it('слишком длинная почта не проходит проверку длины', () => {
    fixture.componentInstance.form.controls.email.setValue(`${'a'.repeat(250)}@example.com`);

    expect(fixture.componentInstance.form.controls.email.hasError('maxlength')).toBe(true);
  });

  it('создание: POST с почтой и ролью, затем ссылка с токеном и копирование', () => {
    fixture.componentInstance.form.patchValue({ email: 'e.vasileva@example.com', role: 'viewer' });
    fixture.detectChanges();

    button('Создать приглашение')?.click();
    const request = http.expectOne(URL);
    expect(request.request.body).toEqual({ email: 'e.vasileva@example.com', role: 'viewer' });
    request.flush({ invitation, token: TOKEN });
    fixture.detectChanges();

    const link = element.querySelector<HTMLInputElement>('input.link');
    expect(link?.value).toBe(`${WORKSPACE}/invitations/accept#token=${TOKEN}`);
    expect(element.textContent).toContain('больше не будет показана');

    button('Скопировать ссылку')?.click();
    fixture.detectChanges();

    expect(copy).toHaveBeenCalledWith(`${WORKSPACE}/invitations/accept#token=${TOKEN}`);
    expect(element.querySelector('[role="status"]')?.textContent).toContain('скопирована');
  });

  it('после закрытия ссылки токен исчезает из состояния', () => {
    const store = TestBed.inject(Store);
    fixture.componentInstance.form.patchValue({ email: 'e.vasileva@example.com' });
    fixture.componentInstance.submit();
    http.expectOne(URL).flush({ invitation, token: TOKEN });
    expect(store.selectSignal(invitationsFeature.selectIssued)()?.token).toBe(TOKEN);

    store.dispatch(InvitationsActions.issuedLinkDismissed());
    fixture.detectChanges();

    expect(store.selectSignal(invitationsFeature.selectIssued)()).toBeNull();
    expect(element.querySelector('input.link')).toBeNull();
  });

  it('409 PLAN_LIMIT_EXCEEDED: сообщение о лимите мест, ссылка не показана', () => {
    fixture.componentInstance.form.patchValue({ email: 'e.vasileva@example.com' });

    fixture.componentInstance.submit();
    http.expectOne(URL).flush(
      {
        error: {
          code: 'PLAN_LIMIT_EXCEEDED',
          message: 'x',
          details: { resource: 'seats', limit: 5, plan: 'free' },
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('лимит мест');
    expect(element.querySelector('input.link')).toBeNull();
  });

  it('«Отмена» закрывает диалог', () => {
    button('Отмена')?.click();

    expect(close).toHaveBeenCalledTimes(1);
  });
});
