/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_WS_URL?: string;
  /** Commit of the build, for error reports. */
  readonly VITE_RELEASE?: string;
  readonly VITE_OPERATOR_NAME?: string;
  readonly VITE_OPERATOR_ADDRESS?: string;
  readonly VITE_CONTACT_EMAIL?: string;
  readonly VITE_HOSTING_PROVIDER?: string;
  readonly VITE_MAIL_PROVIDER?: string;
  readonly VITE_TIME_LAPSE_SCALE?: string;
  readonly VITE_TIME_LAPSE_STARTED_AT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
