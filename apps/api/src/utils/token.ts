import jwt from 'jsonwebtoken';

export const AUTH_COOKIE = 'swu_token';
export const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7;

export function signToken(userId: string, secret: string): string {
  return jwt.sign({ sub: userId }, secret, { expiresIn: TOKEN_TTL_SECONDS });
}

/** Returns the user id stored in the token, or null when the token is invalid or expired. */
export function verifyToken(token: string, secret: string): string | null {
  try {
    const payload = jwt.verify(token, secret);
    return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}
