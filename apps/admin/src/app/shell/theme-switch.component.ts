import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { THEMES, type Theme } from '@omniboard/tokens';
import { ThemeService } from '../theme/theme.service';

const THEME_LABELS: Readonly<Record<Theme, string>> = {
  dark: 'Тёмная',
  light: 'Светлая',
};

@Component({
  selector: 'app-theme-switch',
  imports: [MatButtonModule],
  templateUrl: './theme-switch.component.html',
  styleUrl: './theme-switch.component.scss',
})
export class ThemeSwitchComponent {
  protected readonly themeService = inject(ThemeService);
  protected readonly options = THEMES.map((value) => ({ value, label: THEME_LABELS[value] }));
}
