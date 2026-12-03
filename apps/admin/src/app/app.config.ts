import type { ApplicationConfig } from '@angular/core';
import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import { routes } from './app.routes';
import { provideAuth } from './auth/provide-auth';
import { FORM_FIELD_DEFAULTS_PROVIDER } from './core/form-field-defaults';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideAuth(),
    provideStore(),
    provideEffects(),
    FORM_FIELD_DEFAULTS_PROVIDER,
  ],
};
