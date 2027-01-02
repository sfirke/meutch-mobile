import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import type { Href } from 'expo-router';
import { Platform } from 'react-native';

import { buildJsonRequestInit, readJsonOrThrow, type ApiFetch } from './api';
import { isObject, isUuid } from './parse';

const CHOICE_FILE_NAME = 'push-choice.txt';

// The backend sends to this channel; Android drops a push to one that doesn't exist.
const ANDROID_CHANNEL_ID = 'default';

export type PushChoice = 'on' | 'off';

export type PushPermission = 'granted' | 'askable' | 'blocked';

export type PushTarget =
  | { type: 'message'; id: string }
  | { type: 'loan'; id: string }
  | { type: 'circle'; id: string };

export const isPushSupported =
  Platform.OS === 'ios' || Platform.OS === 'android';

/** What this member chose on this phone, or `null` if they haven't yet. */
export async function loadPushChoice(
  userId: string,
): Promise<PushChoice | null> {
  const file = new File(Paths.document, CHOICE_FILE_NAME);
  const stored = file.exists ? await file.text() : null;

  // Kept per member, so the next person on a shared phone is asked too.
  if (stored === `${userId}:on`) return 'on';
  if (stored === `${userId}:off`) return 'off';
  return null;
}

export function savePushChoice(userId: string, choice: PushChoice): void {
  new File(Paths.document, CHOICE_FILE_NAME).write(`${userId}:${choice}`);
}

function toPermission(status: {
  granted: boolean;
  canAskAgain: boolean;
}): PushPermission {
  if (status.granted) return 'granted';
  return status.canAskAgain ? 'askable' : 'blocked';
}

export async function readPushPermission(): Promise<PushPermission> {
  return toPermission(await Notifications.getPermissionsAsync());
}

export async function requestPushPermission(): Promise<PushPermission> {
  // Android 13 and later only shows its prompt once a channel exists.
  await ensureAndroidChannel();
  return toPermission(await Notifications.requestPermissionsAsync());
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Messages, loans and circles',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Sends this login session's notifications to this phone. */
export async function registerPushDevice(fetchImpl: ApiFetch): Promise<void> {
  await ensureAndroidChannel();
  const { data: token } = await Notifications.getExpoPushTokenAsync({
    projectId: Constants.expoConfig?.extra?.eas?.projectId,
  });
  const response = await fetchImpl(
    '/me/push-device',
    buildJsonRequestInit({ token, platform: Platform.OS }, { method: 'PUT' }),
  );
  await readJsonOrThrow(response);
}

export async function unregisterPushDevice(fetchImpl: ApiFetch): Promise<void> {
  const response = await fetchImpl('/me/push-device', { method: 'DELETE' });
  await readJsonOrThrow(response);
}

/**
 * Clears this phone after signing out. The backend stops sending when the
 * session ends; this also covers signing out with no connection.
 */
export async function clearPushFromPhone(): Promise<void> {
  await Promise.allSettled([
    Notifications.dismissAllNotificationsAsync(),
    Notifications.unregisterForNotificationsAsync(),
  ]);
}

/** Reads what a notification is about, or `null` for one this version doesn't know. */
export function parsePushTarget(data: unknown): PushTarget | null {
  if (!isObject(data)) return null;

  const { type } = data;
  if (type !== 'message' && type !== 'loan' && type !== 'circle') return null;

  const id = data[`${type}_id`];
  return typeof id === 'string' && isUuid(id) ? { type, id } : null;
}

export function pushTargetHref({ type, id }: PushTarget): Href {
  switch (type) {
    case 'message':
      return `/message/${id}`;
    case 'loan':
      return `/loan/${id}`;
    case 'circle':
      return `/circle/${id}`;
  }
}
