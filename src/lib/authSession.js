export const AUTH_UNAUTHORIZED_EVENT = 'mh:auth-unauthorized';

export function persistAuthSession({ user, accessToken }) {
  localStorage.setItem('mh_token', accessToken);
  localStorage.setItem('mh_user', JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem('mh_token');
  localStorage.removeItem('mh_user');
}

export function parseJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function isTokenExpired(token, bufferSeconds = 60) {
  const payload = parseJwtPayload(token);
  if (!payload || typeof payload.exp !== 'number') return false;
  return Date.now() / 1000 >= payload.exp - bufferSeconds;
}

export function getSession() {
  try {
    const token = localStorage.getItem('mh_token');
    const user = JSON.parse(localStorage.getItem('mh_user') || 'null');
    return { token, user, loggedIn: !!token };
  } catch { return { token: null, user: null, loggedIn: false }; }
}
