import { File } from 'expo-file-system';

import {
  buildJsonRequestInit,
  buildMultipartRequestInit,
  isApiError,
  readJsonOrThrow,
  UnreadableResponseError,
  UPLOAD_REQUEST_TIMEOUT_MS,
  type ApiFetch,
} from './api';
import {
  isNullableString,
  isNumber,
  isObject,
  isString,
  matchEnum,
  normalizeImageUrl,
  parseArray,
} from './parse';

export const DIGEST_FREQUENCIES = ['none', 'daily', 'weekly'] as const;

export type DigestFrequency = (typeof DIGEST_FREQUENCIES)[number];

// Mirrors `UserWebLink.PLATFORM_CHOICES` in the backend.
export const LINK_PLATFORMS = [
  'bluesky',
  'facebook',
  'instagram',
  'linkedin',
  'mastodon',
  'threads',
  'tiktok',
  'x',
  'blog',
  'website',
  'other',
] as const;

export type LinkPlatform = (typeof LINK_PLATFORMS)[number];

export const LINK_PLATFORM_LABELS: Record<LinkPlatform, string> = {
  bluesky: 'Bluesky',
  facebook: 'Facebook',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  mastodon: 'Mastodon',
  threads: 'Threads',
  tiktok: 'TikTok',
  x: 'X (Twitter)',
  blog: 'Blog',
  website: 'Website',
  other: 'Other',
};

export const MAX_WEB_LINKS = 5;

export const NAME_MAX_LENGTH = 50;

export const ABOUT_ME_MAX_LENGTH = 500;

export type WebLink = {
  id: string;
  platform_type: string;
  platform_name: string | null;
  display_name: string;
  url: string;
  display_order: number;
};

/** Write shape for one link in `PATCH /me/profile`. */
export type WebLinkInput = {
  platform: LinkPlatform;
  custom_name: string | null;
  url: string;
};

export type ProfilePhotoChange =
  { kind: 'new'; uri: string } | { kind: 'remove' };

/** Only the keys present are sent; `links` replaces the whole set. */
export type ProfileUpdate = {
  first_name?: string;
  last_name?: string;
  about_me?: string;
  links?: WebLinkInput[];
  photo?: ProfilePhotoChange;
};

export type LinkFieldErrors = Partial<
  Record<'platform' | 'custom_name' | 'url', string>
>;

export type UserProfile = {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  profile_image_url: string | null;
  email: string;
  email_confirmed: boolean;
  about_me: string | null;
  created_at: string;
  has_location: boolean;
  geocoding_failed: boolean;
  web_links: WebLink[];
};

export type ProfileUpdateResult = {
  user: UserProfile;
  imageUploadFailed: boolean;
};

export type UserSettings = {
  vacation_mode: boolean;
  digest_frequency: DigestFrequency;
  digest_radius_miles: number;
  digest_include_giveaways: boolean;
  digest_include_requests: boolean;
  digest_include_circle_joins: boolean;
  digest_include_loans: boolean;
  digest_giveaways_include_public: boolean;
  digest_requests_include_public: boolean;
  push_replaces_email: boolean;
};

export type FetchProfileOptions = {
  signal?: AbortSignal;
};

export type FetchSettingsOptions = {
  signal?: AbortSignal;
};

const INVALID_WEB_LINK = 'Invalid web link payload.';
const INVALID_PROFILE = 'Invalid profile payload.';
const INVALID_SETTINGS = 'Invalid settings payload.';

export function parseWebLink(value: unknown): WebLink {
  if (!isObject(value)) {
    throw new Error(INVALID_WEB_LINK);
  }

  const {
    display_name: displayName,
    display_order: displayOrder,
    id,
    platform_name: platformName,
    platform_type: platformType,
    url,
  } = value;

  if (
    !isString(id) ||
    !isString(platformType) ||
    !isNullableString(platformName) ||
    !isString(displayName) ||
    !isString(url) ||
    !isNumber(displayOrder)
  ) {
    throw new Error(INVALID_WEB_LINK);
  }

  return {
    id,
    platform_type: platformType,
    platform_name: platformName ?? null,
    display_name: displayName,
    url,
    display_order: displayOrder,
  };
}

