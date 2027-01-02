import {
  buildJsonRequestInit,
  buildMultipartRequestInit,
  readJsonOrThrow,
  UPLOAD_REQUEST_TIMEOUT_MS,
  type ApiFetch,
} from './api';
import {
  buildItemFormData,
  type PhotoChanges,
  type PhotoDraft,
} from './itemPhotos';
import {
  buildQueryString,
  isNullableNumber,
  isNullableString,
  isNumber,
  isObject,
  isString,
  LOAN_STATUSES,
  matchEnum,
  normalizeImageUrl,
  parseArray,
  parseLoanSummary,
  parsePagination,
  parseUserSummary,
  type LoanStatus,
  type LoanSummary,
  type Pagination,
  type QueryParam,
  type UserSummary,
} from './parse';

export type { LoanStatus, UserSummary };
export { LOAN_STATUSES };

export const ITEM_CLAIM_STATUSES = [
  'unclaimed',
  'pending_pickup',
  'claimed',
] as const;

export type ItemClaimStatus = (typeof ITEM_CLAIM_STATUSES)[number];

export const GIVEAWAY_VISIBILITIES = ['default', 'public'] as const;

export type GiveawayVisibility = (typeof GIVEAWAY_VISIBILITIES)[number];

export const VIEWER_INTEREST_STATUSES = ['active', 'selected'] as const;

export type ViewerInterestStatus = (typeof VIEWER_INTEREST_STATUSES)[number];

export type ItemCategory = {
  id: string;
  name: string;
};

export type ItemTag = {
  id: string;
  name: string;
};

export type ItemSummary = {
  id: string;
  name: string;
  description: string | null;
  available: boolean;
  is_giveaway: boolean;
  giveaway_visibility: GiveawayVisibility | null;
  claim_status: ItemClaimStatus | null;
  created_at: string;
  image_url: string | null;
  /** `null` when the owner's account has been deleted. */
  owner: UserSummary | null;
  category: ItemCategory;
  tags: ItemTag[];
};

export type ItemImage = {
  id: string;
  url: string | null;
  position: number;
  created_at: string;
};

export type ItemLoanSummary = LoanSummary;

export type ItemDetail = ItemSummary & {
  images: ItemImage[];
  claimed_by: UserSummary | null;
  current_loan: ItemLoanSummary | null;
  viewer_interest_status: ViewerInterestStatus | null;
  interested_count: number | null;
};

export type ItemViewerState = {
  is_owner: boolean;
  shares_circle_with_owner: boolean;
  is_active_borrower: boolean;
};

export type ItemListPage = {
  items: ItemSummary[];
  pagination: Pagination;
};

/** What a category or tag screen lists the items of. */
export type ItemGroupKind = 'category' | 'tag';

export type ItemGroupPage = ItemListPage & {
  group: { id: string; name: string };
};

export type ItemDetailResponse = {
  item: ItemDetail;
  viewer: ItemViewerState;
};

export const ITEM_TYPE_FILTERS = ['both', 'loans', 'giveaways'] as const;

export type ItemTypeFilter = (typeof ITEM_TYPE_FILTERS)[number];

export const ITEM_SORTS = ['date', 'distance'] as const;

export type ItemSort = (typeof ITEM_SORTS)[number];

export type FetchItemsOptions = {
  page: number;
  q?: string;
  /** Category ids; empty or omitted sends nothing. */
  categories?: string[];
  /** Circle ids; empty or omitted sends nothing. */
  circles?: string[];
  /** The backend default `both` is never sent. */
  itemType?: ItemTypeFilter;
  /** The backend default `date` is never sent. */
  sort?: ItemSort;
  /** The backend rejects `per_page` above 50 with a 422; it does not clamp. */
  perPage?: number;
  signal?: AbortSignal;
};

export type FetchItemGroupOptions = {
  kind: ItemGroupKind;
  id: string;
  page: number;
  /** The backend default `both` is never sent. */
  itemType?: ItemTypeFilter;
  signal?: AbortSignal;
};

export const MY_ITEM_KINDS = [
  'lending',
  'active_giveaways',
  'past_giveaways',
] as const;

