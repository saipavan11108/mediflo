/** Standardized error codes across domain, AI, auth, validation, and Firestore layers. */
export enum AppErrorCode {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  NOT_FOUND = 'NOT_FOUND',
  NETWORK_ERROR = 'NETWORK_ERROR',
  TIMEOUT = 'TIMEOUT',
  RATE_LIMITED = 'RATE_LIMITED',
  AI_SCHEMA_INVALID = 'AI_SCHEMA_INVALID',
  AI_UNAVAILABLE = 'AI_UNAVAILABLE',
  FIRESTORE_ERROR = 'FIRESTORE_ERROR',
  UNKNOWN = 'UNKNOWN',
}

/** Structured Firestore operation types for rule diagnostics. */
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

/** Diagnostic payload thrown on Firestore permission or write failures. */
export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * Typed application error carrying a machine-readable code, safe user-facing message,
 * and optional retryability flag. Never exposes credentials or raw secrets.
 */
export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly userMessage: string;
  public readonly retryable: boolean;
  public readonly statusCode: number;

  constructor(options: {
    code: AppErrorCode;
    message: string;
    userMessage?: string;
    retryable?: boolean;
    statusCode?: number;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = 'AppError';
    this.code = options.code;
    this.userMessage = options.userMessage ?? options.message;
    this.retryable = options.retryable ?? false;
    this.statusCode = options.statusCode ?? 500;
  }
}

/**
 * Convert an unknown thrown value into a safe, typed {@link AppError}.
 *
 * @param error Unknown caught value.
 * @param fallbackMessage Friendly default message if the input is not an Error.
 * @returns Normalized AppError instance.
 */
export function toAppError(
  error: unknown,
  fallbackMessage = 'An unexpected error occurred. Please try again.',
): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return new AppError({
        code: AppErrorCode.TIMEOUT,
        message: 'Request timed out or was cancelled.',
        userMessage: 'The request timed out. Please try again.',
        retryable: true,
        statusCode: 408,
        cause: error,
      });
    }
    return new AppError({
      code: AppErrorCode.UNKNOWN,
      message: error.message || fallbackMessage,
      userMessage: fallbackMessage,
      retryable: false,
      cause: error,
    });
  }
  return new AppError({
    code: AppErrorCode.UNKNOWN,
    message: fallbackMessage,
    userMessage: fallbackMessage,
    retryable: false,
  });
}

/**
 * Extract a clean, user-friendly error message without leaking internal stack traces
 * or auth metadata JSON.
 *
 * @param error Unknown error value.
 * @returns Plain-language message suitable for role="alert" banners.
 */
export function getSafeUserErrorMessage(error: unknown): string {
  if (error instanceof AppError) {
    return error.userMessage;
  }
  if (error instanceof Error) {
    if (error.message.startsWith('{') && error.message.includes('"operationType"')) {
      return 'You do not have permission to complete this database action, or your session has expired.';
    }
    if (error.message.includes('Quota exceeded')) {
      return 'Daily database quota exceeded. Quota resets at midnight Pacific time.';
    }
    return error.message;
  }
  return 'An unexpected error occurred.';
}
