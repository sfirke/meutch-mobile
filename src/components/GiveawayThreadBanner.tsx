import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeError, forbiddenMessageOverride } from '../lib/errorCopy';
import type { ItemDetailResponse } from '../lib/items';
import type { UserSummary } from '../lib/parse';
import { useItemDetailQuery } from '../query/useItemDetailQuery';
import { useRecipientMutation } from '../query/useRecipientMutation';
import { colors, radii, spacing, typography } from '../theme';
import { ConfirmDialog } from './ConfirmDialog';
import { Icon } from './Icon';

export type GiveawayThreadBannerProps = {
  itemId: string;
  /** The other participant; null hides the "give it" button. */
  otherUser: Pick<UserSummary, 'id' | 'first_name'> | null;
};

function describeStatus({ item, viewer }: ItemDetailResponse): string {
  if (item.claim_status === 'claimed') {
    return 'Given away';
  }

  if (item.claim_status === 'pending_pickup') {
    const name = item.claimed_by?.first_name ?? item.claimed_by?.full_name;

    return name ? `Pending pickup by ${name}` : 'Pending pickup';
  }

  const count = item.interested_count ?? 0;

  return viewer.is_owner && count > 0
    ? `Available, ${count} interested`
    : 'Available';
}

// Giveaway status for a thread about an item. Auxiliary: renders nothing
// while loading or on any error (a claimed giveaway 404s for outsiders).
export function GiveawayThreadBanner({
  itemId,
  otherUser,
}: GiveawayThreadBannerProps) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const { data } = useItemDetailQuery(itemId);
  const mutation = useRecipientMutation(itemId);
  const inFlight = useRef(false);

  if (!data || !data.item.is_giveaway) {
    return null;
  }

  const status = describeStatus(data);
  const canGive =
    data.viewer.is_owner &&
    otherUser !== null &&
    (data.item.claim_status === 'unclaimed' || data.item.claim_status === null);

  const close = () => {
    setConfirming(false);
    mutation.reset();
  };

  const confirm = () => {
    if (otherUser && !inFlight.current) {
      inFlight.current = true;
      mutation.mutate(
        {
          mode: 'select',
          selection: { method: 'manual', userId: otherUser.id },
        },
        {
          onSuccess: close,
          onSettled: () => {
            inFlight.current = false;
          },
        },
      );
    }
  };

  return (
    <View style={styles.wrapper} testID="giveaway-thread-banner">
      <Pressable
        accessibilityLabel={`View giveaway, ${status}`}
        accessibilityRole="button"
        onPress={() => router.push(`/item/${itemId}`)}
        style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
        testID="giveaway-thread-banner-link"
      >
        <Icon color={colors.primaryDark} name="giveaway" size={18} />
        <Text style={styles.label} testID="giveaway-thread-banner-status">
          {status}
        </Text>
        <Icon color={colors.secondary} name="chevron" size={12} />
      </Pressable>
      {canGive ? (
        <Pressable
          accessibilityLabel="Give it to this person"
          accessibilityRole="button"
          onPress={() => setConfirming(true)}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          testID="giveaway-thread-give"
        >
          <Text style={styles.buttonLabel}>Give it to this person</Text>
        </Pressable>
      ) : null}
      {confirming && otherUser ? (
        <ConfirmDialog
          confirmLabel="Give it"
          error={
            mutation.isError
              ? describeError(
                  mutation.error,
                  forbiddenMessageOverride(mutation.error),
                ).message
              : null
          }
          message="They will get a message to arrange pickup."
          onCancel={close}
          onConfirm={confirm}
          pending={mutation.isPending}
          pendingLabel="Giving..."
          title={`Give it to ${otherUser.first_name}?`}
          visible
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[10],
  },
  button: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    justifyContent: 'center',
    paddingVertical: spacing[10],
  },
  buttonLabel: {
    color: colors.text,
    ...typography.buttonSmall,
  },
  label: {
    color: colors.text,
    flex: 1,
    ...typography.label,
  },
  pressed: {
    opacity: 0.75,
  },
  wrapper: {
    backgroundColor: colors.surface,
    borderColor: colors.primaryDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    gap: spacing[14],
    padding: spacing[12],
  },
});
