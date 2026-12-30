import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Avatar } from '../components/Avatar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorState } from '../components/ErrorState';
import { HeaderCancelButton } from '../components/HeaderCancelButton';
import { Icon } from '../components/Icon';
import { QueryStateView } from '../components/QueryStateView';
import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import {
  describeError,
  forbiddenMessageOverride,
  type ErrorCopyOverrides,
} from '../lib/errorCopy';
import type { GiveawayInterest, RecipientSelection } from '../lib/giveaways';
import { itemKeys } from '../lib/queryKeys';
import { formatRelativeTime } from '../lib/relativeTime';
import { useGiveawayInterestsQuery } from '../query/useGiveawayInterestsQuery';
import { isItemId } from '../query/useItemDetailQuery';
import { useRecipientMutation } from '../query/useRecipientMutation';
import { useRefreshOnFocus } from '../query/useRefreshOnFocus';
import { colors, radii, spacing, typography } from '../theme';

type Mode = 'select' | 'change';

type AutoMethod = Exclude<RecipientSelection['method'], 'manual'>;

// Mode is captured on open, so a refetch that ends it can't hide the dialog.
type Confirming = { mode: Mode } & (
  { method: 'manual'; interest: GiveawayInterest } | { method: AutoMethod }
);

const TITLES: Record<Mode | 'view', string> = {
  select: 'Choose who gets it',
  change: 'Choose someone else',
  view: 'Interested people',
};

const AUTO_OPTIONS: Record<Mode, { method: AutoMethod; label: string }[]> = {
  select: [
    { method: 'first', label: 'First to ask' },
    { method: 'random', label: 'Pick at random' },
  ],
  change: [
    { method: 'next', label: 'Next in line' },
    { method: 'random', label: 'Pick at random' },
  ],
};

const AUTO_DIALOGS: Record<AutoMethod, { title: string; message: string }> = {
  first: {
    title: 'Give it to the first to ask?',
    message: 'Meutch picks whoever asked first and messages them.',
  },
  next: {
    title: 'Give it to the next in line?',
    message: 'Meutch picks the next person who asked and messages them.',
  },
  random: {
    title: 'Pick someone at random?',
    message: 'Meutch picks someone who asked and messages them.',
  },
};

const INVALID_ITEM_COPY = {
  title: "This giveaway isn't available.",
  message: 'It may have been removed, or the link is wrong.',
};

const UNAVAILABLE_COPY = {
  title: "This giveaway isn't available.",
  message: "It may have been removed, or it isn't yours.",
  canRetry: false,
};

const LOAD_ERROR_OVERRIDES: ErrorCopyOverrides = {
  FORBIDDEN: UNAVAILABLE_COPY,
  NOT_FOUND: UNAVAILABLE_COPY,
};

function describeMessages(interest: GiveawayInterest): string {
  const count = `${interest.message_count} ${interest.message_count === 1 ? 'message' : 'messages'}`;

  return interest.unread_count > 0
    ? `${count} · ${interest.unread_count} new`
    : count;
}

function describeDialog(confirming: Confirming) {
  if (confirming.method !== 'manual') {
    return { ...AUTO_DIALOGS[confirming.method], confirmLabel: 'Pick' };
  }

  const { user } = confirming.interest;

  return {
    title: `Give it to ${user.full_name}?`,
    message:
      confirming.mode === 'change'
        ? `${user.first_name} gets a message to arrange pickup, and your earlier pick is told the plan changed.`
        : `${user.first_name} gets a message to arrange pickup.`,
    confirmLabel: 'Give it',
  };
}

type InterestRowProps = {
  interest: GiveawayInterest;
  now: Date;
  selectable: boolean;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
  onViewChat: (messageId: string) => void;
};

