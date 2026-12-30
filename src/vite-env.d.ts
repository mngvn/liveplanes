/// <reference types="vite/client" />

/** Build-time configuration read through `import.meta.env`. */
interface ImportMetaEnv {
  /**
   * Where aircraft come from: a relay's URL template with {lat}, {lon} and
   * {radius} (nautical miles), or several separated by spaces to fail over
   * between. `demo` is a simulated sky. Unset, the relay is expected at the
   * page's own address; empty, there is none.
   */
  readonly VITE_PLANES_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.css';
