import { useMemo } from 'react';
import type { AuthEnvironment } from '../auth/auth-environment';
import { createBrowserAuthEnvironment } from '../auth/auth-environment';
import { InvalidApiOriginError } from '../auth/api-origin';
import { useSession } from '../auth/use-session';

interface AppProps {
  /** Overrides the browser environment in tests; not passed by the application. */
  readonly environment?: AuthEnvironment;
}

function resolveEnvironment(override: AuthEnvironment | undefined): AuthEnvironment | null {
  if (override) return override;
  try {
    return createBrowserAuthEnvironment(import.meta.env.VITE_API_ORIGIN);
  } catch (error) {
    if (error instanceof InvalidApiOriginError) return null;
    throw error;
  }
}

function SessionScreen({ environment }: { readonly environment: AuthEnvironment }) {
  const { state, retry } = useSession(environment);

  switch (state.status) {
    case 'loading':
      return <p role="status">Проверяем вход…</p>;
    case 'redirecting':
      return <p role="status">Переходим на страницу входа…</p>;
    case 'failed':
      return (
        <div role="alert">
          <p>Не удалось проверить вход. Проверьте соединение и повторите попытку.</p>
          <button type="button" onClick={retry}>
            Повторить
          </button>
        </div>
      );
    case 'authenticated':
      return (
        <>
          <p>
            Вы вошли как <strong>{state.session.user.displayName}</strong>
            {' · '}
            <span>{state.session.user.email}</span>
          </p>
          <p>Здесь будут доска задач и холст для проектирования архитектуры.</p>
        </>
      );
  }
}

export function App({ environment }: AppProps = {}) {
  const resolved = useMemo(() => resolveEnvironment(environment), [environment]);

  return (
    <main>
      <h1>OmniBoard — рабочее пространство</h1>
      {resolved ? (
        <SessionScreen environment={resolved} />
      ) : (
        <p role="alert">Не задан адрес API: укажите VITE_API_ORIGIN при сборке.</p>
      )}
    </main>
  );
}
