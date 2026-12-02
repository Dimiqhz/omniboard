import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const CARD_NUMBER_MIN_DIGITS = 12;
export const CARD_NUMBER_MAX_DIGITS = 19;
export const CARD_HOLDER_MIN_LENGTH = 2;
export const CARD_HOLDER_MAX_LENGTH = 64;

const SEPARATORS = /[ -]/g;
const DIGITS_ONLY = /^\d+$/;
const EXPIRY_FORMAT = /^(0[1-9]|1[0-2])\/(\d{2})$/;
const CVC_FORMAT = /^\d{3,4}$/;
const HOLDER_FORMAT = /^\p{L}[\p{L} .'-]*$/u;
const MONTHS_PER_YEAR = 12;
const CENTURY = 2000;
const LUHN_DOUBLED_LIMIT = 9;

/** Validates the Luhn checksum. */
export function isLuhnValid(digits: string): boolean {
  if (!DIGITS_ONLY.test(digits)) return false;
  let sum = 0;
  let isDoubled = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (isDoubled) {
      digit *= 2;
      if (digit > LUHN_DOUBLED_LIMIT) digit -= LUHN_DOUBLED_LIMIT;
    }
    sum += digit;
    isDoubled = !isDoubled;
  }
  return sum % 10 === 0;
}

function textOf(control: AbstractControl): string {
  const value: unknown = control.value;
  return typeof value === 'string' ? value : '';
}

/** Validates only non-empty input; emptiness is left to `Validators.required`. */
export function cardNumberValidator(): ValidatorFn {
  return (control): ValidationErrors | null => {
    const text = textOf(control);
    if (text === '') return null;
    const digits = text.replace(SEPARATORS, '');
    const hasValidShape =
      DIGITS_ONLY.test(digits) &&
      digits.length >= CARD_NUMBER_MIN_DIGITS &&
      digits.length <= CARD_NUMBER_MAX_DIGITS;
    if (!hasValidShape) return { cardNumberFormat: true };
    return isLuhnValid(digits) ? null : { cardNumberChecksum: true };
  };
}

/**
 * Validates an `MM/YY` expiry; a card is valid through the end of that month, so the current month
 * is allowed.
 */
export function cardExpiryValidator(now: () => Date): ValidatorFn {
  return (control): ValidationErrors | null => {
    const text = textOf(control);
    if (text === '') return null;
    const match = EXPIRY_FORMAT.exec(text);
    if (match === null) return { cardExpiryFormat: true };
    const month = Number(match[1]);
    const year = CENTURY + Number(match[2]);
    const current = now();
    const expiryIndex = year * MONTHS_PER_YEAR + month;
    const currentIndex = current.getFullYear() * MONTHS_PER_YEAR + current.getMonth() + 1;
    return expiryIndex < currentIndex ? { cardExpiryPast: true } : null;
  };
}

export function cardCvcValidator(): ValidatorFn {
  return (control): ValidationErrors | null => {
    const text = textOf(control);
    if (text === '') return null;
    return CVC_FORMAT.test(text) ? null : { cardCvcFormat: true };
  };
}

/**
 * Allows letters of any alphabet, space, period, apostrophe and hyphen; no digits or control
 * characters.
 */
export function cardHolderValidator(): ValidatorFn {
  return (control): ValidationErrors | null => {
    const text = textOf(control).trim();
    if (text === '') return null;
    const hasValidLength =
      text.length >= CARD_HOLDER_MIN_LENGTH && text.length <= CARD_HOLDER_MAX_LENGTH;
    return hasValidLength && HOLDER_FORMAT.test(text) ? null : { cardHolderFormat: true };
  };
}
