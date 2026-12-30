import { buildJsonRequestInit, readJsonOrThrow, type ApiFetch } from './api';
import {
  addCalendarDays,
  addCalendarMonths,
  calendarDateFromLocalDate,
  formatCalendarDate,
} from './dates';
import { parseMessageSummary, type MessageSummary } from './messages';
import {
  buildQueryString,
  isNullableString,
  isObject,
  isString,
  matchEnum,
  parseArray,
  parsePagination,
  parseUserSummary,
  type Pagination,
  type QueryParam,
  type UserSummary,
} from './parse';

/** Deleted requests 404, so the API only ever sends these two. */
export const REQUEST_STATUSES = ['open', 'fulfilled'] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_SEEKING = ['loan', 'giveaway', 'either'] as const;

export type RequestSeeking = (typeof REQUEST_SEEKING)[number];

export const REQUEST_VISIBILITIES = ['circles', 'public'] as const;

export type RequestVisibility = (typeof REQUEST_VISIBILITIES)[number];

export const MY_REQUEST_STATUSES = ['active', 'fulfilled'] as const;

export type MyRequestStatus = (typeof MY_REQUEST_STATUSES)[number];

export const SEEKING_LABELS: Record<RequestSeeking, string> = {
  loan: 'Seeking a loan',
  giveaway: 'Seeking a giveaway',
  either: 'Loan or giveaway',
};

export const VISIBILITY_LABELS: Record<RequestVisibility, string> = {
  public: 'Public',
  circles: 'Circles only',
};

export type RequestSummary = {
  id: string;
  title: string;
  description: string | null;
  seeking: RequestSeeking | null;
  visibility: RequestVisibility | null;
  status: RequestStatus | null;
  /** ISO datetime; only its leading calendar date is meaningful. */
  expires_at: string;
  fulfilled_at: string | null;
  created_at: string;
  user: UserSummary;
  /** A coarse bucket like the feed's; render verbatim. */
  distance: string | null;
};

/** One conversation about the request; the API sends these to the owner only. */
export type RequestConversation = {
  other_user: UserSummary;
  latest_message: {
    id: string;
    body: string;
    timestamp: string;
    is_read: boolean;
  };
};

export type RequestDetailResponse = {
  request: RequestSummary;
  conversations: RequestConversation[];
};

export type RequestListPage = {
  requests: RequestSummary[];
  pagination: Pagination;
};

export type FetchMyRequestsOptions = {
  status: MyRequestStatus;
  page: number;
  perPage?: number;
  signal?: AbortSignal;
};

export type FetchRequestDetailOptions = {
  signal?: AbortSignal;
};

const INVALID_REQUEST = 'Invalid request payload.';
const INVALID_REQUEST_LIST = 'Invalid request list payload.';
const INVALID_REQUEST_DETAIL = 'Invalid request detail payload.';

const LEADING_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

function leadingDate(value: string): string | null {
  return LEADING_DATE_PATTERN.exec(value)?.[0] ?? null;
}

/**
 * Mirrors the backend's `ItemRequest.is_expired`: a request stays open through
 * its whole expiration day, compared as UTC calendar dates.
 */
export function isRequestExpired(request: RequestSummary, now: Date): boolean {
  const expiresOn = leadingDate(request.expires_at);

  return expiresOn !== null && now.toISOString().slice(0, 10) > expiresOn;
}

export type RequestDisplayStatus = 'open' | 'expired' | 'fulfilled';

export function describeRequestStatus(
  request: RequestSummary,
  now: Date,
): RequestDisplayStatus {
  if (request.status === 'fulfilled') {
    return 'fulfilled';
  }

  return isRequestExpired(request, now) ? 'expired' : 'open';
}

/** Formats the leading date of `expires_at` as `Jun 3, 2026`. */
export function formatRequestDate(value: string): string | null {
  const date = leadingDate(value);

  return date ? formatCalendarDate(date) : null;
}

/** Formats `fulfilled_at`, a moment rather than a day, as a local date. */
export function formatFulfilledDate(value: string): string | null {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : formatCalendarDate(calendarDateFromLocalDate(date));
}

export function parseRequestSummary(value: unknown): RequestSummary {
  if (!isObject(value)) {
    throw new Error(INVALID_REQUEST);
  }

  const {
    created_at: createdAt,
    description,
    distance,
    expires_at: expiresAt,
    fulfilled_at: fulfilledAt,
    id,
    seeking,
    status,
    title,
    user,
    visibility,
  } = value;

  if (
    !isString(id) ||
    !isString(title) ||
    !isString(expiresAt) ||
    !isString(createdAt) ||
    !isNullableString(description) ||
    !isNullableString(fulfilledAt) ||
    !isNullableString(distance) ||
    !isNullableString(seeking) ||
    !isNullableString(visibility) ||
    !isNullableString(status)
  ) {
    throw new Error(INVALID_REQUEST);
  }

  return {
    id,
    title,
    description: description ?? null,
    seeking: matchEnum(seeking, REQUEST_SEEKING),
    visibility: matchEnum(visibility, REQUEST_VISIBILITIES),
    status: matchEnum(status, REQUEST_STATUSES),
    expires_at: expiresAt,
    fulfilled_at: fulfilledAt ?? null,
    created_at: createdAt,
    user: parseUserSummary(user, INVALID_REQUEST),
    distance: distance ?? null,
  };
}

