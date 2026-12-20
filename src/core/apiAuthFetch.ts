let authGetter: (() => any) | null = null;

export function registerApiAuthProvider(getAuth: () => any): void {
  authGetter = getAuth;
}

export async function getApiBearerToken(): Promise<string> {
  try {
    const auth = authGetter ? authGetter() : null;
    const user = auth && auth.currentUser;
    if (user && typeof user.getIdToken === 'function') {
      return await user.getIdToken();
    }
  } catch {
    // ignore token lookup failures and let server reject if protected
  }
  return '';
}

export async function apiAuthFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = await getApiBearerToken();
  const headers = new Headers(init.headers || undefined);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', 'Bearer ' + token);
  }
  return fetch(input, { ...init, headers });
}
