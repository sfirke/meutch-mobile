import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';

import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  clearPushFromPhone,
  isPushSupported,
  loadPushChoice,
  readPushPermission,
  registerPushDevice,
  requestPushPermission,
  savePushChoice,
  unregisterPushDevice,
} from '../lib/push';
import { useSession } from '../session/SessionProvider';

export type PushProblem = 'blocked' | 'failed';

type PushContextValue = {
  isOn: boolean;
  isPending: boolean;
  problem: PushProblem | null;
  turnOn: () => Promise<void>;
  turnOff: () => Promise<void>;
  /** Offers notifications once, after the member does something that gets a reply. */
  suggest: () => void;
};

const PushContext = createContext<PushContextValue>({
  isOn: false,
  isPending: false,
  problem: null,
  turnOn: async () => undefined,
  turnOff: async () => undefined,
  suggest: () => undefined,
});

export function usePush() {
  return useContext(PushContext);
}

type PushState = {
  isOn: boolean;
  isPending: boolean;
  isSuggesting: boolean;
  problem: PushProblem | null;
};

const INITIAL_STATE: PushState = {
  isOn: false,
  isPending: false,
  isSuggesting: false,
  problem: null,
};

export function PushProvider({ children }: PropsWithChildren) {
  const { authenticatedApiFetch, status, user } = useSession();
  const userId = status === 'signed-in' ? (user?.id ?? null) : null;
  // Kept with the member it belongs to, so it never carries over to the next one.
  const [stored, setStored] = useState({ userId, state: INITIAL_STATE });
  const { isOn, isPending, isSuggesting, problem } =
    stored.userId === userId ? stored.state : INITIAL_STATE;
  // What the backend was last told about this phone, and for which member.
  const synced = useRef<{ userId: string; isRegistered: boolean } | null>(null);

  const currentUserId = useRef(userId);
  useEffect(() => {
    currentUserId.current = userId;
  }, [userId]);

  const update = (changes: Partial<PushState>) => {
    // The member may have signed out while a request was running.
    if (currentUserId.current !== userId) return;
    setStored((previous) => ({
      userId,
      state: {
        ...(previous.userId === userId ? previous.state : INITIAL_STATE),
        ...changes,
      },
    }));
  };

  // The phone's settings can change while the app is in the background, so this
  // runs on every return to the app. It only calls the backend after a change.
  const sync = useEffectEvent(async (memberId: string) => {
    const isChosen = (await loadPushChoice(memberId)) === 'on';
    const isEnabled = isChosen && (await readPushPermission()) === 'granted';
    update({ isOn: isEnabled });

    if (
      !isChosen ||
      (synced.current?.userId === memberId &&
        synced.current.isRegistered === isEnabled)
    ) {
      return;
    }

    // A phone that blocks notifications must not stay registered: the backend
    // would count the push as sent and could skip the email.
    await (isEnabled ? registerPushDevice : unregisterPushDevice)(
      authenticatedApiFetch,
    );
    synced.current = { userId: memberId, isRegistered: isEnabled };
  });

  useEffect(() => {
    if (!userId || !isPushSupported) return undefined;

    // A failure is most likely no connection. The next return to the app retries.
    const run = () => {
      sync(userId).catch(() => undefined);
    };
    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });

    return () => subscription.remove();
  }, [userId]);

  const hadSession = useRef(false);
  useEffect(() => {
    if (status === 'signed-in') {
      hadSession.current = true;
    } else if (status === 'signed-out' && hadSession.current) {
      hadSession.current = false;
      synced.current = null;
      if (isPushSupported) void clearPushFromPhone();
    }
  }, [status]);

  const turnOn = async () => {
    if (!userId) return;
    update({ isPending: true, problem: null });

    try {
      let permission = await readPushPermission();
      if (permission === 'askable') permission = await requestPushPermission();

      if (permission !== 'granted') {
        savePushChoice(userId, 'off');
        update({ isOn: false, isSuggesting: false, problem: 'blocked' });
        return;
      }

      await registerPushDevice(authenticatedApiFetch);
      synced.current = { userId, isRegistered: true };
      savePushChoice(userId, 'on');
      update({ isOn: true, isSuggesting: false });
    } catch {
      update({ problem: 'failed' });
    } finally {
      update({ isPending: false });
    }
  };

  const turnOff = async () => {
    if (!userId) return;
    update({ isPending: true, problem: null });

    try {
      await unregisterPushDevice(authenticatedApiFetch);
      synced.current = { userId, isRegistered: false };
      savePushChoice(userId, 'off');
      update({ isOn: false });
    } catch {
      update({ problem: 'failed' });
    } finally {
      update({ isPending: false });
    }
  };

  const suggest = () => {
    if (!userId || !isPushSupported) return;

    const check = async () => {
      const choice = await loadPushChoice(userId);
      const permission = await readPushPermission();
      // "On" without permission is a choice restored onto a new phone.
      const isUndecided =
        choice === null || (choice === 'on' && permission === 'askable');
      if (isUndecided && permission !== 'blocked') {
        update({ isSuggesting: true });
      }
    };
    // Only an offer, so a failed check is not worth reporting.
    check().catch(() => undefined);
  };

  const declineSuggestion = () => {
    if (userId) savePushChoice(userId, 'off');
    update({ isSuggesting: false, problem: null });
  };

  return (
    <PushContext.Provider
      value={{ isOn, isPending, problem, turnOn, turnOff, suggest }}
    >
      {children}
      <ConfirmDialog
        cancelLabel="Not now"
        confirmLabel="Turn on"
        error={
          problem === 'failed'
            ? "Couldn't turn on notifications. Check your connection and try again."
            : null
        }
        message="Know when someone writes back, asks to borrow something or joins your circle, and when a loan is due. You can change this in Settings."
        onCancel={declineSuggestion}
        onConfirm={() => void turnOn()}
        pending={isPending}
        pendingLabel="Turning on..."
        title="Get notifications on this phone?"
        visible={isSuggesting}
      />
    </PushContext.Provider>
  );
}
