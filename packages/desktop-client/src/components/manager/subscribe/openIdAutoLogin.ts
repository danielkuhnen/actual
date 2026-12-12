// Fiwell: logged-out visitors of the web app never see Actual's "Sign in with
// OpenID" screen. They go to the server's /openid/welcome, which shows
// Fiwell's welcome page on phones and the provider's own login page (Auth0)
// on computers (see sync-server accounts/openid-login-redirect.ts). The
// server already does this for page loads of / and /login; this file does it
// when the app itself is loaded (it is cached for offline use), and keeps the
// `fiwell_signed_in` cookie that tells the server someone is signed in on
// this browser. `/login?senha` or `/login#senha` (or `password`) still shows
// Actual's screen, with the password form selected. Signing out also ends the
// provider's session, then lands on /openid/welcome.
// The iOS and Android apps have no welcome page: a logged-out app opens the
// provider's login page right away, inside its own web view, and signing out
// forgets the provider's session kept in that web view.
// Kept in its own file to ease upstream syncs.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';

import { send } from '@actual-app/core/platform/client/connection';
import { isElectron } from '@actual-app/core/shared/environment';
import * as Platform from '@actual-app/core/shared/platform';
import { CapacitorCookies } from '@capacitor/core';

import {
  useAvailableLoginMethods,
  useLoginMethod,
  useSetServerURL,
} from '#components/ServerContext';
import { createAppAsyncThunk, useSelector } from '#redux';
import { signOut } from '#users/usersSlice';

const PASSWORD_LOGIN_WORDS = ['senha', 'password'];
// Read by the server, see accounts/openid-login-redirect.ts. Only a hint that
// someone is signed in here, never a credential.
const SIGNED_IN_COOKIE = 'fiwell_signed_in';
const ONE_YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

// Set by signOutEverywhere for the rest of this page load:
// - leaving: the browser is on its way to the provider's logout page, so the
//   login page waits instead of starting a new sign-in;
// - blocked: the provider's session could not be ended, so the login page
//   shows Actual's screen instead of signing the person back in.
let autoLoginState: 'allowed' | 'leaving' | 'blocked' = 'allowed';
// Set when a mobile app signs out: its next sign-in asks the provider for the
// login form, even if some of the provider's session survived in the web view.
// In sessionStorage because closing the budget may reload the page.
const PROVIDER_LOGIN_FORM_KEY = 'fiwell-provider-login-form';

type PageLocation = { hash: string; search: string };

export function isPasswordLoginRequested({ hash, search }: PageLocation) {
  const params = new URLSearchParams(search);
  return PASSWORD_LOGIN_WORDS.some(
    word => hash.toLowerCase() === `#${word}` || params.has(word),
  );
}

function isWebBrowser() {
  return !isElectron() && !Platform.isNativeMobileApp;
}

// The desktop app signs in through the system browser; opening it on its own
// at launch would be surprising, so it keeps the button. The mobile apps sign
// in inside their web view (Login.tsx), like the web app.
function isAutoLoginSupported() {
  return isWebBrowser() || Platform.isNativeMobileApp;
}

