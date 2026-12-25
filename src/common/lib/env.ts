const trim = (v: string | undefined) => (v ?? '').replace(/\/+$/, '');

export const env = {
  apiBaseUrl: trim(import.meta.env.VITE_API_BASE_URL),
  boxBaseUrl: trim(import.meta.env.VITE_BOX_BASE_URL),
  idp: {
    clientId: import.meta.env.VITE_IDP_CLIENT_ID ?? '',
    redirectUri: import.meta.env.VITE_IDP_REDIRECT_URI ?? '',
    authorizeUrl: import.meta.env.VITE_IDP_AUTHORIZE_URL ?? '',
    tokenUrl: import.meta.env.VITE_IDP_TOKEN_URL ?? '',
    scope: import.meta.env.VITE_IDP_SCOPE || 'openid profile email student_id',
  },
  devAuth: import.meta.env.VITE_AUTH_MODE === 'dev',
  verifierUrl: import.meta.env.VITE_VERIFIER_URL || 'https://github.com/hoony6134/gpyo-verify',
} as const;
