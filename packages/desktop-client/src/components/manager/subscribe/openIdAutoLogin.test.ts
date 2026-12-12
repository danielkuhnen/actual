import { isPasswordLoginRequested, withLoginPrompt } from './openIdAutoLogin';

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

describe('withLoginPrompt', () => {
  it('asks the provider for the login form, keeping the other parameters', () => {
    const url = new URL(
      withLoginPrompt(
        'https://auth.example.com/authorize?client_id=abc&state=s%201&scope=openid+email',
      ),
    );
    expect(url.origin + url.pathname).toBe(
      'https://auth.example.com/authorize',
    );
    expect(url.searchParams.get('prompt')).toBe('login');
    expect(url.searchParams.get('client_id')).toBe('abc');
    expect(url.searchParams.get('state')).toBe('s 1');
    expect(url.searchParams.get('scope')).toBe('openid email');
  });

  it('replaces a prompt the URL already has', () => {
    const url = new URL(
      withLoginPrompt('https://auth.example.com/authorize?prompt=none'),
    );
    expect(url.searchParams.getAll('prompt')).toEqual(['login']);
  });
});
