interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_BOX_BASE_URL?: string;
  readonly VITE_IDP_CLIENT_ID?: string;
  readonly VITE_IDP_REDIRECT_URI?: string;
  readonly VITE_IDP_AUTHORIZE_URL?: string;
  readonly VITE_IDP_TOKEN_URL?: string;
  readonly VITE_IDP_SCOPE?: string;
  readonly VITE_AUTH_MODE?: string;
  readonly VITE_VERIFIER_URL?: string;
  readonly VITE_HOUSE_SITE_URL?: string;
  readonly VITE_HOUSE_API_URL?: string;
  readonly VITE_HOUSE_MESSAGE_ORIGINS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
