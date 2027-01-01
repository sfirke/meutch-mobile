import {
  isApiError,
  RequestTimeoutError,
  UnreadableResponseError,
} from './api';
import { SessionExpiredError, SessionRequiredError } from './session';

export type ErrorCopyKey =
  | 'RATE_LIMIT_EXCEEDED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'API_READ_ONLY'
  | 'API_DISABLED'
  | 'BAD_REQUEST'
  | 'INVALID_ACTION'
  | 'CONFLICT'
  | 'VALIDATION_ERROR'
  | 'PAYLOAD_TOO_LARGE'
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'SESSION_EXPIRED'
  | 'UNREADABLE_RESPONSE'
  | 'UNKNOWN';

export type ErrorCopy = {
  title: string;
  message: string;
  canRetry: boolean;
};

export type ErrorCopyOverrides = Partial<
  Record<ErrorCopyKey, Partial<ErrorCopy>>
>;

const RATE_LIMIT_COPY: ErrorCopy = {
  title: 'Slow down',
  message: "You're doing that a bit too fast. Try again in a moment.",
  canRetry: true,
};

const FORBIDDEN_COPY: ErrorCopy = {
  title: "You don't have access",
  message: "You don't have permission to see this.",
  canRetry: false,
};

const NOT_FOUND_COPY: ErrorCopy = {
  title: 'Not found',
  message: "This isn't available anymore.",
  canRetry: false,
};

// Titles for write failures whose message comes from the backend verbatim.
// BAD_REQUEST is what "already a member / already requested" returns.
const WRITE_FAILURE_TITLES = {
  BAD_REQUEST: "That didn't work",
  INVALID_ACTION: "That didn't work",
  CONFLICT: 'Already done',
  VALIDATION_ERROR: 'Check your input',
} as const;

const MAINTENANCE_COPY: ErrorCopy = {
  title: 'Meutch is temporarily unavailable',
  message: "We're doing some maintenance. Please try again soon.",
  canRetry: true,
};

const PAYLOAD_TOO_LARGE_COPY: ErrorCopy = {
  title: 'Photos are too large',
  message: 'Try fewer or smaller photos.',
  canRetry: false,
};

const OFFLINE_COPY: ErrorCopy = {
  title: 'You appear to be offline',
  message: 'Check your connection and try again.',
  canRetry: true,
};

const TIMEOUT_COPY: ErrorCopy = {
  title: "Couldn't reach Meutch",
  message: 'Check your connection and try again.',
  canRetry: true,
};

const SESSION_EXPIRED_COPY: ErrorCopy = {
  title: 'Please sign in again',
  message: 'Your session has ended.',
  canRetry: false,
};

const UNREADABLE_RESPONSE_COPY: ErrorCopy = {
  title: "Couldn't read Meutch's reply",
  message:
    "Meutch replied, but the app couldn't read the response. Updating the app may help.",
  canRetry: true,
};

const GENERIC_COPY: ErrorCopy = {
  title: 'Something went wrong',
  message: 'Please try again.',
  canRetry: true,
};

// Expo's fetch rejects with an unexported FetchError whose message starts
// "fetch failed"; React Native's fetch and browsers reject with a TypeError.
function isNetworkFailure(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof Error && error.message.startsWith('fetch failed'))
  );
}

/** True when the server could not be reached, rather than answering with an error. */
export function isConnectionFailure(error: unknown): boolean {
  return error instanceof RequestTimeoutError || isNetworkFailure(error);
}

