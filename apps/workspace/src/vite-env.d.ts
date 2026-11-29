/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin without a path, e.g. https://api.omniboard.devstand24.ru. */
  readonly VITE_API_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