function parseRequestConversation(value: unknown): RequestConversation {
  if (!isObject(value) || !isObject(value.latest_message)) {
    throw new Error(INVALID_REQUEST_DETAIL);
  }

  const { body, id, is_read: isRead, timestamp } = value.latest_message;

  if (
    !isString(id) ||
    typeof body !== 'string' ||
    !isString(timestamp) ||
    typeof isRead !== 'boolean'
  ) {
    throw new Error(INVALID_REQUEST_DETAIL);
  }

  return {
    other_user: parseUserSummary(value.other_user, INVALID_REQUEST_DETAIL),
    latest_message: { id, body, timestamp, is_read: isRead },
  };
}

export function parseRequestDetailResponse(
  value: unknown,
): RequestDetailResponse {
  if (!isObject(value)) {
    throw new Error(INVALID_REQUEST_DETAIL);
  }

  return {
    request: parseRequestSummary(value.request),
    conversations: parseArray(value.conversations, INVALID_REQUEST_DETAIL).map(
      parseRequestConversation,
    ),
  };
}

export async function fetchRequestDetail(
  fetchImpl: ApiFetch,
  id: string,
  options?: FetchRequestDetailOptions,
): Promise<RequestDetailResponse> {
  const response = await fetchImpl(`/requests/${encodeURIComponent(id)}`, {
    signal: options?.signal,
  });

  return parseRequestDetailResponse(await readJsonOrThrow<unknown>(response));
}

export function parseRequestListPage(value: unknown): RequestListPage {
  if (!isObject(value)) {
    throw new Error(INVALID_REQUEST_LIST);
  }

  return {
    requests: parseArray(value.requests, INVALID_REQUEST_LIST).map(
      parseRequestSummary,
    ),
    pagination: parsePagination(value.pagination),
  };
}

export async function fetchMyRequests(
  fetchImpl: ApiFetch,
  options: FetchMyRequestsOptions,
): Promise<RequestListPage> {
  const params: QueryParam[] = [
    ['status', options.status],
    ['page', String(options.page)],
  ];

  if (options.perPage !== undefined) {
    params.push(['per_page', String(options.perPage)]);
  }

  const response = await fetchImpl(`/me/requests${buildQueryString(params)}`, {
    signal: options.signal,
  });

  return parseRequestListPage(await readJsonOrThrow<unknown>(response));
}

/** Matches `RequestWritePayloadSchema` in the backend. */
export const REQUEST_TITLE_MAX = 100;
export const REQUEST_DESCRIPTION_MAX = 1000;
export const REQUEST_DEFAULT_EXPIRY_DAYS = 30;
/** The server allows up to `today + relativedelta(months=6)`. */
export const REQUEST_EXPIRY_MAX_MONTHS = 6;

export const REQUEST_FIELDS = [
  'title',
  'description',
  'expires_at',
  'seeking',
  'visibility',
] as const;

export type RequestField = (typeof REQUEST_FIELDS)[number];

/** The full write payload; PATCH is not partial, so edits send all five. */
export type RequestWriteInput = {
  title: string;
  description: string | null;
  /** `YYYY-MM-DD`. */
  expires_at: string;
  seeking: RequestSeeking;
  visibility: RequestVisibility;
};

export type RequestStatusResult = {
  id: string;
  status: string;
};

export type RespondDraft = {
  suggested_body: string;
  seeking_mismatch: string | null;
  visibility_gap: string | null;
};

const INVALID_REQUEST_STATUS = 'Invalid request status payload.';
const INVALID_RESPOND_DRAFT = 'Invalid respond draft payload.';
const INVALID_RESPOND = 'Invalid respond payload.';

/**
 * Trims the text fields and sends a blank description as `null`. Builds a new
 * object with exactly the five write keys: the server rejects unknown keys.
 */
export function toRequestPayload(input: RequestWriteInput): RequestWriteInput {
  const description = input.description?.trim() ?? '';

  return {
    title: input.title.trim(),
    description: description === '' ? null : description,
    expires_at: input.expires_at,
    seeking: input.seeking,
    visibility: input.visibility,
  };
}

/** The date picker's range and default for a request posted on `today`. */
export function requestExpiryBounds(today: string): {
  min: string;
  max: string;
  defaultValue: string;
} {
  return {
    min: today,
    max: addCalendarMonths(today, REQUEST_EXPIRY_MAX_MONTHS),
    defaultValue: addCalendarDays(today, REQUEST_DEFAULT_EXPIRY_DAYS),
  };
}

/** The leading `YYYY-MM-DD` of `expires_at`, or `null` if unparseable. */
export function requestCalendarDate(request: RequestSummary): string | null {
  return leadingDate(request.expires_at);
}

