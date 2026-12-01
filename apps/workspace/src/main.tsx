import { DEFAULT_THEME } from '@omniboard/tokens';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/app';
import { initTheme } from './shell/theme';
import { installTokenStyles } from './styles/install-tokens';
import './styles/base.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Не найден элемент #root для монтирования приложения');
}

installTokenStyles(document);
try {
  initTheme(document, window.localStorage);
} catch {
  document.documentElement.dataset.theme = DEFAULT_THEME;
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
