import { THEMES, type Theme } from '@omniboard/tokens';
import { useState } from 'react';
import { Button } from '../shared/ui/button';
import { currentTheme, setTheme } from './theme';
import './theme-switch.css';

const THEME_LABELS: Readonly<Record<Theme, string>> = {
  dark: 'Тёмная',
  light: 'Светлая',
};

export function ThemeSwitch() {
  const [theme, setCurrentTheme] = useState<Theme>(() => currentTheme(document));

  return (
    <div className="ob-theme-switch" role="group" aria-label="Тема оформления">
      {THEMES.map((value) => (
        <Button
          key={value}
          variant="ghost"
          size="sm"
          aria-pressed={theme === value}
          onClick={() => {
            setTheme(document, window.localStorage, value);
            setCurrentTheme(value);
          }}
        >
          {THEME_LABELS[value]}
        </Button>
      ))}
    </div>
  );
}
