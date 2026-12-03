import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideEffects } from '@ngrx/effects';
import { provideState, provideStore } from '@ngrx/store';
import type { ProjectSummary } from '@omniboard/contracts';
import { API_ORIGIN } from '../auth/api-origin.token';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { FORM_FIELD_DEFAULTS_PROVIDER } from '../core/form-field-defaults';
import { WORKSPACE_ORIGIN } from '../shell/workspace-origin.token';
import { PROJECTS_EMPTY_TEXT, ProjectsPageComponent } from './projects-page.component';
import { ProjectsEffects } from './projects.effects';
import { projectsFeature } from './projects.feature';

const API = 'https://api.omniboard.devstand24.ru';
const WORKSPACE = 'https://app.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const BOARD_ID = '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35';
const URL = `${API}/projects`;

const existing: ProjectSummary = {
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  organizationId: ORGANIZATION_ID,
  key: 'MOB',
  name: 'Мобильное приложение',
  boards: [{ id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', name: 'Спринт 12' }],
};
const created: ProjectSummary = {
  id: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  organizationId: ORGANIZATION_ID,
  key: 'PLAT',
  name: 'Платформа',
  boards: [{ id: BOARD_ID, name: 'Основная' }],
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

describe('ProjectsPageComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ProjectsPageComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ProjectsPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(),
        provideState(projectsFeature),
        provideEffects(ProjectsEffects),
        FORM_FIELD_DEFAULTS_PROVIDER,
        { provide: API_ORIGIN, useValue: API },
        { provide: WORKSPACE_ORIGIN, useValue: WORKSPACE },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  const text = (): string => element.textContent.replace(/\s+/g, ' ');

  function open(items: readonly ProjectSummary[] = [existing]): void {
    fixture = TestBed.createComponent(ProjectsPageComponent);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne(URL).flush({ items });
    fixture.detectChanges();
  }

  function fill(name: string, key: string): void {
    const inputs = element.querySelectorAll<HTMLInputElement>('form input');
    const [nameInput, keyInput] = [inputs[0], inputs[1]];
    if (nameInput === undefined || keyInput === undefined) throw new Error('form fields missing');
    nameInput.value = name;
    nameInput.dispatchEvent(new Event('input'));
    keyInput.value = key;
    keyInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  const submitButton = (): HTMLButtonElement => {
    const button = element.querySelector<HTMLButtonElement>('form button[type="submit"]');
    if (button === null) throw new Error('submit button missing');
    return button;
  };

  it('до ответа показывает «загрузка»', () => {
    fixture = TestBed.createComponent(ProjectsPageComponent);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    expect(text()).toContain('Загружаем проекты…');
    http.expectOne(URL).flush({ items: [] });
  });

  it('показывает проекты организации: ключ, название, доски со ссылкой в workspace', () => {
    open();

    const row = element.querySelector('tbody tr');
    const cells = [...(row?.querySelectorAll('td') ?? [])].map((cell) =>
      cell.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(cells).toEqual(['MOB', 'Мобильное приложение', '1 доска:Спринт 12']);
    expect(row?.querySelector('a')?.getAttribute('href')).toBe(
      `${WORKSPACE}/boards/${existing.boards[0]?.id ?? ''}`,
    );
  });

  it('без проектов показывает пустое состояние', () => {
    open([]);

    expect(text()).toContain(PROJECTS_EMPTY_TEXT);
    expect(element.querySelector('table')).toBeNull();
  });

  it('shows a placeholder in the name and key fields', () => {
    open();

    const name = element.querySelector<HTMLInputElement>('input[formcontrolname="name"]');
    const key = element.querySelector<HTMLInputElement>('input[formcontrolname="key"]');
    if (name === null || key === null) throw new Error('нет полей названия и ключа');
    expectVisiblePlaceholder(name, 'Мобильное приложение', 'Название');
    expectVisiblePlaceholder(key, 'MOB', 'Ключ');
  });

  it('кнопка «Создать проект» недоступна, пока форма не заполнена верно', () => {
    open();

    expect(submitButton().disabled).toBe(true);
    fill('Платформа', 'plat');
    expect(submitButton().disabled).toBe(true);
    element.querySelectorAll<HTMLInputElement>('form input')[1]?.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(text()).toContain('Ключ — от 2 до 10 заглавных латинских букв');
    fill('Платформа', 'PLAT');
    expect(submitButton().disabled).toBe(false);
  });

  it('отправка: POST с названием, ключом и организацией, затем ссылка «Открыть доску в workspace»', () => {
    open();
    fill('  Платформа  ', 'PLAT');

    submitButton().click();
    const call = http.expectOne(URL);
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({
      name: 'Платформа',
      key: 'PLAT',
      organizationId: ORGANIZATION_ID,
    });
    call.flush(created, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    const link = element.querySelector<HTMLAnchorElement>('.done a');
    expect(link?.textContent.trim()).toBe('Открыть доску в workspace');
    expect(link?.getAttribute('href')).toBe(`${WORKSPACE}/boards/${BOARD_ID}`);
    expect(element.querySelector('form')).toBeNull();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('«Создать ещё один» возвращает пустую форму', () => {
    open();
    fill('Платформа', 'PLAT');
    submitButton().click();
    http.expectOne(URL).flush(created, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('.done button')?.click();
    fixture.detectChanges();

    const inputs = element.querySelectorAll<HTMLInputElement>('form input');
    expect([inputs[0]?.value, inputs[1]?.value]).toEqual(['', '']);
  });

  it('повтор ключа: 409 показывает сообщение, форма остаётся с введёнными данными', () => {
    open();
    fill('Другое', 'MOB');

    submitButton().click();
    http
      .expectOne(URL)
      .flush(
        { error: { code: 'PROJECT_KEY_TAKEN', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();

    expect(element.querySelector('.error')?.textContent.trim()).toBe(
      'Проект с таким ключом уже есть',
    );
    expect(element.querySelector<HTMLInputElement>('form input')?.value).toBe('Другое');
    expect(submitButton().disabled).toBe(false);
  });

  it('ошибка загрузки: сообщение и «Повторить» перезапрашивает список', () => {
    fixture = TestBed.createComponent(ProjectsPageComponent);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(element.querySelector('.banner')?.getAttribute('role')).toBe('alert');

    element.querySelector<HTMLButtonElement>('.banner button')?.click();
    http.expectOne(URL).flush({ items: [existing] });
    fixture.detectChanges();

    expect(element.querySelector('.banner')).toBeNull();
    expect(text()).toContain('Мобильное приложение');
  });
});
