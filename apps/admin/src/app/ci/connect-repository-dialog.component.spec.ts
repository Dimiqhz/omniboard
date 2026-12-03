import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import type { CiConnection } from '@omniboard/contracts';
import { API_ORIGIN } from '../auth/api-origin.token';
import { FORM_FIELD_DEFAULTS_PROVIDER } from '../core/form-field-defaults';
import { CurrentOrganization } from '../core/organization/current-organization.service';
import { CiEffects } from './ci.effects';
import { ciFeature, initialCiState } from './ci.feature';
import {
  CI_REPOSITORY_PLACEHOLDER,
  ConnectRepositoryDialogComponent,
} from './connect-repository-dialog.component';

const API = 'https://api.omniboard.devstand24.ru';
const ORGANIZATION_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const URL = `${API}/projects/${PROJECT_ID}/ci-connection`;

const connected = (provider: 'github' | 'gitlab', repository: string): CiConnection => ({
  id: '7c3d2e41-5f60-4a97-8b18-2e9d0a4c6f35',
  projectId: PROJECT_ID,
  provider,
  repository,
  createdAt: '2026-12-01T09:00:00.000Z',
});

describe('ConnectRepositoryDialogComponent', () => {
  const close = vi.fn();
  let http: HttpTestingController;
  let fixture: ComponentFixture<ConnectRepositoryDialogComponent>;
  let component: ConnectRepositoryDialogComponent;
  let element: HTMLElement;

  beforeEach(() => {
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [ConnectRepositoryDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore(
          { [ciFeature.name]: ciFeature.reducer },
          { initialState: { [ciFeature.name]: { ...initialCiState, projectId: PROJECT_ID } } },
        ),
        provideEffects(CiEffects),
        FORM_FIELD_DEFAULTS_PROVIDER,
        { provide: API_ORIGIN, useValue: API },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    TestBed.inject(CurrentOrganization).select(ORGANIZATION_ID);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ConnectRepositoryDialogComponent);
    component = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
  });

  const text = (): string => element.textContent.replace(/\s+/g, ' ');
  const submitButton = (): HTMLButtonElement =>
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent.includes('Подключить'),
    ) as HTMLButtonElement;

  it('shows the repository placeholder on an empty field', () => {
    const repository = element.querySelector<HTMLInputElement>(
      'input[formcontrolname="repository"]',
    );
    const field = repository?.closest('mat-form-field');
    expect(repository?.placeholder).toBe(CI_REPOSITORY_PLACEHOLDER);
    expect(field?.classList.contains('mat-form-field-hide-placeholder')).toBe(false);
    expect(field?.querySelector('mat-label')?.textContent.trim()).toBe('Репозиторий');
  });

  it('поля токена нет: он задаётся в окружении сервера', () => {
    expect(element.querySelector('input[type="password"]')).toBeNull();
    expect(text()).toContain('Токен доступа задаётся в окружении сервера');
  });

  it('пустой репозиторий: ошибка «Укажите репозиторий», запроса нет', () => {
    submitButton().click();
    fixture.detectChanges();

    expect(text()).toContain('Укажите репозиторий');
    http.expectNone(URL);
  });

  it('неверный путь: ошибка формата, запроса нет', () => {
    component.form.controls.repository.setValue('https://evil.example/x/y');
    submitButton().click();
    fixture.detectChanges();

    expect(text()).toContain('Формат: владелец/имя');
    http.expectNone(URL);
  });

  it('смена провайдера перепроверяет репозиторий', () => {
    component.form.controls.repository.setValue('acme/platform/api');
    expect(component.form.controls.repository.invalid).toBe(true);

    component.form.controls.provider.setValue('gitlab');

    expect(component.form.controls.repository.valid).toBe(true);
    component.form.controls.provider.setValue('github');
    expect(component.form.controls.repository.invalid).toBe(true);
  });

  it('верная форма: PUT с провайдером и репозиторием, по успеху диалог закрывается', () => {
    component.form.setValue({ provider: 'gitlab', repository: 'acme/platform/api' });

    submitButton().click();
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ provider: 'gitlab', repository: 'acme/platform/api' });
    request.flush(connected('gitlab', 'acme/platform/api'));

    expect(close).toHaveBeenCalledOnce();
  });

  it('повторное нажатие, пока запрос идёт, второго запроса не создаёт', () => {
    component.form.setValue({ provider: 'github', repository: 'acme/app' });

    submitButton().click();
    submitButton().click();

    http.expectOne(URL).flush(connected('github', 'acme/app'));
  });

  it('ошибка API: сообщение в форме, диалог открыт, кнопка снова доступна', () => {
    component.form.setValue({ provider: 'github', repository: 'acme/app' });

    submitButton().click();
    http.expectOne(URL).flush(null, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent.trim()).toBe(
      'Недостаточно прав для этого действия',
    );
    expect(close).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);
  });
});
