import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeError } from '../lib/errorCopy';
import type { ItemSummary } from '../lib/items';
import { buildLoanItemShare, openShareSheet } from '../lib/share';
import { useCreateItemShareLinkMutation } from '../query/useCreateItemShareLinkMutation';
import { colors, radii, spacing, typography } from '../theme';
import { Icon } from './Icon';

/** Lets an owner make a public link to an item they lend. */
export function ShareLinkSection({ item }: { item: ItemSummary }) {
  const createLink = useCreateItemShareLinkMutation(item.id);

  const share = () => {
    createLink.mutate(undefined, {
      onSuccess: (url) => {
        openShareSheet(buildLoanItemShare(item, url)).catch(() => undefined);
      },
    });
  };

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>
        Share with anyone
      </Text>
      <Text style={styles.note}>
        Anyone with the link can view this item for 30 days, even if they are
        not in your circles.
      </Text>
      {createLink.isError ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {describeError(createLink.error).message}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{
          busy: createLink.isPending,
          disabled: createLink.isPending,
        }}
        disabled={createLink.isPending}
        onPress={share}
        style={({ pressed }) => [
          styles.button,
          (createLink.isPending || pressed) && styles.pressed,
        ]}
      >
        <Icon color={colors.text} name="share" size={14} />
        <Text style={styles.label}>
          {createLink.isPending ? 'Making a link...' : 'Share a 30-day link'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing[8],
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: spacing[12],
  },
  error: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  label: {
    color: colors.text,
    ...typography.label,
  },
  note: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  pressed: {
    opacity: 0.75,
  },
  section: {
    gap: spacing[8],
    paddingBottom: spacing[8],
  },
  title: {
    color: colors.text,
    ...typography.label,
  },
});
