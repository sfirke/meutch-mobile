import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { useState } from 'react';
import { AppState, Linking, Pressable, Text } from 'react-native';

import { PushSettings } from '../../components/PushSettings';
import { loadPushChoice, savePushChoice } from '../../lib/push';
import {
  defaultProfileFixture,
  getRequestBody,
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { PushProvider, usePush } from '../PushProvider';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const USER_ID = 'fake-user-1';
const PROMPT = 'Get notifications on this phone?';

const granted = { granted: true, canAskAgain: true };
const askable = { granted: false, canAskAgain: true };
const blocked = { granted: false, canAskAgain: false };

function setPermission(current: object, afterAsking: object = current) {
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(current as never);
  jest
    .mocked(Notifications.requestPermissionsAsync)
    .mockImplementation(async () => {
      setPermission(afterAsking);
      return afterAsking as never;
    });
}

function SuggestButton() {
  const { suggest } = usePush();
  return (
    <Pressable onPress={suggest}>
      <Text>Send message</Text>
    </Pressable>
  );
}

function Harness() {
  // Re-renders in place, so the provider sees the session change.
  const [, setSessionChanges] = useState(0);
  return (
    <>
      <PushProvider>
        <PushSettings />
        <SuggestButton />
      </PushProvider>
      <Pressable onPress={() => setSessionChanges((count) => count + 1)}>
        <Text>Apply session</Text>
      </Pressable>
    </>
  );
}

function renderPush(routes: Record<string, MockRoute> = {}) {
  const fetchImpl = mockApiFetch({
    'PUT /me/push-device': { registered: true },
    'DELETE /me/push-device': { registered: false },
    ...routes,
  });
  mockSession({ authenticatedApiFetch: fetchImpl });
  return { ...renderWithProviders(<Harness />), fetchImpl };
}

const toggle = () => screen.getByLabelText('Notifications on this phone');

beforeEach(() => {
  jest.clearAllMocks();
  savePushChoice('nobody', 'off');
  setPermission(askable, granted);
});

describe('push notifications', () => {
  test('never asks or registers on its own', async () => {
    const { fetchImpl } = renderPush();
    await act(async () => undefined);

    expect(toggle().props.value).toBe(false);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('offers once after a message and registers when accepted', async () => {
    const { fetchImpl } = renderPush();

    fireEvent.press(screen.getByText('Send message'));
    expect(await screen.findByText(PROMPT)).toBeTruthy();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText('Turn on'));
    await waitFor(() => expect(toggle().props.value).toBe(true));
    expect(screen.queryByText(PROMPT)).toBeNull();
    const [path, init] = fetchImpl.mock.calls[0];
    expect(path).toBe('/me/push-device');
    expect(getRequestBody(init)).toEqual({
      token: 'ExponentPushToken[test]',
      platform: 'ios',
    });

    fireEvent.press(screen.getByText('Send message'));
    await act(async () => undefined);
    expect(screen.queryByText(PROMPT)).toBeNull();
  });

  test('does not offer again after "Not now"', async () => {
    renderPush();
    fireEvent.press(screen.getByText('Send message'));
    fireEvent.press(await screen.findByText('Not now'));
    expect(await loadPushChoice(USER_ID)).toBe('off');

    fireEvent.press(screen.getByText('Send message'));
    await act(async () => undefined);
    expect(screen.queryByText(PROMPT)).toBeNull();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  test('explains how to unblock notifications', async () => {
    setPermission(blocked);
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);
    const { fetchImpl } = renderPush();

    fireEvent(toggle(), 'valueChange', true);
    fireEvent.press(await screen.findByText('Open phone settings'));

    expect(openSettings).toHaveBeenCalled();
    expect(toggle().props.value).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('registers again on launch, and turns off', async () => {
    savePushChoice(USER_ID, 'on');
    setPermission(granted);
    const { fetchImpl } = renderPush();
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expect(toggle().props.value).toBe(true);

    fireEvent(toggle(), 'valueChange', false);
    await waitFor(() => expect(toggle().props.value).toBe(false));
    expect(fetchImpl.mock.calls[1][1]?.method).toBe('DELETE');
    expect(await loadPushChoice(USER_ID)).toBe('off');
  });

  test('stops pushes when the phone blocks them, and resumes when allowed', async () => {
    const onAppState = jest.spyOn(AppState, 'addEventListener');
    savePushChoice(USER_ID, 'on');
    setPermission(blocked);
    let isFirstTry = true;
    const { fetchImpl } = renderPush({
      'DELETE /me/push-device': () => {
        if (!isFirstTry) return { registered: false };
        isFirstTry = false;
        return jsonResponse(
          { error: { code: 'SERVER_ERROR', message: 'Nope' } },
          500,
        );
      },
    });
    const returnToApp = async () => {
      for (const [, listener] of onAppState.mock.calls) listener('active');
      await act(async () => undefined);
    };
    const methods = () => fetchImpl.mock.calls.map(([, init]) => init?.method);
    await waitFor(() => expect(methods()).toEqual(['DELETE']));

    // The first try failed, so it tries again, and then only once.
    await returnToApp();
    await waitFor(() => expect(methods()).toEqual(['DELETE', 'DELETE']));
    await returnToApp();
    expect(methods()).toEqual(['DELETE', 'DELETE']);
    expect(toggle().props.value).toBe(false);

    setPermission(granted);
    await returnToApp();
    await waitFor(() => expect(methods()).toEqual(['DELETE', 'DELETE', 'PUT']));
    expect(toggle().props.value).toBe(true);
  });

  test('stays on and says so when turning off fails', async () => {
    savePushChoice(USER_ID, 'on');
    setPermission(granted);
    renderPush({
      'DELETE /me/push-device': jsonResponse(
        { error: { code: 'SERVER_ERROR', message: 'Nope' } },
        500,
      ),
    });
    await waitFor(() => expect(toggle().props.value).toBe(true));

    fireEvent(toggle(), 'valueChange', false);
    expect(
      await screen.findByText(/Couldn't change notifications/),
    ).toBeTruthy();
    expect(toggle().props.value).toBe(true);
  });

  test("signing out clears this phone, and the next member isn't signed up", async () => {
    savePushChoice(USER_ID, 'on');
    setPermission(granted);
    const { fetchImpl } = renderPush();
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));

    mockSession({ status: 'signed-out', user: null });
    fireEvent.press(screen.getByText('Apply session'));
    expect(toggle().props.value).toBe(false);
    expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalled();
    expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalled();

    const nextFetch = mockApiFetch({});
    mockSession({
      authenticatedApiFetch: nextFetch,
      user: { ...defaultProfileFixture, id: 'fake-user-2' },
    });
    fireEvent.press(screen.getByText('Apply session'));
    await act(async () => undefined);
    expect(toggle().props.value).toBe(false);
    expect(nextFetch).not.toHaveBeenCalled();
  });
});