export function parseUserProfile(value: unknown): UserProfile {
  if (!isObject(value)) {
    throw new Error(INVALID_PROFILE);
  }

  const {
    about_me: aboutMe,
    created_at: createdAt,
    email,
    email_confirmed: emailConfirmed,
    first_name: firstName,
    full_name: fullName,
    geocoding_failed: geocodingFailed,
    has_location: hasLocation,
    id,
    last_name: lastName,
    profile_image_url: profileImageUrl,
    web_links: webLinks,
  } = value;

  if (
    !isString(id) ||
    !isString(firstName) ||
    !isString(lastName) ||
    !isString(fullName) ||
    !isNullableString(profileImageUrl) ||
    !isString(email) ||
    typeof emailConfirmed !== 'boolean' ||
    !isNullableString(aboutMe) ||
    !isString(createdAt) ||
    typeof hasLocation !== 'boolean' ||
    typeof geocodingFailed !== 'boolean'
  ) {
    throw new Error(INVALID_PROFILE);
  }

  return {
    id,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    profile_image_url: normalizeImageUrl(profileImageUrl),
    email,
    email_confirmed: emailConfirmed,
    about_me: aboutMe ?? null,
    created_at: createdAt,
    has_location: hasLocation,
    geocoding_failed: geocodingFailed,
    web_links: parseArray(webLinks, INVALID_PROFILE).map(parseWebLink),
  };
}

export function parseUserSettings(value: unknown): UserSettings {
  if (!isObject(value)) {
    throw new Error(INVALID_SETTINGS);
  }

  const {
    digest_frequency: digestFrequency,
    digest_giveaways_include_public: digestGiveawaysIncludePublic,
    digest_include_circle_joins: digestIncludeCircleJoins,
    digest_include_giveaways: digestIncludeGiveaways,
    digest_include_loans: digestIncludeLoans,
    digest_include_requests: digestIncludeRequests,
    digest_radius_miles: digestRadiusMiles,
    digest_requests_include_public: digestRequestsIncludePublic,
    push_replaces_email: pushReplacesEmail,
    vacation_mode: vacationMode,
  } = value;

  // The settings form cannot render an unknown frequency, so reject it here
  // rather than falling back to a default like the nullable enums elsewhere.
  const matchedFrequency = matchEnum(
    isString(digestFrequency) ? digestFrequency : undefined,
    DIGEST_FREQUENCIES,
  );

  if (
    typeof vacationMode !== 'boolean' ||
    matchedFrequency === null ||
    !isNumber(digestRadiusMiles) ||
    typeof digestIncludeGiveaways !== 'boolean' ||
    typeof digestIncludeRequests !== 'boolean' ||
    typeof digestIncludeCircleJoins !== 'boolean' ||
    typeof digestIncludeLoans !== 'boolean' ||
    typeof digestGiveawaysIncludePublic !== 'boolean' ||
    typeof digestRequestsIncludePublic !== 'boolean' ||
    typeof pushReplacesEmail !== 'boolean'
  ) {
    throw new Error(INVALID_SETTINGS);
  }

  return {
    vacation_mode: vacationMode,
    digest_frequency: matchedFrequency,
    digest_radius_miles: digestRadiusMiles,
    digest_include_giveaways: digestIncludeGiveaways,
    digest_include_requests: digestIncludeRequests,
    digest_include_circle_joins: digestIncludeCircleJoins,
    digest_include_loans: digestIncludeLoans,
    digest_giveaways_include_public: digestGiveawaysIncludePublic,
    digest_requests_include_public: digestRequestsIncludePublic,
    push_replaces_email: pushReplacesEmail,
  };
}

export async function fetchProfile(
  fetchImpl: ApiFetch,
  options?: FetchProfileOptions,
): Promise<UserProfile> {
  const response = await fetchImpl('/me/profile', { signal: options?.signal });
  const payload = await readJsonOrThrow<{ user: unknown }>(response);

  return parseUserProfile(payload.user);
}

export function toWebLinkInput(link: WebLink): WebLinkInput {
  const platform = matchEnum(link.platform_type, LINK_PLATFORMS);

  if (platform === null) {
    return {
      platform: 'other',
      custom_name: link.platform_name ?? link.display_name,
      url: link.url,
    };
  }

  return {
    platform,
    custom_name: platform === 'other' ? link.platform_name : null,
    url: link.url,
  };
}

const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;

export function normalizeLinkUrl(url: string): string {
  const trimmed = url.trim();

  if (trimmed === '' || URL_SCHEME_PATTERN.test(trimmed)) {
    return trimmed;
  }

  return `https://${trimmed}`;
}

