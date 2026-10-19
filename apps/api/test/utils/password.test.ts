import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';

describe('password', () => {
  it('verifies the right password against its hash', async () => {
    const hash = await hashPassword('long-password');
    expect(hash).not.toBe('long-password');
    await expect(verifyPassword('long-password', hash)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword('long-password');
    await expect(verifyPassword('long-passwore', hash)).resolves.toBe(false);
  });

  it('salts each hash', async () => {
    expect(await hashPassword('long-password')).not.toBe(await hashPassword('long-password'));
  });
});
