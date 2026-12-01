const TEXT_FAMILY = '"Golos Text",system-ui,sans-serif';
const MONO_FAMILY = '"JetBrains Mono",ui-monospace,monospace';

export const FONT_FAMILY_TOKENS = {
  text: TEXT_FAMILY,
  mono: MONO_FAMILY,
} as const;

/** Font shorthands, e.g. `font: var(--ob-font-body)`. */
export const FONT_TOKENS = {
  numeral: `500 44px/44px ${MONO_FAMILY}`,
  title: `600 22px/26px ${MONO_FAMILY}`,
  logo: `600 16px/16px ${MONO_FAMILY}`,
  unit: `400 16px/24px ${TEXT_FAMILY}`,
  body: `400 14px/20px ${TEXT_FAMILY}`,
  'body-strong': `500 14px/20px ${TEXT_FAMILY}`,
  control: `500 13px/18px ${TEXT_FAMILY}`,
  'heading-small': `600 13px/18px ${TEXT_FAMILY}`,
  caption: `400 12px/16px ${TEXT_FAMILY}`,
  'mono-label': `500 12px/16px ${MONO_FAMILY}`,
} as const;

export const SPACE_TOKENS = {
  '2': '2px',
  '4': '4px',
  '8': '8px',
  '12': '12px',
  '16': '16px',
  '20': '20px',
  '24': '24px',
  '32': '32px',
  '40': '40px',
  '48': '48px',
  '64': '64px',
} as const;

export const RADIUS_TOKENS = {
  '0': '0px',
  '1': '2px',
  '2': '4px',
  full: '9999px',
} as const;

/** Sizes of UI elements: control heights, panel widths and avatars. */
export const SIZE_TOKENS = {
  'control-sm': '28px',
  'control-md': '34px',
  'control-lg': '42px',
  field: '40px',
  icon: '16px',
  'avatar-sm': '24px',
  'avatar-md': '30px',
  'avatar-lg': '34px',
  'nav-item': '32px',
  sidebar: '232px',
  statusbar: '28px',
  menu: '200px',
  toast: '360px',
  'focus-width': '2px',
  'focus-offset': '2px',
} as const;

export const DURATION_TOKENS = {
  tick: '60ms',
  fast: '120ms',
  base: '160ms',
  enter: '200ms',
  loop: '1200ms',
} as const;

export const EASE_TOKENS = {
  enter: 'cubic-bezier(0,0,0,1)',
  exit: 'cubic-bezier(.3,0,1,1)',
  move: 'cubic-bezier(.2,0,0,1)',
  linear: 'linear',
  loop: 'ease-in-out',
} as const;

/** Duration under `prefers-reduced-motion: reduce`, which effectively disables animation. */
export const REDUCED_MOTION_DURATION = '0.01ms';

/**
 * Inset accent shadows only; colors come from theme variables, so the values are theme-independent.
 */
export const SHADOW_TOKENS = {
  marker: 'inset 3px 0 0 var(--ob-color-text-primary)',
  invalid:
    'inset 2px 0 0 var(--ob-color-status-danger),inset 0 2px 0 var(--ob-color-status-danger),inset 0 -2px 0 var(--ob-color-status-danger)',
} as const;
