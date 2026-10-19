import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from '../../src/utils/token.js';

const SECRET = 'test-secret';

describe('token', () => {
  it('round-trips the user id', () => {
    expect(verifyToken(signToken('user-1', SECRET), SECRET)).toBe('user-1');
  });

  it('rejects a token signed with another secret', () => {
    expect(verifyToken(signToken('user-1', 'other-secret'), SECRET)).toBeNull();
  });

  it('rejects an expired token', () => {
    const expired = jwt.sign({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) - 10 }, SECRET);
    expect(verifyToken(expired, SECRET)).toBeNull();
  });

  it('rejects garbage', () => {
    expect(verifyToken('not-a-jwt', SECRET)).toBeNull();
  });

  it('rejects a token without a string subject', () => {
    expect(verifyToken(jwt.sign({ sub: 42 } as object, SECRET), SECRET)).toBeNull();
    expect(verifyToken(jwt.sign('user-1', SECRET), SECRET)).toBeNull();
  });
});