export type MyItemKind = (typeof MY_ITEM_KINDS)[number];

export type FetchMyItemsOptions = {
  kind: MyItemKind;
  page: number;
  q?: string;
  /** The backend rejects `per_page` above 50 with a 422; it does not clamp. */
  perPage?: number;
  signal?: AbortSignal;
};

export type FetchItemDetailOptions = {
  /** From a share link; opens the item to someone outside its circles. */
  shareToken?: string;
  signal?: AbortSignal;
};

const INVALID_ITEM = 'Invalid item payload.';
const INVALID_ITEMS = 'Invalid items payload.';
const INVALID_ITEM_DETAIL = 'Invalid item detail payload.';

export function normalizeSearchQuery(value: string | undefined): string | null {
  const trimmedValue = value?.trim();

  return trimmedValue ? trimmedValue : null;
}

function parseNamedReference(
  value: unknown,
  message: string,
): { id: string; name: string } {
  if (!isObject(value)) {
    throw new Error(message);
  }

  const { id, name } = value;

  if (!isString(id) || !isString(name)) {
    throw new Error(message);
  }

  return { id, name };
}

export function parseItemSummary(value: unknown): ItemSummary {
  if (!isObject(value)) {
    throw new Error(INVALID_ITEM);
  }

  const {
    available,
    category,
    claim_status: claimStatus,
    created_at: createdAt,
    description,
    giveaway_visibility: giveawayVisibility,
    id,
    image_url: imageUrl,
    is_giveaway: isGiveaway,
    name,
    owner,
    tags,
  } = value;

  if (
    !isString(id) ||
    !isString(name) ||
    !isString(createdAt) ||
    !isNullableString(description) ||
    typeof available !== 'boolean' ||
    typeof isGiveaway !== 'boolean' ||
    !isNullableString(giveawayVisibility) ||
    !isNullableString(claimStatus) ||
    !isNullableString(imageUrl)
  ) {
    throw new Error(INVALID_ITEM);
  }

  return {
    id,
    name,
    description: description ?? null,
    available,
    is_giveaway: isGiveaway,
    giveaway_visibility: matchEnum(giveawayVisibility, GIVEAWAY_VISIBILITIES),
    claim_status: matchEnum(claimStatus, ITEM_CLAIM_STATUSES),
    created_at: createdAt,
    image_url: normalizeImageUrl(imageUrl),
    owner:
      owner === null || owner === undefined
        ? null
        : parseUserSummary(owner, INVALID_ITEM),
    category: parseNamedReference(category, INVALID_ITEM),
    tags: parseArray(tags, INVALID_ITEM).map((tag) =>
      parseNamedReference(tag, INVALID_ITEM),
    ),
  };
}

function parseItemImage(value: unknown): ItemImage {
  if (!isObject(value)) {
    throw new Error(INVALID_ITEM_DETAIL);
  }

  const { created_at: createdAt, id, position, url } = value;

  if (
    !isString(id) ||
    !isString(createdAt) ||
    !isNumber(position) ||
    !isNullableString(url)
  ) {
    throw new Error(INVALID_ITEM_DETAIL);
  }

  return {
    id,
    url: normalizeImageUrl(url),
    position,
    created_at: createdAt,
  };
}

export function parseItemDetail(value: unknown): ItemDetail {
  if (!isObject(value)) {
    throw new Error(INVALID_ITEM_DETAIL);
  }

  const summary = parseItemSummary(value);
  const {
    claimed_by: claimedBy,
    current_loan: currentLoan,
    images,
    interested_count: interestedCount,
    viewer_interest_status: viewerInterestStatus,
  } = value;

  if (
    !isNullableString(viewerInterestStatus) ||
    !isNullableNumber(interestedCount)
  ) {
    throw new Error(INVALID_ITEM_DETAIL);
  }

  return {
    ...summary,
    images: parseArray(images, INVALID_ITEM_DETAIL)
      .map(parseItemImage)
      .sort((first, second) => first.position - second.position),
    claimed_by:
      claimedBy === null || claimedBy === undefined
        ? null
        : parseUserSummary(claimedBy, INVALID_ITEM_DETAIL),
    current_loan:
      currentLoan === null || currentLoan === undefined
        ? null
        : parseLoanSummary(currentLoan, INVALID_ITEM_DETAIL),
    viewer_interest_status: matchEnum(
      viewerInterestStatus,
      VIEWER_INTEREST_STATUSES,
    ),
    interested_count: interestedCount ?? null,
  };
}

