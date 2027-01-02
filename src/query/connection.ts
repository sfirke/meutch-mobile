import { onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { isApiError } from '../lib/api';
import { isConnectionFailure } from '../lib/errorCopy';

export type ConnectionStatus = 'online' | 'offline' | 'unreachable';

/** A drop shorter than this, such as Wi-Fi handing over to mobile, is not shown. */
export const OFFLINE_DELAY_MS = 2_000;

let status: ConnectionStatus = 'online';
let offlineTimer: ReturnType<typeof setTimeout> | undefined;
let recheckNetwork: (() => Promise<void>) | undefined;
const listeners = new Set<() => void>();

function setStatus(nextStatus: ConnectionStatus) {
  if (nextStatus === status) {
    return;
  }

  status = nextStatus;
  listeners.forEach((listener) => listener());
}

function clearOfflineTimer() {
  clearTimeout(offlineTimer);
  offlineTimer = undefined;
}

function handleOnlineChange(isOnline: boolean) {
  clearOfflineTimer();

  if (isOnline) {
    setStatus('online');
  } else {
    offlineTimer = setTimeout(() => setStatus('offline'), OFFLINE_DELAY_MS);
  }
}

// Only NONE means offline. An unknown network may still work, and a connected
// one may not reach the internet, so this never decides whether to try a request.
function applyNetworkState({ type }: Network.NetworkState) {
  onlineManager.setOnline(type !== Network.NetworkStateType.NONE);
}

/** Tracks the phone's network. TanStack Query does its own listening on web. */
export function startConnectionMonitor(): () => void {
  const stopListening = onlineManager.subscribe(handleOnlineChange);

  if (Platform.OS === 'web') {
    return () => {
      stopListening();
      clearOfflineTimer();
    };
  }

  // Counts reads and events, so a slow read cannot undo a newer one.
  let latest = 0;

  async function readNetworkState() {
    latest += 1;
    const read = latest;

    try {
      const state = await Network.getNetworkStateAsync();

      if (read === latest) {
        applyNetworkState(state);
      }
    } catch {
      // Unknown, so keep the last known state.
    }
  }

  const networkSubscription = Network.addNetworkStateListener((state) => {
    latest += 1;
    applyNetworkState(state);
  });
  // Changes can be missed while the app is in the background.
  const appStateSubscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void readNetworkState();
    }
  });

  recheckNetwork = readNetworkState;
  void readNetworkState();

  return () => {
    latest += 1;
    recheckNetwork = undefined;
    networkSubscription.remove();
    appStateSubscription.remove();
    stopListening();
    clearOfflineTimer();
  };
}

export function reportReadSuccess() {
  if (onlineManager.isOnline()) {
    setStatus('online');
  } else {
    // The read got through, so the last network state may be out of date.
    void recheckNetwork?.();
  }
}

export function reportReadError(error: unknown) {
  if (!onlineManager.isOnline()) {
    return;
  }

  if (isConnectionFailure(error)) {
    setStatus('unreachable');
  } else if (isApiError(error)) {
    // An error reply still came from the server.
    setStatus('online');
  }
}

/** Forgets the last read's outcome, for when the member signs out. */
export function resetReadStatus() {
  if (status === 'unreachable') {
    setStatus('online');
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => status,
  );
}
