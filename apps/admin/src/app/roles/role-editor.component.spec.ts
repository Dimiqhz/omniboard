import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideState, provideStore } from '@ngrx/store';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { FORM_FIELD_DEFAULTS_PROVIDER } from '../core/form-field-defaults';
import { ROLE_NAME_CHECK_DEBOUNCE_MS } from './role-name-available.validator';
import { RoleEditorComponent, type RoleDraft } from './role-editor.component';
import type { RoleView } from './role-view';
import { rolesFeature } from './roles.feature';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const NAME_URL = `${API}/organizations/${ORGANIZATION_ID}/roles/name-available`;
const ROLE_ID = '8f0d2a14-6c3b-4e57-9a21-5b7c8d9e0f13';

const teamLead: RoleView = {
  key: ROLE_ID,
  id: ROLE_ID,
  name: 'Тимлид',
  permissions: ['board:view', 'canvas:view', 'canvas:update'],
  isSystem: false,
  memberCount: 2,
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

describe('RoleEditorComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<RoleEditorComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RoleEditorComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideState(rolesFeature),
        FORM_FIELD_DEFAULTS_PROVIDER,
        { provide: API_ORIGIN, useValue: API },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  function render(role: RoleView): HTMLElement {
    fixture = TestBed.createComponent(RoleEditorComponent);
    fixture.componentRef.setInput('role', role);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const saveButton = (element: HTMLElement) =>
    [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent.trim() === 'Сохранить',
    );

  it('shows a placeholder in the role name field', () => {
    const name = render(teamLead).querySelector<HTMLInputElement>('input[formcontrolname="name"]');
    if (name === null) throw new Error('нет поля названия роли');
    expectVisiblePlaceholder(name, 'Ревьюер релизов', 'Название роли');
  });

  it('показывает матрицу 7 × 4 с правами роли', () => {
    const element = render(teamLead);

    const checkboxes = element.querySelectorAll('tbody mat-checkbox');
    const checked = element.querySelectorAll('tbody mat-checkbox.mat-mdc-checkbox-checked');

    expect(checkboxes).toHaveLength(28);
    expect(checked).toHaveLength(3);
  });

  it('изменение без просмотра раздела: сообщение как в прототипе и сохранить нельзя', () => {
    const element = render(teamLead);

    fixture.componentInstance
      .form()
      .controls.permissions.controls.canvas.controls.view.setValue(false);
    fixture.componentInstance.form().markAsDirty();
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Изменение требует просмотра: включите просмотр раздела «Холст»',
    );
    expect(saveButton(element)?.disabled).toBe(true);
  });

  it('системная роль только для чтения: флажки заблокированы, кнопки сохранения нет', () => {
    const element = render({
      key: 'system:viewer',
      id: null,
      name: 'Наблюдатель',
      permissions: ['board:view', 'canvas:view', 'chat:view'],
      isSystem: true,
      memberCount: null,
    });

    const enabled = element.querySelectorAll('tbody input[type="checkbox"]:not([disabled])');

    expect(enabled).toHaveLength(0);
    expect(saveButton(element)).toBeUndefined();
    expect(element.textContent).toContain('права нельзя менять');
  });

  it('занятое имя: после паузы проверка на сервере и сообщение под полем', () => {
    vi.useFakeTimers();
    const element = render(teamLead);
    const name = fixture.componentInstance.form().controls.name;

    name.setValue('Разработчик');
    name.markAsTouched();
    vi.advanceTimersByTime(ROLE_NAME_CHECK_DEBOUNCE_MS);
    const request = http.expectOne((candidate) => candidate.url === NAME_URL);
    expect(request.request.params.get('name')).toBe('Разработчик');
    expect(request.request.params.get('exceptRoleId')).toBe(ROLE_ID);
    request.flush({ isAvailable: false });
    fixture.detectChanges();

    expect(element.querySelector('mat-error')?.textContent).toContain(
      'Роль с таким названием уже есть',
    );
    expect(saveButton(element)?.disabled).toBe(true);
  });

  it('корректная правка: сохранить отдаёт название и права в порядке матрицы', () => {
    vi.useFakeTimers();
    const element = render(teamLead);
    const saved: RoleDraft[] = [];
    fixture.componentInstance.saved.subscribe((draft) => saved.push(draft));
    const form = fixture.componentInstance.form();

    form.controls.name.setValue('  Старший тимлид ');
    form.controls.permissions.controls.chat.controls.view.setValue(true);
    form.markAsDirty();
    vi.advanceTimersByTime(ROLE_NAME_CHECK_DEBOUNCE_MS);
    http.expectOne((candidate) => candidate.url === NAME_URL).flush({ isAvailable: true });
    fixture.detectChanges();
    saveButton(element)?.click();

    expect(saved).toEqual([
      {
        name: 'Старший тимлид',
        permissions: ['board:view', 'canvas:view', 'canvas:update', 'chat:view'],
      },
    ]);
  });

  it('«Отмена» возвращает исходные значения', () => {
    const element = render(teamLead);
    fixture.componentInstance.form().controls.name.setValue('Другое имя');

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent.trim() === 'Отмена')
      ?.click();

    expect(fixture.componentInstance.form().controls.name.value).toBe('Тимлид');
  });
});
