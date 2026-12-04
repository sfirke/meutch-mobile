import { buildJsonRequestInit, readJsonOrThrow, type ApiFetch } from './api';
import {
  ITEM_CLAIM_STATUSES,
  parseItemDetail,
  type ItemClaimStatus,
  type ItemDetail,
} from './items';
import {
  isNullableString,
  isNumber,
  isObject,
  isString,
  matchEnum,
  parseArray,
  parseUserSummary,
  type UserSummary,
} from './parse';

export const GIVEAWAY_INTEREST_STATUSES = ['active', 'selected'] as const;

export type GiveawayInterestStatus =
  (typeof GIVEAWAY_INTEREST_STATUSES)[number];

export type GiveawayInterest = {
  id: string;
  status: GiveawayInterestStatus;
  created_at: string;
  message: string | null;
  user: UserSummary;
  conversation_message_id: string | null;
  unread_count: number;
  message_count: number;
};

export type GiveawayActions = {
  select_recipient: boolean;
  change_recipient: boolean;
  release_to_all: boolean;
  confirm_handoff: boolean;
};

export type GiveawayInterestItemState = {
  id: string;
  claim_status: ItemClaimStatus | null;
  /** Bare user id, not a UserSummary. */
  claimed_by: string | null;
  interested_count: number;
};

export type GiveawayInterestCollection = {
  item: GiveawayInterestItemState;
  actions: GiveawayActions;
  /** Server order: oldest first. */
  interests: GiveawayInterest[];
};

export type RecipientSelection = {
  method: 'first' | 'random' | 'next' | 'manual';
  /** Sent as user_id only when method is 'manual'. */
  userId?: string;
};

/** Mutation responses carry the selected interest without thread metadata. */
export type SelectedGiveawayInterest = Pick<
  GiveawayInterest,
  'id' | 'status' | 'created_at' | 'message' | 'user'
>;

export type RecipientMutationResponse = {
  item: ItemDetail;
  selected_interest: SelectedGiveawayInterest;
};

export type GiveawayItemResponse = { item: ItemDetail };

export const GIVEAWAY_ACTIONS = [
  'release-to-all',
  'confirm-handoff',
  'mark-given-away',
] as const;

export type GiveawayAction = (typeof GIVEAWAY_ACTIONS)[number];

export type FetchGiveawayInterestsOptions = {
  signal?: AbortSignal;
};

const INVALID_GIVEAWAY_INTERESTS = 'Invalid giveaway interests payload.';
const INVALID_GIVEAWAY_INTEREST = 'Invalid giveaway interest payload.';
const INVALID_RECIPIENT_MUTATION = 'Invalid recipient mutation payload.';
const INVALID_GIVEAWAY_ITEM = 'Invalid giveaway item payload.';

function parseSelectedInterest(value: unknown): SelectedGiveawayInterest {
  if (!isObject(value)) {
    throw new Error(INVALID_GIVEAWAY_INTEREST);
  }

  const { id, status, created_at: createdAt, message, user } = value;
  const parsedStatus = matchEnum(
    typeof status === 'string' ? status : null,
    GIVEAWAY_INTEREST_STATUSES,
  );

  if (
    !isString(id) ||
    !parsedStatus ||
    !isString(createdAt) ||
    !isNullableString(message)
  ) {
    throw new Error(INVALID_GIVEAWAY_INTEREST);
  }

  return {
    id,
    status: parsedStatus,
    created_at: createdAt,
    message: message ?? null,
    user: parseUserSummary(user, INVALID_GIVEAWAY_INTEREST),
  };
}

function parseGiveawayInterest(value: unknown): GiveawayInterest {
  if (!isObject(value)) {
    throw new Error(INVALID_GIVEAWAY_INTEREST);
  }

  const {
    conversation_message_id: conversationMessageId,
    message_count: messageCount,
    unread_count: unreadCount,
  } = value;

  if (
    !isNullableString(conversationMessageId) ||
    !isNumber(unreadCount) ||
    !isNumber(messageCount)
  ) {
    throw new Error(INVALID_GIVEAWAY_INTEREST);
  }

  return {
    ...parseSelectedInterest(value),
    conversation_message_id: conversationMessageId ?? null,
    unread_count: unreadCount,
    message_count: messageCount,
  };
}