function buildProfileFormData(update: ProfileUpdate, uri: string): FormData {
  const formData = new FormData();

  if (update.first_name !== undefined) {
    formData.append('first_name', update.first_name);
  }
  if (update.last_name !== undefined) {
    formData.append('last_name', update.last_name);
  }
  if (update.about_me !== undefined) {
    formData.append('about_me', update.about_me);
  }
  if (update.links !== undefined) {
    // The backend parses a single JSON-string part for a list field.
    formData.append('links', JSON.stringify(update.links));
  }

  // Expo's fetch rejects React Native's `{ uri, name, type }` file parts. The
  // part is named after the file, a `.jpg` written by the photo picker.
  formData.append('profile_image', new File(uri) as unknown as Blob);

  return formData;
}

function buildProfileJsonBody(update: ProfileUpdate): Record<string, unknown> {
  const body: Record<string, unknown> = {};

  if (update.first_name !== undefined) {
    body.first_name = update.first_name;
  }
  if (update.last_name !== undefined) {
    body.last_name = update.last_name;
  }
  if (update.about_me !== undefined) {
    body.about_me = update.about_me;
  }
  if (update.links !== undefined) {
    body.links = update.links;
  }
  if (update.photo?.kind === 'remove') {
    body.delete_image = true;
  }

  return body;
}

export async function updateProfile(
  fetchImpl: ApiFetch,
  update: ProfileUpdate,
): Promise<ProfileUpdateResult> {
  const init =
    update.photo?.kind === 'new'
      ? buildMultipartRequestInit(
          buildProfileFormData(update, update.photo.uri),
          { method: 'PATCH', timeoutMs: UPLOAD_REQUEST_TIMEOUT_MS },
        )
      : buildJsonRequestInit(buildProfileJsonBody(update), {
          method: 'PATCH',
        });
  const response = await fetchImpl('/me/profile', init);
  const payload = await readJsonOrThrow<{
    user: unknown;
    image_upload_failed?: unknown;
  }>(response);

  try {
    return {
      user: parseUserProfile(payload.user),
      imageUploadFailed: payload.image_upload_failed === true,
    };
  } catch (error) {
    throw new UnreadableResponseError(error);
  }
}

const LINK_ERROR_FIELDS = ['platform', 'custom_name', 'url'] as const;

function firstMessage(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    const [first] = value;

    return typeof first === 'string' ? first : null;
  }

  return null;
}

/**
 * Splits `details.links` from a 422. Row errors arrive keyed by index
 * (`{ "0": { url: [msg] } }`); list errors such as "more than 5" arrive as a
 * message array.
 */
export function readLinkErrors(error: unknown): {
  rows: Record<number, LinkFieldErrors>;
  general: string | null;
} {
  const rows: Record<number, LinkFieldErrors> = {};

  if (!isApiError(error)) {
    return { rows, general: null };
  }

  const detail = error.details?.links;
  let general = firstMessage(detail);

  if (general !== null || !isObject(detail) || Array.isArray(detail)) {
    return { rows, general };
  }

  Object.entries(detail).forEach(([key, rowDetail]) => {
    const index = Number(key);

    if (!Number.isInteger(index) || index < 0 || !isObject(rowDetail)) {
      return;
    }

    const rowErrors: LinkFieldErrors = {};

    LINK_ERROR_FIELDS.forEach((field) => {
      const message = firstMessage(rowDetail[field]);

      if (message !== null) {
        rowErrors[field] = message;
      }
    });

    // e.g. a row that is not an object at all.
    general ??= firstMessage(rowDetail._schema);

    if (Object.keys(rowErrors).length > 0) {
      rows[index] = rowErrors;
    }
  });

  return { rows, general };
}

export async function fetchSettings(
  fetchImpl: ApiFetch,
  options?: FetchSettingsOptions,
): Promise<UserSettings> {
  const response = await fetchImpl('/me/settings', {
    signal: options?.signal,
  });
  const payload = await readJsonOrThrow<{ settings: unknown }>(response);

  return parseUserSettings(payload.settings);
}

export async function updateSettings(
  fetchImpl: ApiFetch,
  settings: UserSettings,
): Promise<UserSettings> {
  const response = await fetchImpl(
    '/me/settings',
    buildJsonRequestInit(settings, { method: 'PATCH' }),
  );
  const payload = await readJsonOrThrow<{ settings: unknown }>(response);

  return parseUserSettings(payload.settings);
}
