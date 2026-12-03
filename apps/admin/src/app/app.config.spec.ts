import { appConfig } from './app.config';
import { FORM_FIELD_DEFAULTS_PROVIDER } from './core/form-field-defaults';

describe('appConfig', () => {
  it('provides the form field defaults that keep placeholders visible', () => {
    expect(appConfig.providers).toContain(FORM_FIELD_DEFAULTS_PROVIDER);
  });
});
