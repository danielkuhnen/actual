import { isPasswordLoginRequested } from './openIdAutoLogin';

describe('isPasswordLoginRequested', () => {
  it.each([
    { hash: '#senha', search: '' },
    { hash: '#password', search: '' },
    { hash: '#SENHA', search: '' },
    { hash: '', search: '?senha' },
    { hash: '', search: '?password' },
    { hash: '', search: '?error=x&senha' },
  ])('shows the password form for $search$hash', location => {
    expect(isPasswordLoginRequested(location)).toBe(true);
  });

  it.each([
    { hash: '', search: '' },
    { hash: '#', search: '' },
    { hash: '#openid', search: '' },
    { hash: '#senhas', search: '' },
    { hash: '', search: '?senhas' },
    { hash: '', search: '?error=senha' },
  ])('goes to the OpenID provider for "$search$hash"', location => {
    expect(isPasswordLoginRequested(location)).toBe(false);
  });
});
