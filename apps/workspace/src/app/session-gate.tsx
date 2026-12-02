import { useEffect, type ReactNode } from 'react';
import { bootstrapSession } from '../auth/session-slice';
import { Shell } from '../shell/shell';
import { Button } from '../shared/ui/button';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { Pages } from './pages';
import './session-gate.css';

function StatusScreen({ children }: { readonly children: ReactNode }) {
  return (
    <main className="ob-session-gate">
      <h1 className="ob-sr-only">OmniBoard — рабочее пространство</h1>
      {children}
    </main>
  );
}

/**
 * Admits only users with a session: checks sign-in, redirects to the API login, and shows errors
 * with retry.
 */
export function SessionGate({ adminOrigin }: { readonly adminOrigin: string | null }) {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.session);

  useEffect(() => {
    void dispatch(bootstrapSession());
  }, [dispatch]);

  switch (session.status) {
    case 'idle':
    case 'loading':
      return (
        <StatusScreen>
          <p role="status">Проверяем вход…</p>
        </StatusScreen>
      );
    case 'redirecting':
      return (
        <StatusScreen>
          <p role="status">Переходим на страницу входа…</p>
        </StatusScreen>
      );
    case 'failed':
      return (
        <StatusScreen>
          <div role="alert" className="ob-session-gate__error">
            <p>Не удалось проверить вход. Проверьте соединение и повторите попытку.</p>
            <Button
              variant="primary"
              onClick={() => {
                void dispatch(bootstrapSession());
              }}
            >
              Повторить
            </Button>
          </div>
        </StatusScreen>
      );
    case 'authenticated':
      return (
        <Shell user={session.user} adminOrigin={adminOrigin}>
          <Pages adminOrigin={adminOrigin} />
        </Shell>
      );
  }
}
