import type * as Platform from '@actual-app/core/shared/platform';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getAppDefaultServerUrl } from './fiwellServer';

const { platform } = vi.hoisted(() => ({
  platform: { isNativeMobileApp: false },
}));

vi.mock('@actual-app/core/shared/platform', async importOriginal => ({
  ...(await importOriginal<typeof Platform>()),
  get isNativeMobileApp() {
    return platform.isNativeMobileApp;
  },
}));

describe('getAppDefaultServerUrl', () => {
  afterEach(() => {
    platform.isNativeMobileApp = false;
    vi.unstubAllEnvs();
  });

  it('returns the configured server inside the mobile apps', () => {
    platform.isNativeMobileApp = true;
    vi.stubEnv('REACT_APP_DEFAULT_SERVER_URL', 'https://fiwell.example.com');

    expect(getAppDefaultServerUrl()).toBe('https://fiwell.example.com');
  });

  it('returns nothing in the web app, even when a server is configured', () => {
    vi.stubEnv('REACT_APP_DEFAULT_SERVER_URL', 'https://fiwell.example.com');

    expect(getAppDefaultServerUrl()).toBeNull();
  });

  it('returns nothing inside the mobile apps when no server is configured', () => {
    platform.isNativeMobileApp = true;
    vi.stubEnv('REACT_APP_DEFAULT_SERVER_URL', '');

    expect(getAppDefaultServerUrl()).toBeNull();
  });
});
