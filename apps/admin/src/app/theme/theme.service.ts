import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import type { Theme } from '@omniboard/tokens';
import { applyTheme, browserStorage, currentTheme } from './theme-storage';

/** The current UI theme, applied as `data-theme` on `<html>` and saved in `localStorage`. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly currentValue = signal<Theme>(currentTheme(this.doc));

  readonly theme = this.currentValue.asReadonly();

  select(theme: Theme): void {
    applyTheme(this.doc, browserStorage(this.doc), theme);
    this.currentValue.set(theme);
  }
}
