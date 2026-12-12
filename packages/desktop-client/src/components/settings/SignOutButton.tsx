// Fiwell: phones have no title bar, so the user menu with "Sign out" is only
// on the file list. This puts "Sign out" on the mobile settings page too.
// Kept in its own file to ease upstream syncs.
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';

import { signOutEverywhere } from '#components/manager/subscribe/openIdAutoLogin';
import { useServerURL } from '#components/ServerContext';
import { useDispatch } from '#redux';

export function SignOutButton() {
  const dispatch = useDispatch();
  const serverUrl = useServerURL();

  if (!serverUrl) {
    return null;
  }

  return (
    <Button onPress={() => void dispatch(signOutEverywhere())}>
      <Trans>Sign out</Trans>
    </Button>
  );
}
