import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';

import { describeError, forbiddenMessageOverride } from '../lib/errorCopy';
import type { GiveawayAction } from '../lib/giveaways';
import type { ItemDetail } from '../lib/items';
import { useGiveawayActionMutation } from '../query/useGiveawayActionMutation';
import { colors, radii, spacing, typography } from '../theme';
import { ConfirmDialog } from './ConfirmDialog';

export type GiveawayOwnerActionKind =
  GiveawayAction | 'view-interests' | 'change-recipient';

export type GiveawayOwnerActionTone = 'primary' | 'secondary' | 'destructive';

export type GiveawayOwnerActionDescriptor = {
  kind: GiveawayOwnerActionKind;
  label: string;
  tone: GiveawayOwnerActionTone;
};

const MARK_GIVEN_AWAY: GiveawayOwnerActionDescriptor = {
  kind: 'mark-given-away',
  label: 'Mark as given away',
  tone: 'destructive',
};
const CONFIRM_HANDOFF: GiveawayOwnerActionDescriptor = {
  kind: 'confirm-handoff',
  label: 'Mark handoff complete',
  tone: 'primary',
};
const CHANGE_RECIPIENT: GiveawayOwnerActionDescriptor = {
  kind: 'change-recipient',
  label: 'Change recipient',
  tone: 'secondary',
};
const RELEASE_TO_ALL: GiveawayOwnerActionDescriptor = {
  kind: 'release-to-all',
  label: 'Release to everyone',
  tone: 'destructive',
};

/**
 * The buttons the owner gets, by claim status. Only a choice of what to show:
 * the server still decides, and its refusal is shown as returned.
 */
export function describeGiveawayActions(
  item: Pick<ItemDetail, 'claim_status' | 'interested_count'>,
): GiveawayOwnerActionDescriptor[] {
  if (item.claim_status === 'pending_pickup') {
    // The selected recipient is not in the count: with 0, no one else is left.
    return (item.interested_count ?? 0) > 0
      ? [CONFIRM_HANDOFF, CHANGE_RECIPIENT, RELEASE_TO_ALL]
      : [CONFIRM_HANDOFF, RELEASE_TO_ALL];
  }

  if (item.claim_status === 'claimed') {
    return [];
  }

  const count = item.interested_count ?? 0;

  return count > 0
    ? [
        {
          kind: 'view-interests',
          label: `View interested people (${count})`,
          tone: 'secondary',
        },
        MARK_GIVEN_AWAY,
      ]
    : [MARK_GIVEN_AWAY];
}

type DialogCopy = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  pendingLabel: string;
  destructive: boolean;
};

function describeDialog(action: GiveawayAction): DialogCopy {
  switch (action) {
    case 'mark-given-away':
      return {
        title: 'Mark as given away?',
        message:
          'Use this if you gave it away outside Meutch. It will not record who got it.',
        confirmLabel: 'Mark as given away',
        cancelLabel: 'Keep',
        pendingLabel: 'Marking...',
        destructive: true,
      };
    case 'confirm-handoff':
      return {
        title: 'Mark handoff complete?',
        message: 'The recipient has the item. This cannot be undone.',
        confirmLabel: 'Mark complete',
        pendingLabel: 'Marking...',
        destructive: false,
      };
    case 'release-to-all':
      return {
        title: 'Release to everyone?',
        message:
          'It becomes available again, and everyone who asked stays in the pool.',
        confirmLabel: 'Release',
        pendingLabel: 'Releasing...',
        destructive: true,
      };
  }
}

type Confirming = { type: 'action'; action: GiveawayAction };

type ActionButtonProps = {
  label: string;
  tone: GiveawayOwnerActionTone;
  testID: string;
  onPress: () => void;
};

function ActionButton({ label, tone, testID, onPress }: ActionButtonProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        toneStyles[tone].button,
        pressed && styles.pressed,
      ]}
      testID={testID}
    >
      <Text style={[styles.label, toneStyles[tone].label]}>{label}</Text>
    </Pressable>
  );
}

export function GiveawayOwnerActions({ item }: { item: ItemDetail }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const mutation = useGiveawayActionMutation(item.id);
  const inFlight = useRef(false);
  const actions = describeGiveawayActions(item);

  if (actions.length === 0) {
    return null;
  }

  const close = () => {
    setConfirming(null);
    mutation.reset();
    inFlight.current = false;
  };

  const confirm = () => {
    if (confirming && !inFlight.current) {
      inFlight.current = true;
      // The detail query refetches itself on success; just close.
      mutation.mutate(confirming.action, {
        onSuccess: () => setConfirming(null),
        onSettled: () => {
          inFlight.current = false;
        },
      });
    }
  };

  const press = (kind: GiveawayOwnerActionKind) => {
    if (kind === 'view-interests' || kind === 'change-recipient') {
      router.push(`/item/${item.id}/interests`);
    } else {
      setConfirming({ type: 'action', action: kind });
    }
  };

  const dialog = confirming ? describeDialog(confirming.action) : null;
  // The screen's status banner already names a pending recipient.
  const unclaimed = item.claim_status !== 'pending_pickup';
  const asked = (item.interested_count ?? 0) > 0;

  return (
    <View style={styles.card} testID="giveaway-owner-actions">
      {unclaimed && !asked ? (
        <Text style={styles.note} testID="giveaway-no-interest-note">
          No one has asked yet
        </Text>
      ) : null}
      {actions.map(({ kind, label, tone }) => (
        <ActionButton
          key={kind}
          label={label}
          onPress={() => press(kind)}
          testID={`giveaway-action-${kind}`}
          tone={tone}
        />
      ))}
      {dialog ? (
        <ConfirmDialog
          cancelLabel={dialog.cancelLabel}
          confirmLabel={dialog.confirmLabel}
          destructive={dialog.destructive}
          error={
            mutation.isError
              ? describeError(
                  mutation.error,
                  forbiddenMessageOverride(mutation.error),
                ).message
              : null
          }
          message={dialog.message}
          onCancel={close}
          onConfirm={confirm}
          pending={mutation.isPending}
          pendingLabel={dialog.pendingLabel}
          title={dialog.title}
          visible
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing[10],
  },
  button: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    justifyContent: 'center',
    paddingVertical: spacing[12],
  },
  destructiveButton: {
    borderColor: colors.danger,
  },
  destructiveLabel: {
    color: colors.danger,
  },
  label: {
    color: colors.text,
    ...typography.buttonLarge,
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
});

const toneStyles: Record<
  GiveawayOwnerActionTone,
  { button?: ViewStyle; label?: TextStyle }
> = {
  primary: { button: styles.primaryButton, label: styles.primaryLabel },
  secondary: {},
  destructive: {
    button: styles.destructiveButton,
    label: styles.destructiveLabel,
  },
};
