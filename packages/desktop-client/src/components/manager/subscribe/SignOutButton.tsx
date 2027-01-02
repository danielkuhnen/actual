// Fiwell: on phones the user menu with "Sign out" is only on the budget list,
// which people rarely see, so the mobile settings page shows this button too.
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';

import { useServerURL } from '#components/ServerContext';
import { useDispatch } from '#redux';

import { signOutEverywhere } from './openIdAutoLogin';

export function SignOutButton() {
  const dispatch = useDispatch();
  const serverURL = useServerURL();

  if (!serverURL) {
    return null;
  }

  return (
    <Button
      onPress={() => void dispatch(signOutEverywhere())}
      style={{ padding: 10 }}
    >
      <Trans>Sign out</Trans>
    </Button>
  );
}