function setSignedInCookie(isSignedIn: boolean) {
  const maxAge = isSignedIn ? ONE_YEAR_IN_SECONDS : 0;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${SIGNED_IN_COOKIE}=1; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

// Keeps the cookie while someone is signed in, so that the server serves the
// app instead of the welcome page or the provider's login.
export function useSignedInCookie() {
  const userData = useSelector(state => state.user.data);
  const isSignedIn =
    userData != null &&
    'userId' in userData &&
    !!userData.userId &&
    !userData.tokenExpired;

  useEffect(() => {
    if (isSignedIn && isWebBrowser()) {
      setSignedInCookie(true);
    }
  }, [isSignedIn]);
}

// The login method the login page starts on: the server's active one, or the
// password form for `/login?senha`.
export function useInitialLoginMethod() {
  const location = useLocation();
  const loginMethods = useAvailableLoginMethods();
  const activeMethod = useLoginMethod();

  if (
    isPasswordLoginRequested(location) &&
    loginMethods.some(method => method.method === 'password')
  ) {
    return 'password';
  }
  return activeMethod;
}

// The server sends a logged-out browser to the provider before the app has
// ever run there, so the app can meet its server for the first time on the
// way back (/openid-cb). Remember the server as the login page would have.
// Returns true once the server is known.
export function useServerKnownAfterOpenIdLogin() {
  const setServerURL = useSetServerURL();
  const [isServerKnown, setIsServerKnown] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    void (async () => {
      const url = await send('get-server-url');
      const didBootstrap = await send('get-did-bootstrap');
      if (url == null && !didBootstrap && isWebBrowser() && !isCancelled) {
        await setServerURL(window.location.origin, { validate: false });
      }
      if (!isCancelled) {
        setIsServerKnown(true);
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [setServerURL]);

  return isServerKnown;
}

async function getServerUrl() {
  const serverUrl = await send('get-server-url');
  return (serverUrl || window.location.origin).replace(/\/$/, '');
}

type UseOpenIdAutoLoginArgs = {
  checked: boolean;
};

// Returns true while the login page should show only a spinner, because the
// browser is being sent to the welcome page or the provider.
export function useOpenIdAutoLogin({ checked }: UseOpenIdAutoLoginArgs) {
  const location = useLocation();
  const activeMethod = useLoginMethod();
  const [stateOnMount] = useState(() => autoLoginState);
  const [status, setStatus] = useState<'pending' | 'redirecting' | 'off'>(
    'pending',
  );

  const isWanted =
    stateOnMount === 'allowed' &&
    isAutoLoginSupported() &&
    activeMethod === 'openid' &&
    !isPasswordLoginRequested(location) &&
    !new URLSearchParams(location.search).has('error');

  // Whoever sees the login page is not signed in here (any more).
  useEffect(() => {
    if (isWebBrowser()) {
      setSignedInCookie(false);
    }
  }, []);

  useEffect(() => {
    if (!checked || !isWanted || status !== 'pending') {
      return;
    }

    let isCancelled = false;
    void (async () => {
      // Before the first OpenID login the server password is needed to pick
      // the server owner, which only Actual's screen asks for.
      const isOwnerCreated = await send('owner-created');
      if (isCancelled) {
        return;
      }
      if (!isOwnerCreated) {
        setStatus('off');
        return;
      }

      const loginUrl = Platform.isNativeMobileApp
        ? await getAppOpenIdLoginUrl()
        : `${await getServerUrl()}/openid/welcome`;
      if (isCancelled) {
        return;
      }
      if (!loginUrl) {
        setStatus('off');
        return;
      }
      setStatus('redirecting');
      // replace(): going back from the provider's page should not land on a
      // page that only redirects again.
      window.location.replace(loginUrl);
    })();

    return () => {
      isCancelled = true;
    };
  }, [checked, isWanted, status]);

  // A page restored from the back/forward cache would keep showing the
  // spinner without redirecting again, so load it afresh.
  useEffect(() => {
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        window.location.reload();
      }
    }
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  return stateOnMount === 'leaving' || (isWanted && status !== 'off');
}

// The provider's login page for the mobile apps, as the button on Actual's
// screen would open it (Login.tsx): they come back to the web view's origin.
async function getAppOpenIdLoginUrl() {
  try {
    const { error, redirectUrl } = await send('subscribe-sign-in', {
      returnUrl: window.location.origin,
      loginMethod: 'openid',
    });
    if (error || !redirectUrl) {
      return null;
    }
    return takeProviderLoginFormNeeded()
      ? withLoginPrompt(redirectUrl)
      : redirectUrl;
  } catch {
    return null;
  }
}

function takeProviderLoginFormNeeded() {
  try {
    const isNeeded = sessionStorage.getItem(PROVIDER_LOGIN_FORM_KEY) === '1';
    sessionStorage.removeItem(PROVIDER_LOGIN_FORM_KEY);
    return isNeeded;
  } catch {
    return false;
  }
}

// OpenID's prompt=login: the provider asks for the login again instead of
// reusing its session.
export function withLoginPrompt(authorizationUrl: string) {
  const url = new URL(authorizationUrl);
  url.searchParams.set('prompt', 'login');
  return url.toString();
}

// The mobile apps sign in inside their web view, so the provider's session is
// a cookie of that web view. Forgetting the web view's cookies ends it on this
// device, also after the app is closed: the next sign-in shows the provider's
// login form again. The app keeps its own Fiwell session elsewhere, not in
// cookies. No provider logout page is needed (Auth0 would also have to list
// the app's address in its Allowed Logout URLs).
async function forgetProviderSessionInApp() {
  try {
    sessionStorage.setItem(PROVIDER_LOGIN_FORM_KEY, '1');
  } catch {
    // the cookies below are enough
  }
  try {
    await CapacitorCookies.clearAllCookies();
  } catch {
    // prompt=login (above) still asks for the login form next time
  }
}

async function getOpenIdLogoutUrl() {
  try {
    const serverUrl = await getServerUrl();
    const returnUrl = encodeURIComponent(`${serverUrl}/openid/welcome`);
    const res = await fetch(
      `${serverUrl}/openid/logout?returnUrl=${returnUrl}`,
    );
    if (!res.ok) {
      return null;
    }
    const body: { data?: { url?: unknown } } = await res.json();
    return typeof body.data?.url === 'string' ? body.data.url : null;
  } catch {
    return null;
  }
}

// "Sign out" from the user menu (and the mobile settings page): ends the
// Fiwell session and, for an OpenID session, the provider's session too. In
// the browser the provider then sends it to /openid/welcome; the mobile apps
// go back to the provider's login page.
export const signOutEverywhere = createAppAsyncThunk(
  'users/signOutEverywhere',
  async (_, { dispatch, getState }) => {
    const userData = getState().user.data;
    const isOpenIdSession =
      userData != null &&
      'loginMethod' in userData &&
      userData.loginMethod === 'openid';

    const logoutUrl =
      isOpenIdSession && isWebBrowser() ? await getOpenIdLogoutUrl() : null;
    if (isOpenIdSession && Platform.isNativeMobileApp) {
      await forgetProviderSessionInApp();
    } else if (isOpenIdSession) {
      autoLoginState = logoutUrl ? 'leaving' : 'blocked';
    }

    if (isWebBrowser()) {
      setSignedInCookie(false);
    }
    await dispatch(signOut());

    if (logoutUrl) {
      window.location.href = logoutUrl;
    }
  },
);
