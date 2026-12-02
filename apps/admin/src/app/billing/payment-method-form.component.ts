import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  CARD_HOLDER_MAX_LENGTH,
  CARD_NUMBER_MAX_DIGITS,
  cardCvcValidator,
  cardExpiryValidator,
  cardHolderValidator,
  cardNumberValidator,
} from './card-validators';

export const CARD_DEMO_NOTICE = 'Демо: данные карты не отправлены';

// eslint-disable-next-line @typescript-eslint/unbound-method
const required = Validators.required;

const CARD_NUMBER_MAX_LENGTH = CARD_NUMBER_MAX_DIGITS + 4;
const EXPIRY_LENGTH = 5;
const CVC_MAX_LENGTH = 4;

/**
 * Demo payment method form that only validates input: the card number is never sent to the API,
 * kept in the store or in browser storage. Fields are cleared after successful validation.
 */
@Component({
  selector: 'app-payment-method-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './payment-method-form.component.html',
  styleUrl: './payment-method-form.component.scss',
})
export class PaymentMethodFormComponent {
  protected readonly numberMaxLength = CARD_NUMBER_MAX_LENGTH;
  protected readonly expiryMaxLength = EXPIRY_LENGTH;
  protected readonly cvcMaxLength = CVC_MAX_LENGTH;
  protected readonly holderMaxLength = CARD_HOLDER_MAX_LENGTH;
  protected readonly demoNotice = CARD_DEMO_NOTICE;

  readonly form = new FormGroup({
    number: new FormControl('', {
      nonNullable: true,
      validators: [required, cardNumberValidator()],
    }),
    expiry: new FormControl('', {
      nonNullable: true,
      validators: [required, cardExpiryValidator(() => new Date())],
    }),
    cvc: new FormControl('', {
      nonNullable: true,
      validators: [required, cardCvcValidator()],
    }),
    holder: new FormControl('', {
      nonNullable: true,
      validators: [required, cardHolderValidator()],
    }),
  });

  protected readonly isChecked = signal(false);

  protected submit(): void {
    if (this.form.invalid) {
      this.isChecked.set(false);
      this.form.markAllAsTouched();
      return;
    }
    this.form.reset();
    this.isChecked.set(true);
  }
}