function parseGiveawayActions(value: unknown): GiveawayActions {
  if (!isObject(value)) {
    throw new Error(INVALID_GIVEAWAY_INTERESTS);
  }

  const {
    change_recipient: changeRecipient,
    confirm_handoff: confirmHandoff,
    release_to_all: releaseToAll,
    select_recipient: selectRecipient,
  } = value;

  if (
    typeof changeRecipient !== 'boolean' ||
    typeof confirmHandoff !== 'boolean' ||
    typeof releaseToAll !== 'boolean' ||
    typeof selectRecipient !== 'boolean'
  ) {
    throw new Error(INVALID_GIVEAWAY_INTERESTS);
  }

  return {
    select_recipient: selectRecipient,
    change_recipient: changeRecipient,
    release_to_all: releaseToAll,
    confirm_handoff: confirmHandoff,
  };
}

function parseInterestItemState(value: unknown): GiveawayInterestItemState {
  if (!isObject(value)) {
    throw new Error(INVALID_GIVEAWAY_INTERESTS);
  }

  const {
    claim_status: claimStatus,
    claimed_by: claimedBy,
    id,
    interested_count: interestedCount,
  } = value;

  if (
    !isString(id) ||
    !isNullableString(claimStatus) ||
    !isNullableString(claimedBy) ||
    !isNumber(interestedCount)
  ) {
    throw new Error(INVALID_GIVEAWAY_INTERESTS);
  }

  return {
    id,
    claim_status: matchEnum(claimStatus, ITEM_CLAIM_STATUSES),
    claimed_by: claimedBy ?? null,
    interested_count: interestedCount,
  };
}

export function parseGiveawayInterestCollection(
  value: unknown,
): GiveawayInterestCollection {
  if (!isObject(value)) {
    throw new Error(INVALID_GIVEAWAY_INTERESTS);
  }

  return {
    item: parseInterestItemState(value.item),
    actions: parseGiveawayActions(value.actions),
    interests: parseArray(value.interests, INVALID_GIVEAWAY_INTERESTS).map(
      parseGiveawayInterest,
    ),
  };
}

export function parseRecipientMutationResponse(
  value: unknown,
): RecipientMutationResponse {
  if (!isObject(value)) {
    throw new Error(INVALID_RECIPIENT_MUTATION);
  }

  return {
    item: parseItemDetail(value.item),
    selected_interest: parseSelectedInterest(value.selected_interest),
  };
}

export function parseGiveawayItemResponse(
  value: unknown,
): GiveawayItemResponse {
  if (!isObject(value)) {
    throw new Error(INVALID_GIVEAWAY_ITEM);
  }

  return { item: parseItemDetail(value.item) };
}

function buildSelectionBody(selection: RecipientSelection) {
  return selection.method === 'manual'
    ? { selection_method: selection.method, user_id: selection.userId }
    : { selection_method: selection.method };
}

export async function fetchGiveawayInterests(
  fetchImpl: ApiFetch,
  itemId: string,
  options?: FetchGiveawayInterestsOptions,
): Promise<GiveawayInterestCollection> {
  const response = await fetchImpl(
    `/items/${encodeURIComponent(itemId)}/giveaway-interests`,
    { signal: options?.signal },
  );

  return parseGiveawayInterestCollection(
    await readJsonOrThrow<unknown>(response),
  );
}

async function postRecipientSelection(
  fetchImpl: ApiFetch,
  itemId: string,
  step: 'select' | 'change',
  selection: RecipientSelection,
): Promise<RecipientMutationResponse> {
  const response = await fetchImpl(
    `/items/${encodeURIComponent(itemId)}/recipient/${step}`,
    buildJsonRequestInit(buildSelectionBody(selection), { method: 'POST' }),
  );

  return parseRecipientMutationResponse(
    await readJsonOrThrow<unknown>(response),
  );
}

export function selectRecipient(
  fetchImpl: ApiFetch,
  itemId: string,
  selection: RecipientSelection,
): Promise<RecipientMutationResponse> {
  return postRecipientSelection(fetchImpl, itemId, 'select', selection);
}

export function changeRecipient(
  fetchImpl: ApiFetch,
  itemId: string,
  selection: RecipientSelection,
): Promise<RecipientMutationResponse> {
  return postRecipientSelection(fetchImpl, itemId, 'change', selection);
}

export async function performGiveawayAction(
  fetchImpl: ApiFetch,
  itemId: string,
  action: GiveawayAction,
): Promise<GiveawayItemResponse> {
  const response = await fetchImpl(
    `/items/${encodeURIComponent(itemId)}/${action}`,
    { method: 'POST', headers: { Accept: 'application/json' } },
  );

  return parseGiveawayItemResponse(await readJsonOrThrow<unknown>(response));
}
