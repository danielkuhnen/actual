// Fiwell: a logged-out browser never loads the app just to find out that
// nobody is signed in. Page loads of / and /login go, from the server itself,
// to Fiwell's welcome page on phones and straight to the OpenID provider's
// login page (Auth0) on computers, where Auth0 already shows the Fiwell
// background. The app keeps a `fiwell_signed_in` cookie while someone is
// signed in on that browser (see desktop-client
// components/manager/subscribe/openIdAutoLogin.ts); it is only a hint, never a
// credential. `/login?senha` (or `?password`) still serves the app with its
// own login screen. Kept in its own file to ease upstream syncs.
import type { NextFunction, Request, Response } from 'express';

import { getActiveLoginMethod } from '#account-db';
import { config } from '#load-config';
import { getOwnerCount } from '#services/user-service';

import { getServerHostname, loginWithOpenIdSetup } from './openid';

const SIGNED_IN_COOKIE = 'fiwell_signed_in';
const PASSWORD_LOGIN_PARAMS = ['senha', 'password'];
const LOGIN_PAGES = ['/', '/login'];
// Where to go when the provider can't be reached: the app's own login screen.
// The `error` parameter stops both this file and the app from redirecting
// again, so a broken provider can't cause a redirect loop.
const FALLBACK_URL = '/login?error=openid-unavailable';
// In the web app's build (packages/desktop-client/public/fiwell/).
const WELCOME_PAGE = 'fiwell/welcome.html';

// Whether logging in at the provider is the way in: OpenID is the active
// method and an owner exists (the first OpenID login needs the server
// password, which only the app's own screen asks for).
function isOpenIdLoginTheWayIn() {
  return getActiveLoginMethod() === 'openid' && getOwnerCount() > 0;
}

// The provider's login URL, or null when it can't or shouldn't be used.
export async function getOpenIdLoginUrl(): Promise<string | null> {
  if (!isOpenIdLoginTheWayIn()) {
    return null;
  }

  const serverHostname: unknown = getServerHostname();
  if (typeof serverHostname !== 'string') {
    return null;
  }

  let returnUrl: string;
  try {
    returnUrl = new URL(serverHostname).origin;
  } catch {
    return null;
  }

  const { url }: { url?: unknown } = await loginWithOpenIdSetup(returnUrl);
  return typeof url === 'string' ? url : null;
}

async function getOpenIdLoginUrlSafely() {
  try {
    return await getOpenIdLoginUrl();
  } catch {
    console.error('Error preparing the OpenID login redirect');
    return null;
  }
}

function hasSignedInCookie(req: Request) {
  return (req.headers.cookie ?? '')
    .split(';')
    .some(cookie => cookie.trim().startsWith(`${SIGNED_IN_COOKIE}=`));
}

function isPhoneOrTablet(req: Request) {
  return (
    req.get('sec-ch-ua-mobile') === '?1' ||
    /Mobi|Android|iPhone|iPad|iPod/i.test(req.get('user-agent') ?? '')
  );
}

// Phones get the welcome page, whose "Continuar" goes to /openid/start;
// computers go straight to the provider. Returns false when neither applies,
// so the caller can fall back to the app.
async function sendLoggedOutLanding(req: Request, res: Response) {
  if (!isOpenIdLoginTheWayIn()) {
    return false;
  }

  if (isPhoneOrTablet(req)) {
    res.set('Cache-Control', 'no-store');
    res.sendFile(WELCOME_PAGE, { root: config.get('webRoot') }, error => {
      if (error && !res.headersSent) {
        res.redirect(FALLBACK_URL);
      }
    });
    return true;
  }

  const url = await getOpenIdLoginUrlSafely();
  if (!url) {
    return false;
  }
  res.redirect(url);
  return true;
}

function isLoggedOutPageLoad(req: Request) {
  return (
    req.method === 'GET' &&
    LOGIN_PAGES.includes(req.path) &&
    req.accepts('html') === 'html' &&
    !hasSignedInCookie(req) &&
    !PASSWORD_LOGIN_PARAMS.some(param => param in req.query) &&
    !('error' in req.query)
  );
}

// Middleware for the page loads of / and /login.
export async function openIdLoginRedirect(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (isLoggedOutPageLoad(req) && (await sendLoggedOutLanding(req, res))) {
    return;
  }
  next();
}

// GET /openid/welcome: where the app sends logged-out people, and where
// signing out lands. The app's service worker leaves /openid/ to the network,
// so this reaches the server even when the app is installed and would
// otherwise answer / itself.
export async function openIdWelcomeHandler(req: Request, res: Response) {
  if (!(await sendLoggedOutLanding(req, res))) {
    res.redirect(FALLBACK_URL);
  }
}

// GET /openid/start: the welcome page's "Continuar" button.
export async function openIdStartHandler(_req: Request, res: Response) {
  const url = await getOpenIdLoginUrlSafely();
  res.redirect(url ?? FALLBACK_URL);
}
