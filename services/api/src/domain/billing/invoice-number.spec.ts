import { describe, expect, it } from 'vitest';
import { formatInvoiceNumber } from './invoice-number.js';

describe('formatInvoiceNumber', () => {
  it.each([
    [1, 'DEMO-000001'],
    [42, 'DEMO-000042'],
    [1_234_567, 'DEMO-1234567'],
  ])('numbers invoice %s as %s', (sequence, number) => {
    expect(formatInvoiceNumber(sequence)).toBe(number);
  });
});
