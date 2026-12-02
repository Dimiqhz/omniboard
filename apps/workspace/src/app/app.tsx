import { useMemo, useState } from 'react';
import { Provider } from 'react-redux';
import { InvalidApiOriginError } from '../auth/api-origin';
import { createBrowserAuthEnvironment, type AuthEnvironment } from '../auth/auth-environment';
import { createBrowserRealtime } from '../realtime/browser-realtime';
import type { RealtimeClient } from '../realtime/realtime-client';
import { RealtimeContext } from '../realtime/realtime-context';
import { parseAdminOrigin } from '../shell/portal-origin';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { SessionGate } from './session-gate';

interface AppProps {
  readonly environment?: AuthEnvironment;
  readonly adminOrigin?: string | null;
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

function AppWithEnvironment({
  environment,
  adminOrigin,
  hasRealtime,
}: {
  readonly environment: AuthEnvironment;
  readonly adminOrigin: string | null;
  readonly hasRealtime: boolean;
}) {
  const [{ store, realtime }] = useState(() => {
    let client: RealtimeClient | null = null;
    const created = createAppStore(environment, () => client);
    client = hasRealtime ? createBrowserRealtime(created, environment) : null;
    return { store: created, realtime: client };
  });
  return (
    <Provider store={store}>
      <RealtimeContext.Provider value={realtime}>
        <ToastProvider>
          <SessionGate adminOrigin={adminOrigin} />
        </ToastProvider>
      </RealtimeContext.Provider>
    </Provider>
  );
}

export function App({ environment, adminOrigin }: AppProps = {}) {
  const resolved = useMemo(() => resolveEnvironment(environment), [environment]);
  const resolvedAdminOrigin = useMemo(
    () => adminOrigin ?? parseAdminOrigin(import.meta.env.VITE_ADMIN_ORIGIN),
    [adminOrigin],
  );

  if (resolved === null) {
    return (
      <main role="alert" className="ob-session-gate">
        <p>Не задан адрес API: укажите VITE_API_ORIGIN при сборке.</p>
      </main>
    );
  }
  return (
    <AppWithEnvironment
      environment={resolved}
      adminOrigin={resolvedAdminOrigin}
      hasRealtime={environment === undefined}
    />
  );
}