function parseItemViewerState(value: unknown): ItemViewerState {
  if (!isObject(value)) {
    throw new Error(INVALID_ITEM_DETAIL);
  }

  const {
    is_active_borrower: isActiveBorrower,
    is_owner: isOwner,
    shares_circle_with_owner: sharesCircleWithOwner,
  } = value;

  if (
    typeof isOwner !== 'boolean' ||
    typeof sharesCircleWithOwner !== 'boolean' ||
    typeof isActiveBorrower !== 'boolean'
  ) {
    throw new Error(INVALID_ITEM_DETAIL);
  }

  return {
    is_owner: isOwner,
    shares_circle_with_owner: sharesCircleWithOwner,
    is_active_borrower: isActiveBorrower,
  };
}

export function parseItemListPage(value: unknown): ItemListPage {
  if (!isObject(value)) {
    throw new Error(INVALID_ITEMS);
  }

  return {
    items: parseArray(value.items, INVALID_ITEMS).map(parseItemSummary),
    pagination: parsePagination(value.pagination),
  };
}

export function parseItemDetailResponse(value: unknown): ItemDetailResponse {
  if (!isObject(value)) {
    throw new Error(INVALID_ITEM_DETAIL);
  }

  return {
    item: parseItemDetail(value.item),
    viewer: parseItemViewerState(value.viewer),
  };
}

export async function fetchItems(
  fetchImpl: ApiFetch,
  options: FetchItemsOptions,
): Promise<ItemListPage> {
  const params: QueryParam[] = [['page', String(options.page)]];
  const searchQuery = normalizeSearchQuery(options.q);

  if (searchQuery) {
    params.push(['q', searchQuery]);
  }

  if (options.perPage !== undefined) {
    params.push(['per_page', String(options.perPage)]);
  }

  for (const id of options.categories ?? []) {
    params.push(['categories', id]);
  }

  for (const id of options.circles ?? []) {
    params.push(['circles', id]);
  }

  if (options.itemType && options.itemType !== 'both') {
    params.push(['item_type', options.itemType]);
  }

  if (options.sort && options.sort !== 'date') {
    params.push(['sort', options.sort]);
  }

  const response = await fetchImpl(`/items${buildQueryString(params)}`, {
    signal: options.signal,
  });

  return parseItemListPage(await readJsonOrThrow<unknown>(response));
}

const ITEM_GROUP_PATHS: Record<ItemGroupKind, string> = {
  category: '/categories',
  tag: '/tags',
};

/** A page of the items in one category, or with one tag. */
export async function fetchItemGroup(
  fetchImpl: ApiFetch,
  { kind, id, page, itemType, signal }: FetchItemGroupOptions,
): Promise<ItemGroupPage> {
  const params: QueryParam[] = [['page', String(page)]];

  if (itemType && itemType !== 'both') {
    params.push(['item_type', itemType]);
  }

  const response = await fetchImpl(
    `${ITEM_GROUP_PATHS[kind]}/${encodeURIComponent(id)}/items${buildQueryString(params)}`,
    { signal },
  );
  const payload = await readJsonOrThrow<unknown>(response);

  if (!isObject(payload)) {
    throw new Error(INVALID_ITEMS);
  }

  return {
    ...parseItemListPage(payload),
    group: parseNamedReference(payload[kind], INVALID_ITEMS),
  };
}

export async function fetchMyItems(
  fetchImpl: ApiFetch,
  options: FetchMyItemsOptions,
): Promise<ItemListPage> {
  const params: QueryParam[] = [
    ['kind', options.kind],
    ['page', String(options.page)],
  ];
  const searchQuery = normalizeSearchQuery(options.q);

  if (searchQuery) {
    params.push(['q', searchQuery]);
  }

  if (options.perPage !== undefined) {
    params.push(['per_page', String(options.perPage)]);
  }

  const response = await fetchImpl(`/me/items${buildQueryString(params)}`, {
    signal: options.signal,
  });

  return parseItemListPage(await readJsonOrThrow<unknown>(response));
}

