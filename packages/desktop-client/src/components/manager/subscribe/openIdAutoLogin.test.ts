import { getPostLogoutUrl, isPasswordLoginRequested } from './openIdAutoLogin';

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

describe('getPostLogoutUrl', () => {
  it('sends the browser to the server welcome page', () => {
    expect(
      getPostLogoutUrl({
        serverUrl: 'https://fiwell.example',
        appOrigin: 'https://fiwell.example',
        isNativeMobileApp: false,
      }),
    ).toBe('https://fiwell.example/openid/welcome');
  });

  it('sends the mobile apps back to their own login page', () => {
    expect(
      getPostLogoutUrl({
        serverUrl: 'https://fiwell.example',
        appOrigin: 'capacitor://localhost',
        isNativeMobileApp: true,
      }),
    ).toBe('capacitor://localhost/login');
  });
});