function parseRequestResponse(value: unknown): RequestSummary {
  if (!isObject(value)) {
    throw new Error(INVALID_REQUEST);
  }

  return parseRequestSummary(value.request);
}

function parseRequestStatusResult(value: unknown): RequestStatusResult {
  if (!isObject(value) || !isObject(value.request)) {
    throw new Error(INVALID_REQUEST_STATUS);
  }

  const { id, status } = value.request;

  if (!isString(id) || !isString(status)) {
    throw new Error(INVALID_REQUEST_STATUS);
  }

  return { id, status };
}

export function parseRespondDraft(value: unknown): RespondDraft {
  if (!isObject(value)) {
    throw new Error(INVALID_RESPOND_DRAFT);
  }

  const {
    seeking_mismatch: seekingMismatch,
    suggested_body: suggestedBody,
    visibility_gap: visibilityGap,
  } = value;

  if (
    typeof suggestedBody !== 'string' ||
    !isNullableString(seekingMismatch) ||
    !isNullableString(visibilityGap)
  ) {
    throw new Error(INVALID_RESPOND_DRAFT);
  }

  return {
    suggested_body: suggestedBody,
    seeking_mismatch: seekingMismatch ?? null,
    visibility_gap: visibilityGap ?? null,
  };
}

function requestPath(id: string): string {
  return `/requests/${encodeURIComponent(id)}`;
}

function respondPath(requestId: string, itemId: string): string {
  return `${requestPath(requestId)}/respond/${encodeURIComponent(itemId)}`;
}

export async function createRequest(
  fetchImpl: ApiFetch,
  input: RequestWriteInput,
): Promise<RequestSummary> {
  const response = await fetchImpl(
    '/requests',
    buildJsonRequestInit(toRequestPayload(input), { method: 'POST' }),
  );

  return parseRequestResponse(await readJsonOrThrow<unknown>(response));
}

export async function updateRequest(
  fetchImpl: ApiFetch,
  id: string,
  input: RequestWriteInput,
): Promise<RequestSummary> {
  const response = await fetchImpl(
    requestPath(id),
    buildJsonRequestInit(toRequestPayload(input), { method: 'PATCH' }),
  );

  return parseRequestResponse(await readJsonOrThrow<unknown>(response));
}

export async function deleteRequest(
  fetchImpl: ApiFetch,
  id: string,
): Promise<RequestStatusResult> {
  const response = await fetchImpl(requestPath(id), {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });

  return parseRequestStatusResult(await readJsonOrThrow<unknown>(response));
}

export async function fulfillRequest(
  fetchImpl: ApiFetch,
  id: string,
): Promise<RequestStatusResult> {
  const response = await fetchImpl(`${requestPath(id)}/fulfill`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });

  return parseRequestStatusResult(await readJsonOrThrow<unknown>(response));
}

export async function fetchRespondDraft(
  fetchImpl: ApiFetch,
  requestId: string,
  itemId: string,
): Promise<RespondDraft> {
  const response = await fetchImpl(respondPath(requestId, itemId));

  return parseRespondDraft(await readJsonOrThrow<unknown>(response));
}

export async function respondToRequest(
  fetchImpl: ApiFetch,
  requestId: string,
  itemId: string,
  body: string,
): Promise<MessageSummary> {
  const response = await fetchImpl(
    respondPath(requestId, itemId),
    buildJsonRequestInit({ body }, { method: 'POST' }),
  );
  const value = await readJsonOrThrow<unknown>(response);

  if (!isObject(value)) {
    throw new Error(INVALID_RESPOND);
  }

  return parseMessageSummary(value.message);
}

export function isRequestOwner(
  request: RequestSummary,
  viewerId: string | null | undefined,
): boolean {
  return Boolean(viewerId) && request.user.id === viewerId;
}

/*
 * The can* helpers mirror the server's rules only to decide what to show; the
 * server still enforces them, and its 403/409 messages are shown as returned.
 * The parser keeps only `'open'` and `'fulfilled'`: deleted requests 404, and
 * any other status the server might send (including `'deleted'`) arrives as
 * `null`. An unknown status hides edit, fulfill and offer; delete stays
 * available to the owner because the server answers 409 if it is already gone.
 */

/** An expired request stays editable: editing is how its date is extended. */
export function canEditRequest(
  request: RequestSummary,
  viewerId: string | null | undefined,
): boolean {
  return isRequestOwner(request, viewerId) && request.status === 'open';
}

/** Allowed while the status is open, even after the request has expired. */
export function canFulfillRequest(
  request: RequestSummary,
  viewerId: string | null | undefined,
): boolean {
  return isRequestOwner(request, viewerId) && request.status === 'open';
}

export function canDeleteRequest(
  request: RequestSummary,
  viewerId: string | null | undefined,
): boolean {
  return isRequestOwner(request, viewerId);
}

/** Open means status `'open'` and not past its expiry day. */
export function canOfferItem(
  request: RequestSummary,
  viewerId: string | null | undefined,
  now: Date,
): boolean {
  return (
    !isRequestOwner(request, viewerId) &&
    request.status === 'open' &&
    describeRequestStatus(request, now) === 'open'
  );
}
