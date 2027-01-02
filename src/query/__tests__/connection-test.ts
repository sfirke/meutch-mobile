import { onlineManager } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import * as Network from 'expo-network';
import { AppState, type AppStateStatus } from 'react-native';

import { ApiError, RequestTimeoutError } from '../../lib/api';
import { SessionRequiredError } from '../../lib/session';
import {
  OFFLINE_DELAY_MS,
  reportReadError,
  reportReadSuccess,
  resetReadStatus,
  startConnectionMonitor,
  useConnectionStatus,
} from '../connection';

const mockedListener = jest.mocked(Network.addNetworkStateListener);
const mockedRead = jest.mocked(Network.getNetworkStateAsync);
const { NONE, UNKNOWN, WIFI } = Network.NetworkStateType;
const networkFailure = new Error('fetch failed: connection lost');
const serverError = new ApiError({ code: 'E', message: 'Down.', status: 500 });

let stop = () => {};
let setAppState: (state: AppStateStatus) => void = () => {};

async function start() {
  stop = startConnectionMonitor();
  const { result } = renderHook(() => useConnectionStatus());
  await act(async () => {});

  return result;
}

function changeNetwork(type: Network.NetworkStateType) {
  act(() => mockedListener.mock.lastCall![0]({ type }));
}

function wait(ms: number) {
  act(() => jest.advanceTimersByTime(ms));
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockedRead.mockResolvedValue({ type: WIFI });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, next) => {
    setAppState = next;
    return { remove: jest.fn() };
  });
});

afterEach(() => {
  act(() => {
    onlineManager.setOnline(true);
    resetReadStatus();
  });
  stop();
  jest.useRealTimers();
});

test('shows offline only after the delay, and clears on reconnecting', async () => {
  const status = await start();

  changeNetwork(NONE);
  wait(OFFLINE_DELAY_MS - 1);
  expect(status.current).toBe('online');
  wait(1);
  expect(status.current).toBe('offline');

  changeNetwork(WIFI);
  expect(status.current).toBe('online');
});

test('ignores a drop shorter than the delay', async () => {
  const status = await start();

  changeNetwork(NONE);
  wait(OFFLINE_DELAY_MS - 1);
  changeNetwork(WIFI);
  wait(OFFLINE_DELAY_MS);

  expect(status.current).toBe('online');
});

test('notices a phone that is offline at launch', async () => {
  mockedRead.mockResolvedValue({ type: NONE });
  const status = await start();

  wait(OFFLINE_DELAY_MS);
  expect(status.current).toBe('offline');
});

test('treats an unknown network as online', async () => {
  const status = await start();

  changeNetwork(UNKNOWN);
  wait(OFFLINE_DELAY_MS);

  expect(status.current).toBe('online');
});

test('a slow first read does not undo a newer change', async () => {
  let finishRead = (_state: Network.NetworkState) => {};
  mockedRead.mockReturnValueOnce(
    new Promise((resolve) => {
      finishRead = resolve;
    }),
  );
  const status = await start();

  changeNetwork(NONE);
  await act(async () => finishRead({ type: WIFI }));
  wait(OFFLINE_DELAY_MS);

  expect(status.current).toBe('offline');
});

test('rechecks the network when the app returns to the foreground', async () => {
  const status = await start();

  mockedRead.mockResolvedValue({ type: NONE });
  await act(async () => setAppState('active'));
  wait(OFFLINE_DELAY_MS);

  expect(status.current).toBe('offline');
});

test('a read that succeeds while offline rechecks a wrong network state', async () => {
  mockedRead.mockResolvedValueOnce({ type: NONE });
  const status = await start();
  wait(OFFLINE_DELAY_MS);
  expect(status.current).toBe('offline');

  await act(async () => reportReadSuccess());

  expect(status.current).toBe('online');
});

test('keeps the last state when the network cannot be read', async () => {
  mockedRead.mockRejectedValueOnce(new Error('unavailable'));
  const status = await start();

  expect(status.current).toBe('online');
});

test.each([
  ['a timeout', new RequestTimeoutError()],
  ['a network failure', networkFailure],
])('shows unreachable after %s until a read succeeds', async (_name, error) => {
  const status = await start();

  act(() => reportReadError(error));
  expect(status.current).toBe('unreachable');
  act(() => reportReadError(new SessionRequiredError()));
  expect(status.current).toBe('unreachable');
  act(() => reportReadSuccess());
  expect(status.current).toBe('online');
});

test('an error reply counts as reaching the server', async () => {
  const status = await start();

  act(() => reportReadError(networkFailure));
  act(() => reportReadError(serverError));

  expect(status.current).toBe('online');
});

test('offline takes priority, and its failed reads leave nothing behind', async () => {
  const status = await start();

  act(() => reportReadError(networkFailure));
  changeNetwork(NONE);
  act(() => reportReadError(networkFailure));
  wait(OFFLINE_DELAY_MS);
  act(() => reportReadError(networkFailure));
  expect(status.current).toBe('offline');

  changeNetwork(WIFI);
  expect(status.current).toBe('online');
});
