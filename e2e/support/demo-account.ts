export interface DemoAccount {
  readonly email: string;
  readonly password: string;
}

/** Owner of the demo organization; uses the seeded demo password. */
export function demoOwnerAccount(env: NodeJS.ProcessEnv): DemoAccount {
  const password = env.DEMO_USER_PASSWORD ?? '';
  if (password === '') throw new Error('DEMO_USER_PASSWORD is not set.');
  return { email: 'anna.smirnova@demo.omniboard.test', password };
}

export const DEMO_PROJECT_NAME = 'Платформа';
export const DEMO_BOARD_NAME = 'Разработка платформы';
export const DEMO_CANVAS_NAME = 'Сервисы платформы';
export const DEMO_CHANNEL_NAME = 'платформа';

export const COLUMN_REVIEW = 'Проверка';
export const COLUMN_DONE = 'Готово';
