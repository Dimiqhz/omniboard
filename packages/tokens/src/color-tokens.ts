import type { Theme } from './theme.js';

export const COLOR_NAMES = [
  'bg-page',
  'bg-base',
  'bg-sunken',
  'bg-raised',
  'bg-hover',
  'bg-selected',
  'bg-pressed',
  'border-default',
  'border-strong',
  'text-primary',
  'text-muted',
  'accent-fill',
  'accent-fill-hover',
  'accent-fill-active',
  'text-on-accent',
  'status-success',
  'status-danger',
  'focus-ring',
  'chart-series',
  'overlay-scrim',
] as const;

export type ColorName = (typeof COLOR_NAMES)[number];

export interface ThemeTokens {
  readonly color: Readonly<Record<ColorName, string>>;
  /** Opacity of the backdrop under modal layers. */
  readonly opacity: Readonly<Record<'scrim', string>>;
}

/** Theme token values, as in `design/prototype/css/tokens.css`. */
export const THEME_TOKENS: Readonly<Record<Theme, ThemeTokens>> = {
  dark: {
    color: {
      'bg-page': '#0B0D10',
      'bg-base': '#14171C',
      'bg-sunken': '#101317',
      'bg-raised': '#181B21',
      'bg-hover': '#1C2026',
      'bg-selected': '#1E2228',
      'bg-pressed': '#242931',
      'border-default': '#2B3139',
      'border-strong': '#68717D',
      'text-primary': '#ECEAE4',
      'text-muted': '#9CA3AD',
      'accent-fill': '#F2A33A',
      'accent-fill-hover': '#F5B35C',
      'accent-fill-active': '#E0922A',
      'text-on-accent': '#14171C',
      'status-success': '#4CC9B0',
      'status-danger': '#F0605D',
      'focus-ring': '#ECEAE4',
      'chart-series': '#9CA3AD',
      'overlay-scrim': '#0B0D10',
    },
    opacity: { scrim: '.6' },
  },
  light: {
    color: {
      'bg-page': '#E6E4DD',
      'bg-base': '#F4F3EF',
      'bg-sunken': '#ECEBE5',
      'bg-raised': '#FAF9F6',
      'bg-hover': '#E9E8E1',
      'bg-selected': '#E8E6DE',
      'bg-pressed': '#DFDDD4',
      'border-default': '#D6D4CC',
      'border-strong': '#85898F',
      'text-primary': '#1A1D22',
      'text-muted': '#5A616B',
      'accent-fill': '#F2A33A',
      'accent-fill-hover': '#E9972A',
      'accent-fill-active': '#DB8A1D',
      'text-on-accent': '#1A1D22',
      'status-success': '#1A6F5C',
      'status-danger': '#B3342F',
      'focus-ring': '#1A1D22',
      'chart-series': '#5A616B',
      'overlay-scrim': '#1A1D22',
    },
    opacity: { scrim: '.4' },
  },
};
