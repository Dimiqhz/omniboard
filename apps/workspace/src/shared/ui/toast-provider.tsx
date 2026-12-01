import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconButton } from './icon-button';
import { classNames } from './class-names';
import { ToastContext, type ToastApi, type ToastInput, type ToastTone } from './toast-context';
import './toast.css';

export const TOAST_DURATION_MS = 6000;
export const MAX_VISIBLE_TOASTS = 3;

interface ToastEntry {
  readonly id: number;
  readonly text: string;
  readonly tone: ToastTone;
}

interface ToastViewProps {
  readonly toast: ToastEntry;
  readonly durationMs: number;
  readonly onDismiss: (id: number) => void;
}

function ToastView({ toast, durationMs, onDismiss }: ToastViewProps) {
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      onDismiss(toast.id);
    }, durationMs);
    return () => {
      clearTimeout(timeoutId);
    };
  }, [toast.id, durationMs, onDismiss]);

  return (
    <div
      role={toast.tone === 'danger' ? 'alert' : 'status'}
      className={classNames('ob-toast', toast.tone === 'danger' && 'ob-toast--danger')}
    >
      <p className="ob-toast__text">{toast.text}</p>
      <IconButton
        label="Закрыть уведомление"
        onClick={() => {
          onDismiss(toast.id);
        }}
      >
        <svg viewBox="0 0 16 16">
          <path d="M4 4 12 12M12 4 4 12" />
        </svg>
      </IconButton>
    </div>
  );
}

export function ToastProvider({
  children,
  durationMs = TOAST_DURATION_MS,
}: {
  readonly children: ReactNode;
  readonly durationMs?: number;
}) {
  const [toasts, setToasts] = useState<readonly ToastEntry[]>([]);
  const nextId = useRef(0);

  const api = useMemo<ToastApi>(
    () => ({
      showToast: ({ text, tone = 'info' }: ToastInput) => {
        nextId.current += 1;
        const entry: ToastEntry = { id: nextId.current, text, tone };
        setToasts((current) => [...current, entry].slice(-MAX_VISIBLE_TOASTS));
      },
    }),
    [],
  );
  const dismiss = useMemo(
    () => (id: number) => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    },
    [],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="ob-toast-region" role="region" aria-label="Уведомления">
        {toasts.map((toast) => (
          <ToastView key={toast.id} toast={toast} durationMs={durationMs} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
