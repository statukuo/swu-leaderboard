import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/httpError.js';
import { isDuplicateDisplayName, isDuplicateEmail, isUniqueViolation } from '../db/database.js';

/** Errors from express.json() (malformed JSON, body too large) carry a 4xx status meant for the client. */
function isClientBodyError(err: unknown): err is { status: number } {
  const { status, expose, type } = (err ?? {}) as { status?: unknown; expose?: unknown; type?: unknown };
  return typeof status === 'number' && status >= 400 && status < 500 && expose === true && typeof type === 'string';
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json(err.code ? { error: err.message, code: err.code } : { error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: err.issues.map((i) => i.message).join(', ') });
    return;
  }
  if (isClientBodyError(err)) {
    res.status(err.status).json({ error: err.status === 413 ? 'Request body is too large' : 'Invalid request body' });
    return;
  }
  if (isDuplicateEmail(err)) {
    res.status(409).json({ error: 'Email already in use' });
    return;
  }
  if (isDuplicateDisplayName(err)) {
    res.status(409).json({ error: 'This display name is already taken' });
    return;
  }
  if (isUniqueViolation(err)) {
    res.status(409).json({ error: 'This conflicts with existing data, please retry' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
};