function classify(error: unknown): { key: ErrorCopyKey; copy: ErrorCopy } {
  if (
    error instanceof SessionExpiredError ||
    error instanceof SessionRequiredError
  ) {
    return { key: 'SESSION_EXPIRED', copy: SESSION_EXPIRED_COPY };
  }

  if (isApiError(error)) {
    // A proxy may answer 413 with a non-JSON body, which reads as API_ERROR.
    if (error.code === 'PAYLOAD_TOO_LARGE' || error.status === 413) {
      return { key: 'PAYLOAD_TOO_LARGE', copy: PAYLOAD_TOO_LARGE_COPY };
    }

    switch (error.code) {
      case 'RATE_LIMIT_EXCEEDED':
        return { key: 'RATE_LIMIT_EXCEEDED', copy: RATE_LIMIT_COPY };
      case 'FORBIDDEN':
        return { key: 'FORBIDDEN', copy: FORBIDDEN_COPY };
      case 'NOT_FOUND':
        return { key: 'NOT_FOUND', copy: NOT_FOUND_COPY };
      case 'API_READ_ONLY':
        return { key: 'API_READ_ONLY', copy: MAINTENANCE_COPY };
      case 'API_DISABLED':
        return { key: 'API_DISABLED', copy: MAINTENANCE_COPY };
      case 'BAD_REQUEST':
      case 'INVALID_ACTION':
      case 'CONFLICT':
      case 'VALIDATION_ERROR':
        return {
          key: error.code,
          copy: {
            title: WRITE_FAILURE_TITLES[error.code],
            message: error.message || GENERIC_COPY.message,
            canRetry: false,
          },
        };
      default:
        // An unrecognised ApiError's message comes from our own backend, so
        // (unlike an arbitrary thrown error) it is safe to show verbatim.
        return {
          key: 'UNKNOWN',
          copy: {
            ...GENERIC_COPY,
            message: error.message || GENERIC_COPY.message,
          },
        };
    }
  }

  if (error instanceof RequestTimeoutError) {
    return { key: 'TIMEOUT', copy: TIMEOUT_COPY };
  }

  if (error instanceof UnreadableResponseError) {
    return { key: 'UNREADABLE_RESPONSE', copy: UNREADABLE_RESPONSE_COPY };
  }

  if (isNetworkFailure(error)) {
    return { key: 'OFFLINE', copy: OFFLINE_COPY };
  }

  return { key: 'UNKNOWN', copy: GENERIC_COPY };
}

// A client-side error's message can name internals, so only development
// builds show it, to tell a bad input from a client bug.
function withDevDetail(copy: ErrorCopy, error: unknown): ErrorCopy {
  if (typeof __DEV__ === 'undefined' || !__DEV__) {
    return copy;
  }

  const detail = error instanceof Error ? error.message : String(error);

  return detail ? { ...copy, message: `${copy.message} (${detail})` } : copy;
}

/**
 * Maps an already-parsed error to member-facing copy. Never re-parses a
 * response — pass it the error `api.ts` / `session.ts` already threw.
 */
export function describeError(
  error: unknown,
  overrides?: ErrorCopyOverrides,
): ErrorCopy {
  const { key, copy } = classify(error);
  const result = { ...copy, ...overrides?.[key] };

  // An ApiError's message is already shown; these come from the client.
  return key === 'UNREADABLE_RESPONSE' ||
    (key === 'UNKNOWN' && !isApiError(error))
    ? withDevDetail(result, error)
    : result;
}

/** A 422 puts the per-field reason in `details[field]`; prefer it over the generic. */
export function readFieldError(error: unknown, field: string): string | null {
  if (!isApiError(error)) {
    return null;
  }

  const detail = error.details?.[field];

  if (Array.isArray(detail)) {
    const [first] = detail;

    return typeof first === 'string' ? first : null;
  }

  return typeof detail === 'string' ? detail : null;
}

/** Shown when `isUnconfirmedWriteError` is true of a sent message, since trying
 * again could send it twice. */
export const UNCONFIRMED_MESSAGE_COPY =
  "We couldn't confirm your message was sent. Check the conversation before sending it again.";

/** For photo-upload screens: `describeError(error, UPLOAD_ERROR_OVERRIDES)`. */
export const UPLOAD_ERROR_OVERRIDES: ErrorCopyOverrides = {
  TIMEOUT: {
    title: "Upload didn't finish",
    message: 'Check your connection and try again. Your photos were not saved.',
  },
  OFFLINE: {
    message: 'Check your connection and try again. Your photos were not saved.',
  },
};

/**
 * Loan writes get a 403 that says why (not the borrower, not the owner), so
 * show the backend's message instead of the read-oriented FORBIDDEN copy.
 */
export function forbiddenMessageOverride(
  error: unknown,
): ErrorCopyOverrides | undefined {
  return isApiError(error) && error.code === 'FORBIDDEN' && error.message
    ? { FORBIDDEN: { message: error.message } }
    : undefined;
}
