import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { CapacitorConfig } from '@capacitor/cli';

// Fiwell: sign-in with Auth0 happens inside the app's web view, as on the web,
// instead of in the system browser. Capacitor keeps a navigation in the web
// view only when its host is listed here; any other host opens outside the
// app. The Fiwell server is the one the app connects to on first launch
// (REACT_APP_DEFAULT_SERVER_URL, from the environment or the web app's
// .env.mobile), since Auth0 returns to it before it returns to the app.
const FIWELL_AUTH_HOST = 'auth.fiwell.com.br';

function getFiwellServerHosts(): string[] {
  let url = process.env.REACT_APP_DEFAULT_SERVER_URL;
  // The Capacitor CLI always runs from this package's folder.
  const envFile = path.resolve('..', 'desktop-client', '.env.mobile');
  if (!url && existsSync(envFile)) {
    url = readFileSync(envFile, 'utf8').match(
      /^REACT_APP_DEFAULT_SERVER_URL=(.+)$/m,
    )?.[1];
  }
  return url ? [new URL(url.trim()).host] : [];
}

const inAppNavigationHosts = [FIWELL_AUTH_HOST, ...getFiwellServerHosts()];

const baseConfig: CapacitorConfig = {
  appId: 'org.actualbudget',
  appName: 'Actual Budget',
  // Staged from the web build by `bin/stage-www.mjs` (run by the sync
  // scripts), which leaves out files the native apps do not need.
  webDir: 'www',
  server: {
    allowNavigation: inAppNavigationHosts,
  },
  android: {
    buildOptions: {
      keystorePath: process.env.ANDROID_KEYSTORE_PATH,
      keystorePassword: process.env.ANDROID_KEYSTORE_PASSWORD,
      keystoreAlias: process.env.ANDROID_KEY_ALIAS,
      keystoreAliasPassword: process.env.ANDROID_KEY_PASSWORD,
    },
  },
};

const devConfig: CapacitorConfig = {
  ...baseConfig,
  android: {
    ...baseConfig.android,
    allowMixedContent: true,
  },
  server: {
    cleartext: true,
    // Put in http://10.0.2.2:5006 for Android emulator to access server running on local machine.
    allowNavigation: [...inAppNavigationHosts, 'localhost', '10.0.2.2'],
  },
};

// NODE_ENV is unset in development, 'production' in production builds.
const config: CapacitorConfig =
  process.env.NODE_ENV === 'production' ? baseConfig : devConfig;

// https://capacitorjs.com/docs/config
// eslint-disable-next-line import/no-default-export
export default config;
