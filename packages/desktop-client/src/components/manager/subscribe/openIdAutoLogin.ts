// Fiwell: logged-out visitors of the web app go straight to the OpenID
// provider's own login page (Auth0, with the Fiwell logo and background)
// instead of Actual's "Sign in with OpenID" screen, as Fiwell v1 did.
// `/login#senha` (or `/login#password`) still shows Actual's screen, with the
// password form selected. Signing out also ends the provider's session;
// otherwise the login page would sign the person straight back in.
// Kept in its own file to ease upstream syncs.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';

import { send } from '@actual-app/core/platform/client/connection';
import { isElectron } from '@actual-app/core/shared/environment';
import * as Platform from '@actual-app/core/shared/platform';

import {
  useAvailableLoginMethods,
  useLoginMethod,
} from '#components/ServerContext';
import { createAppAsyncThunk } from '#redux';
import { signOut } from '#users/usersSlice';

const PASSWORD_LOGIN_HASHES = ['#senha', '#password'];

// Set by signOutEverywhere for the rest of this page load:
// - leaving: the browser is on its way to the provider's logout page, so the
//   login page waits instead of starting a new sign-in;
// - blocked: the provider's session could not be ended, so the login page
//   shows Actual's screen instead of signing the person back in.
let autoLoginState: 'allowed' | 'leaving' | 'blocked' = 'allowed';

export function isPasswordLoginRequested(hash: string) {
  return PASSWORD_LOGIN_HASHES.includes(hash.toLowerCase());
}

// The desktop and mobile apps sign in through the system browser; opening it
// on its own at launch would be surprising, so they keep the button.
function isWebBrowser() {
  return !isElectron() && !Platform.isNativeMobileApp;
}

// The login method the login page starts on: the server's active one, or the
// password form for `/login#senha`.
export function useInitialLoginMethod() {
  const location = useLocation();
  const loginMethods = useAvailableLoginMethods();
  const activeMethod = useLoginMethod();

  if (
    isPasswordLoginRequested(location.hash) &&
    loginMethods.some(method => method.method === 'password')
  ) {
    return 'password';
  }
  return activeMethod;
}

type UseOpenIdAutoLoginArgs = {
  checked: boolean;
  setError: (error: string) => void;
};

// Returns true while the login page should show only a spinner, because the
// browser is being sent to the provider.
export function useOpenIdAutoLogin({
  checked,
  setError,
}: UseOpenIdAutoLoginArgs) {
  const location = useLocation();
  const activeMethod = useLoginMethod();
  const [stateOnMount] = useState(() => autoLoginState);
  const [status, setStatus] = useState<'pending' | 'redirecting' | 'off'>(
    'pending',
  );

  const isWanted =
    stateOnMount === 'allowed' &&
    isWebBrowser() &&
    activeMethod === 'openid' &&
    !isPasswordLoginRequested(location.hash) &&
    !new URLSearchParams(location.search).has('error');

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

      const result = await send('subscribe-sign-in', {
        returnUrl: window.location.origin,
        loginMethod: 'openid',
      });
      if (isCancelled) {
        return;
      }
      const redirectUrl = 'redirectUrl' in result ? result.redirectUrl : null;
      if ('error' in result || !redirectUrl) {
        setError(('error' in result && result.error) || 'internal-error');
        setStatus('off');
        return;
      }

      setStatus('redirecting');
      // replace(): going back from the provider's page should not land on a
      // page that only redirects again.
      window.location.replace(redirectUrl);
    })();

    return () => {
      isCancelled = true;
    };
  }, [checked, isWanted, status, setError]);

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

async function getOpenIdLogoutUrl() {
  const serverUrl = await send('get-server-url');
  if (!serverUrl) {
    return null;
  }

  try {
    const returnUrl = encodeURIComponent(window.location.origin);
    const res = await fetch(
      `${serverUrl.replace(/\/$/, '')}/openid/logout?returnUrl=${returnUrl}`,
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

// "Sign out" from the user menu: ends the Fiwell session and, for an OpenID
// session in the browser, the provider's session too. The provider then sends
// the browser back here, where the login page goes to the provider's login.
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
    if (isOpenIdSession) {
      autoLoginState = logoutUrl ? 'leaving' : 'blocked';
    }

    await dispatch(signOut());

    if (logoutUrl) {
      window.location.href = logoutUrl;
    }
  },
);
