import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import express from 'express';
import type * as OpenIdClient from 'openid-client';
import request from 'supertest';

import { getAccountDb } from '#account-db';
import { config } from '#load-config';

import { openIdLoginRedirect } from './accounts/openid-login-redirect';
import { handlers as openIdApp } from './app-openid';

vi.mock('openid-client', async importOriginal => {
  const actual = await importOriginal<typeof OpenIdClient>();
  class Issuer extends actual.Issuer {
    static async discover() {
      return new actual.Issuer({
        issuer: 'https://identity.example/',
        authorization_endpoint: 'https://identity.example/authorize',
        token_endpoint: 'https://identity.example/oauth/token',
      });
    }
  }
  return { ...actual, Issuer };
});

const PHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const COMPUTER =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

// Stands in for the server: the redirect, then the app's index.html.
const app = express();
app.use('/openid', openIdApp);
app.use(openIdLoginRedirect);
app.get('/{*splat}', (_req, res) => {
  res.send('the app');
});

function pageLoad(path: string, userAgent = COMPUTER) {
  return request(app)
    .get(path)
    .set('Accept', 'text/html')
    .set('User-Agent', userAgent);
}

let webRoot: string;
let originalWebRoot: string;

beforeAll(() => {
  originalWebRoot = config.get('webRoot');
  webRoot = mkdtempSync(join(tmpdir(), 'fiwell-web-'));
  mkdirSync(join(webRoot, 'fiwell'));
  writeFileSync(join(webRoot, 'fiwell', 'welcome.html'), 'welcome page');
  config.set('webRoot', webRoot);
});

afterAll(() => {
  config.set('webRoot', originalWebRoot);
  rmSync(webRoot, { recursive: true, force: true });
});

beforeEach(() => {
  getAccountDb().mutate(
    'INSERT INTO auth (method, active, extra_data) VALUES (?, 1, ?)',
    [
      'openid',
      JSON.stringify({
        issuer: 'https://identity.example/',
        client_id: 'fiwell-client',
        client_secret: 'secret',
        server_hostname: 'https://fiwell.example',
      }),
    ],
  );
});

afterEach(() => {
  getAccountDb().mutate("DELETE FROM auth WHERE method = 'openid'");
  getAccountDb().mutate('DELETE FROM pending_openid_requests');
});

function expectProviderLogin(location: string | undefined) {
  const url = new URL(location ?? '');
  expect(url.origin + url.pathname).toEqual(
    'https://identity.example/authorize',
  );
  expect(url.searchParams.get('client_id')).toEqual('fiwell-client');
  expect(url.searchParams.get('redirect_uri')).toEqual(
    'https://fiwell.example/openid/callback',
  );
}

describe('logged-out page loads of / and /login', () => {
  it.each(['/', '/login'])(
    "send a computer straight to the provider's login (%s)",
    async path => {
      const res = await pageLoad(path);

      expect(res.statusCode).toEqual(302);
      expectProviderLogin(res.headers.location);
    },
  );

  it.each(['/', '/login'])(
    'show the welcome page on a phone (%s)',
    async path => {
      const res = await pageLoad(path, PHONE);

      expect(res.statusCode).toEqual(200);
      expect(res.text).toEqual('welcome page');
      expect(res.headers['cache-control']).toEqual('no-store');
    },
  );

  it('treat Chrome on a phone as a phone', async () => {
    const res = await pageLoad('/', COMPUTER).set('Sec-CH-UA-Mobile', '?1');

    expect(res.text).toEqual('welcome page');
  });
});

describe('page loads that get the app', () => {
  it('when someone is signed in on this browser', async () => {
    const res = await pageLoad('/').set('Cookie', 'fiwell_signed_in=1');

    expect(res.text).toEqual('the app');
  });

  it.each(['/login?senha', '/login?password', '/login?error=x'])(
    'for %s',
    async path => {
      const res = await pageLoad(path);

      expect(res.text).toEqual('the app');
    },
  );

  it('for other pages', async () => {
    const res = await pageLoad('/budget');

    expect(res.text).toEqual('the app');
  });

  it('for requests that are not page loads', async () => {
    const res = await request(app).get('/').set('Accept', 'application/json');

    expect(res.text).toEqual('the app');
  });

  it('when password login is the active method', async () => {
    getAccountDb().mutate("UPDATE auth SET active = 0 WHERE method = 'openid'");

    const res = await pageLoad('/');

    expect(res.text).toEqual('the app');
  });

  it('before the first OpenID login has picked an owner', async () => {
    const owners: Array<{ id: string }> = getAccountDb().all(
      'SELECT id FROM users WHERE owner = 1',
    );
    getAccountDb().mutate('UPDATE users SET owner = 0');
    try {
      const res = await pageLoad('/', PHONE);

      expect(res.text).toEqual('the app');
    } finally {
      for (const { id } of owners) {
        getAccountDb().mutate('UPDATE users SET owner = 1 WHERE id = ?', [id]);
      }
    }
  });
});

describe('/openid/welcome', () => {
  it('shows the welcome page on a phone, even with the cookie', async () => {
    const res = await pageLoad('/openid/welcome', PHONE).set(
      'Cookie',
      'fiwell_signed_in=1',
    );

    expect(res.statusCode).toEqual(200);
    expect(res.text).toEqual('welcome page');
  });

  it("sends a computer to the provider's login", async () => {
    const res = await pageLoad('/openid/welcome');

    expect(res.statusCode).toEqual(302);
    expectProviderLogin(res.headers.location);
  });

  it("falls back to the app's login screen without OpenID", async () => {
    getAccountDb().mutate("DELETE FROM auth WHERE method = 'openid'");

    const res = await pageLoad('/openid/welcome', PHONE);

    expect(res.statusCode).toEqual(302);
    expect(res.headers.location).toEqual('/login?error=openid-unavailable');
  });
});

describe('/openid/start', () => {
  it("goes to the provider's login", async () => {
    const res = await pageLoad('/openid/start', PHONE);

    expect(res.statusCode).toEqual(302);
    expectProviderLogin(res.headers.location);
  });

  it("falls back to the app's login screen without OpenID", async () => {
    getAccountDb().mutate("DELETE FROM auth WHERE method = 'openid'");

    const res = await pageLoad('/openid/start');

    expect(res.statusCode).toEqual(302);
    expect(res.headers.location).toEqual('/login?error=openid-unavailable');
  });
});
