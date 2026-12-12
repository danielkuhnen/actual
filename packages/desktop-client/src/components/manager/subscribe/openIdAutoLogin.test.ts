import { isPasswordLoginRequested } from './openIdAutoLogin';

describe('isPasswordLoginRequested', () => {
  it.each(['#senha', '#password', '#SENHA', '#Password'])(
    'shows the password form for %s',
    hash => {
      expect(isPasswordLoginRequested(hash)).toBe(true);
    },
  );

  it.each(['', '#', '#openid', '#senhas', '?senha'])(
    'goes to the OpenID provider for "%s"',
    hash => {
      expect(isPasswordLoginRequested(hash)).toBe(false);
    },
  );
});
