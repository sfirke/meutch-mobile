import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import {
  isPushSupported,
  parsePushTarget,
  pushTargetHref,
  type PushTarget,
} from '../lib/push';
import { circleKeys, loanKeys, messageKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';

// Without this, a push that arrives while the app is open is not shown.
if (isPushSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

// Loan requests and decisions arrive as messages.
const STALE_KEYS: Record<PushTarget['type'], readonly (readonly string[])[]> = {
  message: [messageKeys.all, loanKeys.all],
  loan: [loanKeys.all],
  circle: [circleKeys.all],
};

function PushListeners() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { status } = useSession();
  const response = Notifications.useLastNotificationResponse();

  // A push that arrives while the app is open refreshes what's on screen.
  useEffect(() => {
    const subscription = Notifications.addNotificationReceivedListener(
      (notification) => {
        const target = parsePushTarget(notification.request.content.data);
        if (!target) return;

        for (const queryKey of STALE_KEYS[target.type]) {
          void queryClient.invalidateQueries({ queryKey });
        }
      },
    );

    return () => subscription.remove();
  }, [queryClient]);

  useEffect(() => {
    if (!response) return;

    // Cleared so that one tap opens one screen, even after signing in again.
    Notifications.clearLastNotificationResponse();
    const target = parsePushTarget(response.notification.request.content.data);

    if (target && status === 'signed-in') {
      for (const queryKey of STALE_KEYS[target.type]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      router.push(pushTargetHref(target));
    }
  }, [queryClient, response, router, status]);

  return null;
}

/** Opens tapped notifications and refreshes the app when one arrives. */
export function PushEvents() {
  return isPushSupported ? <PushListeners /> : null;
}
