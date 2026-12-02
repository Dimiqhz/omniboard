import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ORIGIN } from '../../auth/api-origin.token';
import { CurrentOrganization, OrganizationNotSelectedError } from './current-organization.service';
import {
  ORGANIZATION_CHOICE_STORAGE,
  type OrganizationChoiceStorage,
} from './organization-choice-storage';

const API = 'https://api.omniboard.devstand24.ru';
const ME_URL = `${API}/auth/me`;
const NORTH_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const SOUTH_ID = 'c4e8a2b6-7d13-4f50-9a8e-1b6d3c5f7e20';

const user = {
  id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
  email: 'anna.sokolova@example.com',
  displayName: 'Анна Соколова',
};
const north = { organizationId: NORTH_ID, organizationName: 'Северный контур', role: 'owner' };
const south = { organizationId: SOUTH_ID, organizationName: 'Южный цех', role: 'admin' };

describe('CurrentOrganization', () => {
  let http: HttpTestingController;
  let remembered: string | null;
  const storage: OrganizationChoiceStorage = {
    read: () => remembered,
    write: (organizationId) => {
      remembered = organizationId;
    },
  };

  beforeEach(() => {
    remembered = null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_ORIGIN, useValue: API },
        { provide: ORGANIZATION_CHOICE_STORAGE, useValue: storage },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  async function loadWith(memberships: readonly object[]): Promise<CurrentOrganization> {
    const organization = TestBed.inject(CurrentOrganization);
    const loading = organization.load();
    http.expectOne(ME_URL).flush({ ...user, memberships });
    await loading;
    return organization;
  }

  it('пока организация не выбрана, require() — типизированная ошибка', () => {
    const organization = TestBed.inject(CurrentOrganization);

    expect(organization.isKnown()).toBe(false);
    expect(() => organization.require()).toThrow(OrganizationNotSelectedError);
  });

  it('после select() отдаёт выбранный id', () => {
    const organization = TestBed.inject(CurrentOrganization);

    organization.select(NORTH_ID);

    expect(organization.isKnown()).toBe(true);
    expect(organization.require()).toBe(NORTH_ID);
  });

  it('при одном членстве выбирает его сама и не предлагает переключатель', async () => {
    const organization = await loadWith([north]);

    expect(organization.status()).toBe('ready');
    expect(organization.require()).toBe(NORTH_ID);
    expect(organization.current()?.organizationName).toBe('Северный контур');
    expect(organization.canSwitch()).toBe(false);
  });

  it('запрашивает /auth/me методом GET', async () => {
    const organization = TestBed.inject(CurrentOrganization);
    const loading = organization.load();

    const request = http.expectOne(ME_URL);
    expect(request.request.method).toBe('GET');
    expect(organization.status()).toBe('loading');
    request.flush({ ...user, memberships: [north] });
    await loading;
  });

  it('при нескольких членствах без запомненного выбора берёт первое и включает переключатель', async () => {
    const organization = await loadWith([north, south]);

    expect(organization.require()).toBe(NORTH_ID);
    expect(organization.canSwitch()).toBe(true);
    expect(organization.memberships()).toHaveLength(2);
  });

  it('берёт запомненную организацию, если пользователь в ней состоит', async () => {
    remembered = SOUTH_ID;

    const organization = await loadWith([north, south]);

    expect(organization.require()).toBe(SOUTH_ID);
  });

  it('игнорирует запомненную организацию, из которой пользователь вышел', async () => {
    remembered = SOUTH_ID;

    const organization = await loadWith([north]);

    expect(organization.require()).toBe(NORTH_ID);
  });

  it('choose() переключает организацию и запоминает выбор', async () => {
    const organization = await loadWith([north, south]);

    organization.choose(SOUTH_ID);

    expect(organization.require()).toBe(SOUTH_ID);
    expect(remembered).toBe(SOUTH_ID);
  });

  it('choose() не принимает id, которого нет среди членств, и ничего не запоминает', async () => {
    const organization = await loadWith([north, south]);

    organization.choose('7e9d1c3b-2a4f-4b6d-8c0e-9f1a3b5d7c2e');

    expect(organization.require()).toBe(NORTH_ID);
    expect(remembered).toBeNull();
  });

  it('при пустом списке членств статус empty и организация не выбрана', async () => {
    const organization = await loadWith([]);

    expect(organization.status()).toBe('empty');
    expect(organization.isKnown()).toBe(false);
  });

  it('при ошибке сервера статус failed, повторная загрузка восстанавливает', async () => {
    const organization = TestBed.inject(CurrentOrganization);
    const failing = organization.load();
    http.expectOne(ME_URL).flush({}, { status: 503, statusText: 'Unavailable' });
    await failing;

    expect(organization.status()).toBe('failed');
    expect(organization.isKnown()).toBe(false);

    const retry = organization.load();
    http.expectOne(ME_URL).flush({ ...user, memberships: [north] });
    await retry;
    expect(organization.status()).toBe('ready');
  });

  it('ответ не по контракту (роль вне списка) — failed, организация не выбирается', async () => {
    const organization = await loadWith([{ ...north, role: 'root' }]);

    expect(organization.status()).toBe('failed');
    expect(organization.isKnown()).toBe(false);
  });
});
