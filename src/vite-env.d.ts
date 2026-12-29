/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STAND?: string;
  readonly VITE_BUILD_NUMBER?: string;
  readonly VITE_BUILD_COMMIT?: string;
  readonly VITE_BUILD_DATE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
