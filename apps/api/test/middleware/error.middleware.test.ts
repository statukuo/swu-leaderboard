import type { Request, Response } from 'express';
import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../../src/middleware/error.middleware.js';
import { HttpError } from '../../src/utils/httpError.js';

function handle(err: unknown): { status: number; body: unknown } {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  errorHandler(err, {} as Request, res as unknown as Response, vi.fn());
  return { status: res.status.mock.calls[0]![0] as number, body: res.json.mock.calls[0]![0] };
}

describe('errorHandler', () => {
  it('sends HttpErrors with their status, message and code', () => {
    expect(handle(new HttpError(404, 'User not found'))).toEqual({ status: 404, body: { error: 'User not found' } });
    expect(handle(new HttpError(403, 'Confirm first', 'EMAIL_NOT_VERIFIED'))).toEqual({
      status: 403,
      body: { error: 'Confirm first', code: 'EMAIL_NOT_VERIFIED' },
    });
  });

  it('joins validation messages into a 400', () => {
    const result = z.object({ a: z.string('A is required'), b: z.number('B is required') }).safeParse({});
    expect(handle(result.error)).toEqual({ status: 400, body: { error: 'A is required, B is required' } });
  });

  it('passes on body parser errors as client errors', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: true,
      type: 'entity.too.large',
    });
    const malformed = Object.assign(new SyntaxError('Unexpected end of JSON input'), {
      status: 400,
      expose: true,
      type: 'entity.parse.failed',
    });
    expect(handle(tooLarge)).toEqual({ status: 413, body: { error: 'Request body is too large' } });
    expect(handle(malformed)).toEqual({ status: 400, body: { error: 'Invalid request body' } });
  });

  it('maps a duplicate email to 409 on Postgres and SQLite', () => {
    const expected = { status: 409, body: { error: 'Email already in use' } };
    expect(handle({ code: '23505', constraint: 'users_email_key' })).toEqual(expected);
    expect(handle({ code: 'SQLITE_CONSTRAINT_UNIQUE', message: 'UNIQUE constraint failed: users.email' })).toEqual(
      expected,
    );
  });

  it('maps a duplicate display name to 409', () => {
    expect(handle({ code: '23505', constraint: 'users_display_name_lower_idx' })).toEqual({
      status: 409,
      body: { error: 'This display name is already taken' },
    });
  });

  it('maps other unique violations to a generic 409', () => {
    expect(handle({ code: '23505', constraint: 'seasons_one_active_idx' })).toEqual({
      status: 409,
      body: { error: 'This conflicts with existing data, please retry' },
    });
  });

  it('hides unexpected errors behind a 500', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(handle(new Error('secret details'))).toEqual({ status: 500, body: { error: 'Internal server error' } });
    expect(log).toHaveBeenCalled();
  });
});
