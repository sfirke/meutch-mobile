import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, type PropsWithChildren } from 'react';

import { setPendingLink } from '../session/pendingLink';
import { useSession } from '../session/SessionProvider';

// A link can open over a sign-in screen that is already there. `Redirect` would
// add a second one, and both would then act on the sign-in.
function ReturnToSignIn() {
  const router = useRouter();

  useFocusEffect(
    useCallback(() => {
      router.dismissTo('/sign-in');
    }, [router]),
  );

  return null;
}

/**
 * Wraps a layout so every route beneath it needs a session. `signing-out` is
 * deliberately allowed through: the screen stays mounted so its sign-out
 * control can show a busy state, and the redirect fires when the status
 * settles on `signed-out`.
 */
export function RequireSession({ children }: PropsWithChildren) {
  const { status } = useSession();

  // A link opened during this session is not for whoever signs in next.
  useEffect(() => {
    if (status !== 'signed-in') {
      return undefined;
    }

    return () => setPendingLink(null);
  }, [status]);

  if (status === 'restoring') {
    return null;
  }

  if (status === 'signed-out' || status === 'signing-in') {
    return <ReturnToSignIn />;
  }

  return children;
}