export async function fetchItemDetail(
  fetchImpl: ApiFetch,
  id: string,
  options?: FetchItemDetailOptions,
): Promise<ItemDetailResponse> {
  const params: QueryParam[] = options?.shareToken
    ? [['share_token', options.shareToken]]
    : [];
  const response = await fetchImpl(
    `/items/${encodeURIComponent(id)}${buildQueryString(params)}`,
    { signal: options?.signal },
  );

  return parseItemDetailResponse(await readJsonOrThrow<unknown>(response));
}

/** The item a share link points to; a 404 means the link has expired. */
export async function fetchSharedItem(
  fetchImpl: ApiFetch,
  shareToken: string,
  options?: { signal?: AbortSignal },
): Promise<ItemDetailResponse> {
  const response = await fetchImpl(
    `/items/shared${buildQueryString([['share_token', shareToken]])}`,
    { signal: options?.signal },
  );

  return parseItemDetailResponse(await readJsonOrThrow<unknown>(response));
}

/** Owner only. Makes a public link to a loan item, valid for 30 days. */
export async function createItemShareLink(
  fetchImpl: ApiFetch,
  id: string,
): Promise<string> {
  const response = await fetchImpl(
    `/items/${encodeURIComponent(id)}/share-link`,
    { method: 'POST', headers: { Accept: 'application/json' } },
  );
  const payload = await readJsonOrThrow<unknown>(response);

  if (
    !isObject(payload) ||
    !isObject(payload.share_link) ||
    !isString(payload.share_link.url)
  ) {
    throw new Error('Received an invalid share link response.');
  }

  return payload.share_link.url;
}

export type ItemWriteInput = {
  name: string;
  description: string | null;
  category_id: string;
  tags: string[];
  is_giveaway: boolean;
  /** `null` when the item is not a giveaway. */
  giveaway_visibility: GiveawayVisibility | null;
};

export type DeleteItemResult = {
  deleted: boolean;
  item_id: string;
};

function parseDeleteItemResult(value: unknown): DeleteItemResult {
  if (
    !isObject(value) ||
    typeof value.deleted !== 'boolean' ||
    !isString(value.item_id)
  ) {
    throw new Error(INVALID_ITEM);
  }

  return { deleted: value.deleted, item_id: value.item_id };
}

export async function createItem(
  fetchImpl: ApiFetch,
  input: ItemWriteInput,
  creationToken: string,
  photos: PhotoDraft[] = [],
): Promise<ItemDetailResponse> {
  const init =
    photos.length === 0
      ? buildJsonRequestInit(
          { ...input, creation_token: creationToken },
          { method: 'POST' },
        )
      : buildMultipartRequestInit(
          buildItemFormData(
            input,
            { photos, deletedImageIds: [] },
            { creationToken },
          ),
          { method: 'POST', timeoutMs: UPLOAD_REQUEST_TIMEOUT_MS },
        );
  const response = await fetchImpl('/items', init);

  return parseItemDetailResponse(await readJsonOrThrow<unknown>(response));
}

/** Sends JSON unless `changes` is given, then one multipart request. */
export async function updateItem(
  fetchImpl: ApiFetch,
  id: string,
  input: ItemWriteInput,
  changes?: PhotoChanges,
): Promise<ItemDetailResponse> {
  const init =
    changes === undefined
      ? buildJsonRequestInit(input, { method: 'PATCH' })
      : buildMultipartRequestInit(buildItemFormData(input, changes), {
          method: 'PATCH',
          timeoutMs: UPLOAD_REQUEST_TIMEOUT_MS,
        });
  const response = await fetchImpl(`/items/${encodeURIComponent(id)}`, init);

  return parseItemDetailResponse(await readJsonOrThrow<unknown>(response));
}

export async function deleteItem(
  fetchImpl: ApiFetch,
  id: string,
): Promise<DeleteItemResult> {
  const response = await fetchImpl(`/items/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });

  return parseDeleteItemResult(await readJsonOrThrow<unknown>(response));
}
