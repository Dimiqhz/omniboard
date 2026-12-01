import { createContext, useContext } from 'react';

export type ToastTone = 'info' | 'danger';

export interface ToastInput {
  readonly text: string;
  readonly tone?: ToastTone;
}

export interface ToastApi {
  readonly showToast: (toast: ToastInput) => void;
}

export class MissingToastProviderError extends Error {
  constructor() {
    super('useToast вызван вне ToastProvider.');
    this.name = 'MissingToastProviderError';
  }
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (api === null) throw new MissingToastProviderError();
  return api;
}
