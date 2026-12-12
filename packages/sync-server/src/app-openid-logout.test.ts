import type * as OpenIdClient from 'openid-client';
import request from 'supertest';

import { getAccountDb } from '#account-db';

import { handlers as app } from './app-openid';

const provider = vi.hoisted(() => ({
  metadata: {} as Record<string, string>,
}));

vi.mock('openid-client', async importOriginal => {
  const actual = await importOriginal<typeof OpenIdClient>();
  class Issuer extends actual.Issuer {
    static async discover() {
      return new actual.Issuer({
        issuer: 'https://identity.example/',
        authorization_endpoint: 'https://identity.example/authorize',
        token_endpoint: 'https://identity.example/oauth/token',
        ...provider.metadata,
      });
    }
  }
  return { ...actual, Issuer };
});

beforeEach(() => {
  provider.metadata = {
    end_session_endpoint: 'https://identity.example/oidc/logout',
  };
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
});

describe('/logout', () => {
  it("returns the provider's end-session URL that comes back to Fiwell", async () => {
    const res = await request(app)
      .get('/logout')
      .query({ returnUrl: 'https://fiwell.example' });

    expect(res.statusCode).toEqual(200);
    const url = new URL(res.body.data.url);
    expect(url.origin + url.pathname).toEqual(
      'https://identity.example/oidc/logout',
    );
    expect(url.searchParams.get('client_id')).toEqual('fiwell-client');
    expect(url.searchParams.get('post_logout_redirect_uri')).toEqual(
      'https://fiwell.example',
    );
  });

  it('refuses to send the browser back to another site', async () => {
    const res = await request(app)
      .get('/logout')
      .query({ returnUrl: 'https://evil.example' });

    expect(res.statusCode).toEqual(400);
    expect(res.body).toEqual({
      status: 'error',
      reason: 'invalid-return-url',
    });
  });

  it('needs a return URL', async () => {
    const res = await request(app).get('/logout');

    expect(res.statusCode).toEqual(400);
    expect(res.body.reason).toEqual('return-url-missing');
  });

  it('says so when the provider has no end-session endpoint', async () => {
    provider.metadata = {};

    const res = await request(app)
      .get('/logout')
      .query({ returnUrl: 'https://fiwell.example' });

    expect(res.statusCode).toEqual(400);
    expect(res.body.reason).toEqual('openid-logout-not-supported');
  });

  it('says so when OpenID is not set up', async () => {
    getAccountDb().mutate("DELETE FROM auth WHERE method = 'openid'");

    const res = await request(app)
      .get('/logout')
      .query({ returnUrl: 'https://fiwell.example' });

    expect(res.statusCode).toEqual(400);
    // Without an OpenID configuration there is no server hostname to check
    // the return URL against either.
    expect(res.body.reason).toEqual('invalid-return-url');
  });
});
