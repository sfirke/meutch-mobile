import { File } from 'expo-file-system';

import {
  buildJsonRequestInit,
  buildMultipartRequestInit,
  readJsonOrThrow,
  UnreadableResponseError,
  UPLOAD_REQUEST_TIMEOUT_MS,
  type ApiFetch,
} from './api';
import {
  parseCircleDetail,
  type CircleDetail,
  type CircleType,
} from './circles';
import {
  LOCATION_REQUEST_TIMEOUT_MS,
  type AddressInput,
  type Coordinates,
} from './location';
import { isObject, isString } from './parse';

export const CIRCLE_NAME_MAX_LENGTH = 100;
/** Detail's `notice` param after a create whose address could not be found. */
export const GEOCODING_FAILED_NOTICE = 'geocoding-failed';
export const CIRCLE_DESCRIPTION_MAX_LENGTH = 500;

export type CirclePhotoChange =
  { kind: 'new'; uri: string } | { kind: 'remove' };

/** `skip` leaves the location as it is (or unset, on create). */
export type CircleLocationInput =
  | { method: 'skip' }
  | ({ method: 'coordinates' } & Coordinates)
  | ({ method: 'address' } & AddressInput);

/** Create and update both send every field. */
export type CircleWriteInput = {
  name: string;
  description: string;
  circle_type: CircleType;
  location: CircleLocationInput;
  /** `null` means unchanged. */
  photo: CirclePhotoChange | null;
};

export type CircleMutationResponse = {
  circle: CircleDetail;
  geocoding_failed: boolean;
};

export type JoinRequestDecision = 'approve' | 'reject';

export type CircleMemberAction = 'remove' | 'make-admin' | 'remove-admin';

function circlePath(id: string): string {
  return `/circles/${encodeURIComponent(id)}`;
}

function buildFields(input: CircleWriteInput): Record<string, string | number> {
  const fields: Record<string, string | number> = {
    name: input.name.trim(),
    description: input.description.trim(),
    circle_type: input.circle_type,
    location_method: input.location.method,
  };
  const { location } = input;

  if (location.method === 'coordinates') {
    fields.latitude = location.latitude;
    fields.longitude = location.longitude;
  } else if (location.method === 'address') {
    fields.street = location.street.trim();
    fields.city = location.city.trim();
    fields.state = location.state.trim();
    fields.zip_code = location.zip_code.trim();
    fields.country = location.country.trim();
  }

  return fields;
}

function buildRequestInit(input: CircleWriteInput, method: 'POST' | 'PATCH') {
  // Address geocoding is synchronous on the backend.
  const timeoutMs =
    input.photo?.kind === 'new'
      ? UPLOAD_REQUEST_TIMEOUT_MS
      : input.location.method === 'address'
        ? LOCATION_REQUEST_TIMEOUT_MS
        : undefined;
  const fields = buildFields(input);

  if (input.photo?.kind === 'new') {
    const formData = new FormData();

    for (const [key, value] of Object.entries(fields)) {
      formData.append(key, String(value));
    }
    // Expo's fetch rejects React Native's `{ uri, name, type }` file parts.
    formData.append('image', new File(input.photo.uri) as unknown as Blob);

    return buildMultipartRequestInit(formData, { method, timeoutMs });
  }

  return buildJsonRequestInit(
    input.photo?.kind === 'remove' ? { ...fields, delete_image: true } : fields,
    { method, timeoutMs },
  );
}

async function readMutationResponse(
  response: Response,
): Promise<CircleMutationResponse> {
  const payload = await readJsonOrThrow<unknown>(response);

  // The write landed; a reply the app can't read must not invite a retry.
  try {
    if (!isObject(payload)) {
      throw new Error('Invalid circle mutation payload.');
    }

    return {
      circle: parseCircleDetail(payload.circle),
      geocoding_failed: payload.geocoding_failed === true,
    };
  } catch (error) {
    throw new UnreadableResponseError(error);
  }
}

export async function createCircle(
  fetchImpl: ApiFetch,
  input: CircleWriteInput,
): Promise<CircleMutationResponse> {
  const response = await fetchImpl('/circles', buildRequestInit(input, 'POST'));

  return readMutationResponse(response);
}

export async function updateCircle(
  fetchImpl: ApiFetch,
  id: string,
  input: CircleWriteInput,
): Promise<CircleMutationResponse> {
  const response = await fetchImpl(
    circlePath(id),
    buildRequestInit(input, 'PATCH'),
  );

  return readMutationResponse(response);
}

export async function leaveCircle(
  fetchImpl: ApiFetch,
  id: string,
): Promise<{ circle_deleted: boolean }> {
  const response = await fetchImpl(`${circlePath(id)}/leave`, {
    method: 'POST',
  });
  const payload = await readJsonOrThrow<unknown>(response);

  if (!isObject(payload) || typeof payload.circle_deleted !== 'boolean') {
    throw new UnreadableResponseError(
      new Error('Invalid leave circle payload.'),
    );
  }

  return { circle_deleted: payload.circle_deleted };
}

export async function decideJoinRequest(
  fetchImpl: ApiFetch,
  circleId: string,
  requestId: string,
  decision: JoinRequestDecision,
  message?: string,
): Promise<{ status: string }> {
  const response = await fetchImpl(
    `${circlePath(circleId)}/join-requests/${encodeURIComponent(requestId)}/${decision}`,
    message
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message }),
        }
      : { method: 'POST' },
  );
  const payload = await readJsonOrThrow<unknown>(response);

  if (
    !isObject(payload) ||
    !isObject(payload.join_request) ||
    !isString(payload.join_request.status)
  ) {
    throw new UnreadableResponseError(
      new Error('Invalid join request payload.'),
    );
  }

  return { status: payload.join_request.status };
}

export async function performMemberAction(
  fetchImpl: ApiFetch,
  circleId: string,
  userId: string,
  action: CircleMemberAction,
): Promise<void> {
  const user = encodeURIComponent(userId);
  const [path, method] =
    action === 'remove'
      ? [`${circlePath(circleId)}/members/${user}`, 'DELETE']
      : [
          `${circlePath(circleId)}/admins/${user}`,
          action === 'make-admin' ? 'POST' : 'DELETE',
        ];
  const response = await fetchImpl(path, { method });

  // The body only echoes the ids; the caller refetches the circle.
  await readJsonOrThrow<unknown>(response);
}
