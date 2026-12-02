import { FormControl } from '@angular/forms';
import {
  CARD_HOLDER_MAX_LENGTH,
  CARD_NUMBER_MAX_DIGITS,
  CARD_NUMBER_MIN_DIGITS,
  cardCvcValidator,
  cardExpiryValidator,
  cardHolderValidator,
  cardNumberValidator,
  isLuhnValid,
} from './card-validators';

const errorsOf = (validator: ReturnType<typeof cardNumberValidator>, value: string) =>
  validator(new FormControl(value));

/** Builds a number of the given length with a valid Luhn check digit. */
function luhnNumberOfLength(length: number): string {
  const body = '4'.padEnd(length - 1, '0');
  for (let check = 0; check < 10; check += 1) {
    if (isLuhnValid(`${body}${String(check)}`)) return `${body}${String(check)}`;
  }
  throw new Error('нет контрольной цифры');
}

describe('isLuhnValid', () => {
  it.each(['4242424242424242', '4111111111111111', '5555555555554444', '378282246310005'])(
    'принимает известный тестовый номер %s',
    (number) => {
      expect(isLuhnValid(number)).toBe(true);
    },
  );

  it('отвергает номер с одной изменённой цифрой', () => {
    expect(isLuhnValid('4242424242424241')).toBe(false);
  });

  it.each(['', 'abcd', '4242 4242 4242 4242', '4242-4242'])('отвергает не-цифры: %j', (text) => {
    expect(isLuhnValid(text)).toBe(false);
  });
});

describe('cardNumberValidator', () => {
  const validator = cardNumberValidator();

  it('пустое значение оставляет Validators.required', () => {
    expect(errorsOf(validator, '')).toBeNull();
  });

  it('принимает номер с пробелами и дефисами между группами', () => {
    expect(errorsOf(validator, '4242 4242 4242 4242')).toBeNull();
    expect(errorsOf(validator, '4242-4242-4242-4242')).toBeNull();
  });

  it('граница длины: 12 и 19 цифр проходят, 11 и 20 — нет', () => {
    expect(errorsOf(validator, luhnNumberOfLength(CARD_NUMBER_MIN_DIGITS))).toBeNull();
    expect(errorsOf(validator, luhnNumberOfLength(CARD_NUMBER_MAX_DIGITS))).toBeNull();
    expect(errorsOf(validator, luhnNumberOfLength(CARD_NUMBER_MIN_DIGITS - 1))).toEqual({
      cardNumberFormat: true,
    });
    expect(errorsOf(validator, luhnNumberOfLength(CARD_NUMBER_MAX_DIGITS + 1))).toEqual({
      cardNumberFormat: true,
    });
  });

  it('буквы дают ошибку формата', () => {
    expect(errorsOf(validator, '4242 4242 4242 42ab')).toEqual({ cardNumberFormat: true });
  });

  it('верная длина, но неверная контрольная сумма', () => {
    expect(errorsOf(validator, '4242424242424241')).toEqual({ cardNumberChecksum: true });
  });
});

describe('cardExpiryValidator', () => {
  const validator = cardExpiryValidator(() => new Date(2027, 5, 15));

  it.each(['06/27', '07/27', '01/28', '12/99'])('срок %s ещё действует', (value) => {
    expect(errorsOf(validator, value)).toBeNull();
  });

  it.each(['05/27', '12/26', '01/00'])('срок %s в прошлом', (value) => {
    expect(errorsOf(validator, value)).toEqual({ cardExpiryPast: true });
  });

  it('последний день месяца срока карта ещё действует', () => {
    const lastDay = cardExpiryValidator(() => new Date(2027, 5, 30, 23, 59));
    expect(errorsOf(lastDay, '06/27')).toBeNull();
  });

  it('первый день следующего месяца карта уже просрочена', () => {
    const nextDay = cardExpiryValidator(() => new Date(2027, 6, 1, 0, 0));
    expect(errorsOf(nextDay, '06/27')).toEqual({ cardExpiryPast: true });
  });

  it.each(['00/27', '13/27', '6/27', '06/2027', '0627', '06-27', 'aa/bb', '06/27 '])(
    'формат %j неверный',
    (value) => {
      expect(errorsOf(validator, value)).toEqual({ cardExpiryFormat: true });
    },
  );

  it('пустое значение оставляет Validators.required', () => {
    expect(errorsOf(validator, '')).toBeNull();
  });
});

describe('cardCvcValidator', () => {
  const validator = cardCvcValidator();

  it.each(['123', '1234', '000'])('принимает %s', (value) => {
    expect(errorsOf(validator, value)).toBeNull();
  });

  it.each(['12', '12345', '12a', '１２３', ' 123'])('отвергает %j', (value) => {
    expect(errorsOf(validator, value)).toEqual({ cardCvcFormat: true });
  });
});

describe('cardHolderValidator', () => {
  const validator = cardHolderValidator();

  it.each(['Анна Соколова', 'ANNA SOKOLOVA', "Anne-Marie O'Neil", 'И. Петров'])(
    'принимает %s',
    (value) => {
      expect(errorsOf(validator, value)).toBeNull();
    },
  );

  it('граница длины: 2 символа проходят, 1 — нет, 64 проходят, 65 — нет', () => {
    expect(errorsOf(validator, 'Ян')).toBeNull();
    expect(errorsOf(validator, 'Я')).toEqual({ cardHolderFormat: true });
    expect(errorsOf(validator, 'А'.repeat(CARD_HOLDER_MAX_LENGTH))).toBeNull();
    expect(errorsOf(validator, 'А'.repeat(CARD_HOLDER_MAX_LENGTH + 1))).toEqual({
      cardHolderFormat: true,
    });
  });

  it.each(['Анна 2', '<b>Анна</b>', '4242 4242', '-Анна'])('отвергает %j', (value) => {
    expect(errorsOf(validator, value)).toEqual({ cardHolderFormat: true });
  });

  it('пробелы по краям не считаются, пустая строка оставляет required', () => {
    expect(errorsOf(validator, '  Анна  ')).toBeNull();
    expect(errorsOf(validator, '   ')).toBeNull();
  });
});
