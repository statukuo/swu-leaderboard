import type { ErrorCode } from '@swu/shared';

/** Thrown anywhere in a request to send a JSON error with this status. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: ErrorCode,
  ) {
    super(message);
  }
}
