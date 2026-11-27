export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'INSUFFICIENT_STOCK'
  | 'DATABASE_ERROR'
  | 'STORAGE_ERROR'
  | 'LICENSE_LIMIT'
  | 'UNKNOWN_ERROR';

/**
 * Typed application error shared across repositories, services, and UI handlers.
 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly cause?: unknown;

  constructor(code: AppErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.cause = cause;
  }
}

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: AppError };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function err<T = never>(code: AppErrorCode, message: string, cause?: unknown): Result<T> {
  return { ok: false, error: new AppError(code, message, cause) };
}

/**
 * Normalizes any thrown value into an AppError without leaking raw SQL/system internals.
 */
export function toAppError(error: unknown, fallbackCode: AppErrorCode = 'UNKNOWN_ERROR'): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (error instanceof Error) {
    return new AppError(fallbackCode, error.message, error);
  }
  return new AppError(fallbackCode, 'An unexpected error occurred.', error);
}