function InterestRow({
  interest,
  now,
  selectable,
  checked,
  disabled,
  onSelect,
  onViewChat,
}: InterestRowProps) {
  const chosen = interest.status === 'selected';
  const asked = formatRelativeTime(interest.created_at, now);
  const messages = describeMessages(interest);
  const messageId = interest.conversation_message_id;

  const content = (
    <>
      <Avatar size={40} user={interest.user} />
      <View style={styles.rowBody}>
        <View style={styles.nameRow}>
          <Text style={styles.name}>{interest.user.full_name}</Text>
          {chosen ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Chosen now</Text>
            </View>
          ) : null}
        </View>
        {asked ? <Text style={styles.meta}>Asked {asked}</Text> : null}
        {interest.message ? (
          <Text style={styles.quote}>&ldquo;{interest.message}&rdquo;</Text>
        ) : null}
        <Text style={styles.meta}>{messages}</Text>
      </View>
      {selectable && checked ? (
        <View style={styles.check}>
          <Icon color={colors.primaryDark} name="check" size={16} />
        </View>
      ) : null}
    </>
  );

  const label = [
    interest.user.full_name,
    chosen ? 'chosen now' : null,
    asked ? `asked ${asked}` : null,
    interest.message,
    messages,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.row} testID={`interest-row-${interest.id}`}>
      {selectable ? (
        <Pressable
          accessibilityLabel={label}
          accessibilityRole="radio"
          accessibilityState={{ checked, disabled }}
          disabled={disabled}
          onPress={onSelect}
          style={({ pressed }) => [
            styles.rowContent,
            checked && styles.rowChecked,
            disabled && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {content}
        </Pressable>
      ) : (
        <View accessibilityLabel={label} accessible style={styles.rowContent}>
          {content}
        </View>
      )}
      {messageId ? (
        <Pressable
          accessibilityLabel={`View chat with ${interest.user.full_name}`}
          accessibilityRole="link"
          onPress={() => onViewChat(messageId)}
          style={({ pressed }) => [styles.chatLink, pressed && styles.pressed]}
        >
          <Text style={styles.chatLinkText}>View chat</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function GiveawayInterestsScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const itemId = rawId ?? '';
  const validId = isItemId(rawId);
  const router = useRouter();
  const paddingBottom = useScrollBottomPadding();
  const now = useMemo(() => new Date(), []);
  const queryKey = useMemo(() => itemKeys.giveawayInterests(itemId), [itemId]);
  const { data, error, isPending, isFetching, refetch } =
    useGiveawayInterestsQuery(itemId, { enabled: validId });
  const recipient = useRecipientMutation(itemId);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  // `isPending` lags a render; this stops a fast double tap posting twice.
  const submitting = useRef(false);

  useRefreshOnFocus(queryKey);

  const mode: Mode | null = data?.actions.select_recipient
    ? 'select'
    : data?.actions.change_recipient
      ? 'change'
      : null;

  const header = (
    <Stack.Screen
      options={{
        title: TITLES[mode ?? 'view'],
        // iOS draws no back button for the first screen of a nested stack.
        headerLeft:
          Platform.OS === 'ios'
            ? () => <HeaderCancelButton onPress={() => router.back()} />
            : undefined,
      }}
    />
  );

  if (!validId) {
    return (
      <View style={styles.screen}>
        {header}
        <ErrorState {...INVALID_ITEM_COPY} />
      </View>
    );
  }

  const interests = data?.interests ?? [];
  const pending = recipient.isPending;
  const canPick = (interest: GiveawayInterest) =>
    !(mode === 'change' && interest.status === 'selected');
  // A refetch can drop the picked person; only offer people still listed.
  const picked =
    interests.find(
      (interest) => interest.user.id === selectedUserId && canPick(interest),
    ) ?? null;

  const close = () => {
    if (pending) {
      return;
    }

    setConfirming(null);
    recipient.reset();
  };

  const confirm = () => {
    if (!confirming || pending || submitting.current) {
      return;
    }

    submitting.current = true;

    const selection: RecipientSelection =
      confirming.method === 'manual'
        ? { method: 'manual', userId: confirming.interest.user.id }
        : { method: confirming.method };

    recipient.mutate(
      { mode: confirming.mode, selection },
      {
        onSuccess: () => {
          setConfirming(null);

          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace(`/item/${itemId}`);
          }
        },
        onSettled: () => {
          submitting.current = false;
        },
      },
    );
  };

  const dialog = confirming ? describeDialog(confirming) : null;

  return (
    <View style={styles.screen}>
      {header}

      <QueryStateView
        empty={{ title: 'No one has asked yet' }}
        error={error}
        errorOverrides={LOAD_ERROR_OVERRIDES}
        isEmpty={interests.length === 0}
        isPending={isPending}
        isRetrying={isFetching}
        loadingLabel="Loading interested people"
        onRetry={() => {
          void refetch();
        }}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom }]}
          testID="giveaway-interests"
        >
          {mode ? null : (
            <Text style={styles.note} testID="giveaway-interests-note">
              There&apos;s no one to choose right now.
            </Text>
          )}

          <View
            accessibilityRole={mode ? 'radiogroup' : 'list'}
            style={styles.list}
          >
            {interests.map((interest) => (
              <InterestRow
                checked={picked?.id === interest.id}
                disabled={pending || !canPick(interest)}
                interest={interest}
                key={interest.id}
                now={now}
                onSelect={() => setSelectedUserId(interest.user.id)}
                onViewChat={(messageId) => router.push(`/message/${messageId}`)}
                selectable={mode !== null}
              />
            ))}
          </View>

          {mode ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: pending || !picked }}
                disabled={pending || !picked}
                onPress={() => {
                  if (picked) {
                    setConfirming({ mode, method: 'manual', interest: picked });
                  }
                }}
                style={({ pressed }) => [
                  styles.button,
                  styles.primaryButton,
                  (pending || !picked) && styles.disabled,
                  pressed && styles.pressed,
                ]}
                testID="giveaway-give-to-selected"
              >
                <Text style={[styles.buttonLabel, styles.primaryLabel]}>
                  Give it to this person
                </Text>
              </Pressable>

              <View style={styles.autoSection}>
                <Text accessibilityRole="header" style={styles.heading}>
                  Or let Meutch pick
                </Text>
                {AUTO_OPTIONS[mode].map(({ method, label }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: pending }}
                    disabled={pending}
                    key={method}
                    onPress={() => setConfirming({ mode, method })}
                    style={({ pressed }) => [
                      styles.button,
                      pending && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                    testID={`giveaway-auto-${method}`}
                  >
                    <Text style={styles.buttonLabel}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </ScrollView>
      </QueryStateView>

      {dialog ? (
        <ConfirmDialog
          confirmLabel={dialog.confirmLabel}
          error={
            recipient.isError
              ? describeError(
                  recipient.error,
                  forbiddenMessageOverride(recipient.error),
                ).message
              : null
          }
          message={dialog.message}
          onCancel={close}
          onConfirm={confirm}
          pending={pending}
          pendingLabel="Choosing..."
          title={dialog.title}
          visible
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  autoSection: {
    gap: spacing[10],
    paddingTop: spacing[12],
  },
  badge: {
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[8],
    paddingVertical: spacing[4],
  },
  badgeText: {
    color: colors.onPrimaryText,
    ...typography.label,
    fontSize: 11,
  },
  button: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    justifyContent: 'center',
    paddingVertical: spacing[12],
  },
  buttonLabel: {
    color: colors.text,
    ...typography.buttonLarge,
  },
  chatLink: {
    alignSelf: 'flex-start',
    marginLeft: 40 + spacing[12] + spacing[8],
    paddingBottom: spacing[4],
    paddingTop: spacing[4],
  },
  check: {
    paddingTop: spacing[4],
  },
  chatLinkText: {
    color: colors.primaryDark,
    ...typography.buttonSmall,
  },
  content: {
    gap: spacing[12],
    paddingHorizontal: spacing[16],
    paddingTop: spacing[16],
  },
  disabled: {
    opacity: 0.5,
  },
  heading: {
    color: colors.secondary,
    ...typography.label,
  },
  list: {
    gap: spacing[8],
  },
  meta: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  name: {
    color: colors.text,
    ...typography.itemName,
  },
  nameRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[8],
  },
  note: {
    color: colors.secondary,
    ...typography.meta,
  },
  pressed: {
    opacity: 0.75,
  },
  primaryButton: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  primaryLabel: {
    color: colors.onPrimaryText,
  },
  quote: {
    color: colors.secondary,
    fontStyle: 'italic',
    ...typography.meta,
  },
  row: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingBottom: spacing[8],
  },
  rowBody: {
    flex: 1,
    gap: spacing[4],
  },
  rowChecked: {
    backgroundColor: colors.secondaryBackground,
  },
  rowContent: {
    alignItems: 'flex-start',
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing[12],
    padding: spacing[8],
  },
  screen: {
    backgroundColor: colors.background,
    flex: 1,
  },
});
