// Fiwell: ends the session at the OpenID provider (Auth0) when someone signs
// out of Fiwell. Without it, signing out would be undone at once: the login
// page sends logged-out visitors straight to the provider, which still has a
// session and signs them back in. Kept in its own file to ease upstream syncs.
import type { Request, Response } from 'express';

import { getAccountDb } from '#account-db';

import { isValidRedirectUrl, setupOpenIdClient } from './openid';

type OpenIdLogoutResult = { url: string } | { error: string };

export async function getOpenIdLogoutUrl(
  returnUrl: unknown,
): Promise<OpenIdLogoutResult> {
  if (typeof returnUrl !== 'string' || returnUrl === '') {
    return { error: 'return-url-missing' };
  }
  if (!isValidRedirectUrl(returnUrl)) {
    return { error: 'invalid-return-url' };
  }

  const row: { extra_data: string } | null = getAccountDb().first(
    'SELECT extra_data FROM auth WHERE method = ? AND active = 1',
    ['openid'],
  );
  if (!row) {
    return { error: 'openid-not-configured' };
  }

  let client: Awaited<ReturnType<typeof setupOpenIdClient>>;
  try {
    client = await setupOpenIdClient(JSON.parse(row.extra_data));
  } catch {
    console.error('Error setting up OpenID client for logout');
    return { error: 'openid-setup-failed' };
  }

  if (!client.issuer.metadata.end_session_endpoint) {
    return { error: 'openid-logout-not-supported' };
  }

  return {
    url: client.endSessionUrl({ post_logout_redirect_uri: returnUrl }),
  };
}

// GET /openid/logout?returnUrl=<url>: the provider's end-session URL, which
// sends the browser back to returnUrl once the provider has signed out.
export async function openIdLogoutHandler(req: Request, res: Response) {
  const result = await getOpenIdLogoutUrl(req.query.returnUrl);

  if ('error' in result) {
    res.status(400).send({ status: 'error', reason: result.error });
    return;
  }
  res.send({ status: 'ok', data: { url: result.url } });
}
