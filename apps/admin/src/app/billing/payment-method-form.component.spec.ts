import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FORM_FIELD_DEFAULTS_PROVIDER } from '../core/form-field-defaults';
import { CARD_DEMO_NOTICE, PaymentMethodFormComponent } from './payment-method-form.component';

const VALID = {
  number: '4242 4242 4242 4242',
  expiry: '08/29',
  cvc: '123',
  holder: 'Анна Соколова',
};

describe('PaymentMethodFormComponent', () => {
  let fixture: ComponentFixture<PaymentMethodFormComponent>;
  let element: HTMLElement;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1));
    TestBed.configureTestingModule({
      imports: [PaymentMethodFormComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), FORM_FIELD_DEFAULTS_PROVIDER],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PaymentMethodFormComponent);
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
    vi.restoreAllMocks();
  });

  const input = (autocomplete: string): HTMLInputElement => {
    const found = element.querySelector<HTMLInputElement>(`input[autocomplete="${autocomplete}"]`);
    if (found === null) throw new Error(`нет поля ${autocomplete}`);
    return found;
  };

  function fill(values: Partial<typeof VALID>): void {
    const data = { ...VALID, ...values };
    const fields: [string, string][] = [
      ['cc-number', data.number],
      ['cc-exp', data.expiry],
      ['cc-csc', data.cvc],
      ['cc-name', data.holder],
    ];
    for (const [autocomplete, value] of fields) {
      const field = input(autocomplete);
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
  }

  it('shows a placeholder in every card field', () => {
    const fields: [string, string, string][] = [
      ['cc-number', '0000 0000 0000 0000', 'Номер карты'],
      ['cc-exp', 'ММ/ГГ', 'Срок действия'],
      ['cc-csc', '123', 'Код CVC'],
      ['cc-name', 'IVAN IVANOV', 'Имя держателя'],
    ];
    for (const [autocomplete, placeholder, label] of fields) {
      const control = input(autocomplete);
      const field = control.closest('mat-form-field');
      expect(control.placeholder).toBe(placeholder);
      expect(field?.classList.contains('mat-form-field-hide-placeholder')).toBe(false);
      expect(field?.querySelector('mat-label')?.textContent.trim()).toBe(label);
    }
  });

  function submit(): void {
    element.querySelector('form')?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  const text = (): string => element.textContent.replace(/\s+/g, ' ');

  it('поля помечены autocomplete cc-number, cc-exp, cc-csc, cc-name', () => {
    for (const autocomplete of ['cc-number', 'cc-exp', 'cc-csc', 'cc-name']) {
      expect(input(autocomplete)).toBeTruthy();
    }
  });

  it('верные данные: показывает «Демо: данные карты не отправлены», HTTP-запросов нет', () => {
    fill({});
    submit();

    expect(text()).toContain(CARD_DEMO_NOTICE);
    expect(CARD_DEMO_NOTICE).toBe('Демо: данные карты не отправлены');
    http.expectNone(() => true);
  });

  it('после проверки поля пусты: номер карты нигде не остаётся', () => {
    fill({});
    submit();

    expect(input('cc-number').value).toBe('');
    expect(input('cc-csc').value).toBe('');
    expect(fixture.componentInstance.form.getRawValue()).toEqual({
      number: '',
      expiry: '',
      cvc: '',
      holder: '',
    });
  });

  it('не пишет ни в localStorage, ни в sessionStorage', () => {
    const local = vi.spyOn(Storage.prototype, 'setItem');

    fill({});
    submit();

    expect(local).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('пустая форма: ошибки у всех полей, уведомления нет, запросов нет', () => {
    submit();

    expect(text()).toContain('Введите номер карты');
    expect(text()).toContain('Введите срок действия');
    expect(text()).toContain('Введите код');
    expect(text()).toContain('Введите имя, как на карте');
    expect(text()).not.toContain(CARD_DEMO_NOTICE);
    http.expectNone(() => true);
  });

  it.each([
    ['номер с ошибкой в цифре', { number: '4242 4242 4242 4241' }, 'Номер карты введён с ошибкой'],
    ['короткий номер', { number: '4242 4242' }, 'Номер — от 12 до 19 цифр'],
    ['срок в прошлом', { expiry: '11/26' }, 'Срок действия карты истёк'],
    ['неверный формат срока', { expiry: '2029' }, 'Формат ММ/ГГ, например 08/29'],
    ['CVC из двух цифр', { cvc: '12' }, 'Код — 3 или 4 цифры'],
    ['цифры в имени', { holder: 'Анна 2' }, 'Только буквы, пробел, точка, дефис и апостроф'],
  ])('%s: показывает причину и ничего не отправляет', (_title, values, message) => {
    fill(values);
    submit();

    expect(text()).toContain(message);
    expect(text()).not.toContain(CARD_DEMO_NOTICE);
    http.expectNone(() => true);
  });

  it('срок текущего месяца ещё действует', () => {
    fill({ expiry: '12/26' });
    submit();

    expect(text()).toContain(CARD_DEMO_NOTICE);
  });

  it('после ошибки уведомление об успешной проверке исчезает', () => {
    fill({});
    submit();
    fill({ cvc: '1' });
    submit();

    expect(text()).not.toContain(CARD_DEMO_NOTICE);
  });
});
