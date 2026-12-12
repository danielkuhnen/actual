import * as Platform from '@actual-app/core/shared/platform';

// Fiwell: the iOS and Android apps start out connected to the Fiwell server
// instead of offering a budget kept only on the phone. The URL is set at build
// time in `.env.mobile`, or by a REACT_APP_DEFAULT_SERVER_URL environment
// variable, which wins. The web app keeps using the server that serves it.
export function getAppDefaultServerUrl(): string | null {
  if (!Platform.isNativeMobileApp) {
    return null;
  }
  const url: unknown = import.meta.env.REACT_APP_DEFAULT_SERVER_URL;
  return typeof url === 'string' && url !== '' ? url : null;
}
