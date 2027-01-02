import {
  focusManager,
  onlineManager,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';

import { isApiError, RequestTimeoutError } from '../lib/api';
import { SessionExpiredError, SessionRequiredError } from '../lib/session';
import { useSession } from '../session/SessionProvider';
import {
  reportReadError,
  reportReadSuccess,
  resetReadStatus,
  startConnectionMonitor,
} from './connection';

const MAX_RETRIES = 2;

/** Retry policy shared by every query: no point burning the rate limit on
 * errors an immediate retry cannot fix. */
export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (
    error instanceof SessionExpiredError ||
    error instanceof SessionRequiredError
  ) {
    return false;
  }

  // Show the offline message now; reconnecting refetches.
  if (!onlineManager.isOnline()) {
    return false;
  }

  // The member has already waited the full timeout; let them choose to retry.
  if (error instanceof RequestTimeoutError) {
    return false;
  }

  if (isApiError(error) && error.status >= 400 && error.status < 500) {
    return false;
  }

  return failureCount < MAX_RETRIES;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: reportReadError,
      onSuccess: reportReadSuccess,
    }),
    defaultOptions: {
      // 'always' tries every request and lets it fail. The default would hold a
      // write made offline and send it once the member has moved on.
      mutations: { networkMode: 'always' },
      queries: {
        networkMode: 'always',
        // 'always' turns this off unless it is set.
        refetchOnReconnect: true,
        retry: shouldRetryQuery,
        // Feed-like data doesn't need to be second-fresh; a modest staleTime
        // avoids refetch storms that would burn the 60 reads/min budget.
        staleTime: 30 * 1000,
        // Long enough to survive quick screen swaps; sign-out clears the
        // cache outright anyway, so this isn't the privacy boundary.
        gcTime: 5 * 60 * 1000,
        // Left at the default `true`: on native, "focus" is the app returning
        // to the foreground (see QueryProvider), which refetches stale queries.
      },
    },
  });
}

export function QueryProvider({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => createQueryClient());
  const { status, user } = useSession();
  const previousUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => startConnectionMonitor(), []);

  // A read caught by a dropped connection can hang until it times out, and the
  // refetch on reconnecting would join it. Cancel it so that refetch is new.
  // TanStack Query refetches a few microtasks later, after this has run.
  useEffect(
    () =>
      onlineManager.subscribe((isOnline) => {
        if (isOnline) {
          void queryClient.cancelQueries({
            fetchStatus: 'fetching',
            type: 'active',
          });
        }
      }),
    [queryClient],
  );

  // TanStack Query only knows browser focus; on native, report the app
  // coming to the foreground instead. Web keeps its own visibility listener.
  useEffect(() => {
    if (Platform.OS === 'web') {
      return undefined;
    }

    const subscription = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const currentUserId = user?.id ?? null;
    const previousUserId = previousUserIdRef.current;
    const hadSignedInUser =
      previousUserId !== undefined && previousUserId !== null;

    // Clear whenever a previously signed-in user signs out, or a different
    // user takes over the session, so a second person on this phone never
    // sees the last member's cached feed.
    if (
      hadSignedInUser &&
      (status === 'signed-out' || currentUserId !== previousUserId)
    ) {
      queryClient.clear();
      resetReadStatus();
    }

    previousUserIdRef.current = currentUserId;
  }, [queryClient, status, user?.id]);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
