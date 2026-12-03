import type { Provider } from '@angular/core';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';

/** Keeps the field label floated so the placeholder stays visible on an empty unfocused field. */
export const FORM_FIELD_DEFAULTS_PROVIDER: Provider = {
  provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
  useValue: { floatLabel: 'always' },
};
