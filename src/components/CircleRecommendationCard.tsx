import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CircleRecommendation, CircleSummary } from '../lib/circles';
import { describeError } from '../lib/errorCopy';
import { useJoinCircleMutation } from '../query/useJoinCircleMutation';
import { colors, radii, spacing, typography } from '../theme';
import {
  circleCardStyles,
  getMemberCountLabel,
  TYPE_CHIP_META,
} from './CircleCard';
import { Icon } from './Icon';
import { ImagePlaceholder } from './ImagePlaceholder';

export type OpenCircleOptions = {
  /** Open the detail screen with its join-request message box showing. */
  requestToJoin?: boolean;
};

export type CircleRecommendationCardProps = {
  recommendation: CircleRecommendation;
  /** The first recommendation gets a larger card with a banner image. */
  featured?: boolean;
  onOpenCircle: (circle: CircleSummary, options?: OpenCircleOptions) => void;
};

/**
 * Only an open circle the member is not already waiting on joins from the
 * card. Anything that needs approval goes to the detail screen, where the
 * member can add a message for the admins.
 */
export function canJoinFromCard(circle: CircleSummary): boolean {
  return (
    circle.circle_type === 'open' &&
    !circle.is_member &&
    !circle.has_pending_join_request
  );
}

export function RegionalBadge() {
  return (
    <View style={styles.regionalChip} testID="regional-badge">
      <Icon color={colors.primaryDark} name="location" size={11} />
      <Text style={styles.regionalText}>Regional</Text>
    </View>
  );
}

export function CircleRecommendationCard({
  recommendation,
  featured = false,
  onOpenCircle,
}: CircleRecommendationCardProps) {
  const { activity_text: activityText, circle, join_label } = recommendation;
  const join = useJoinCircleMutation(circle.id);
  const typeChip = circle.circle_type
    ? TYPE_CHIP_META[circle.circle_type]
    : null;
  const description = circle.description?.trim() || null;
  const joinsHere = canJoinFromCard(circle);
  const pending = circle.has_pending_join_request;
  // The server's label reads "Request to join" even while a request waits.
  const actionLabel = pending ? 'Request pending' : join_label;
  const buttonLabel = join.isPending ? 'Joining...' : actionLabel;

  const handleJoin = () => {
    if (pending) {
      // The detail screen shows the waiting request; no message box.
      onOpenCircle(circle);
      return;
    }

    if (!joinsHere) {
      onOpenCircle(circle, { requestToJoin: true });
      return;
    }

    // The detail screen shows the new membership; staying here would leave a
    // card for a circle that has just dropped out of the recommendations.
    join.mutate(undefined, {
      onSuccess: () => {
        onOpenCircle(circle);
      },
    });
  };

  const image = circle.image_url ? (
    <Image
      accessibilityLabel={circle.name}
      contentFit="cover"
      recyclingKey={circle.id}
      source={{ uri: circle.image_url }}
      style={circleCardStyles.image}
      transition={150}
    />
  ) : (
    <ImagePlaceholder />
  );

  return (
    <View
      style={[circleCardStyles.card, styles.card]}
      testID={`recommendation-${circle.id}`}
    >
      <Pressable
        accessibilityLabel={circle.name}
        accessibilityRole="button"
        onPress={() => onOpenCircle(circle)}
        style={({ pressed }) => [
          featured ? styles.featuredSummary : styles.summary,
          pressed && styles.pressed,
        ]}
      >
        <View style={featured ? styles.banner : circleCardStyles.imageBox}>
          {image}
        </View>

        <View style={circleCardStyles.body}>
          <Text
            style={[circleCardStyles.name, featured && styles.featuredName]}
          >
            {circle.name}
          </Text>

          <View style={circleCardStyles.chipRow}>
            {typeChip ? (
              <View style={circleCardStyles.chip}>
                <Icon color={colors.secondary} name={typeChip.icon} size={11} />
                <Text style={circleCardStyles.chipText}>{typeChip.label}</Text>
              </View>
            ) : null}
            {circle.is_regional ? <RegionalBadge /> : null}
          </View>

          <Text style={circleCardStyles.meta}>
            {circle.distance
              ? `${getMemberCountLabel(circle.member_count)} · ${circle.distance}`
              : getMemberCountLabel(circle.member_count)}
          </Text>

          {activityText ? (
            <Text style={styles.activity}>{activityText}</Text>
          ) : null}

          {featured && description ? (
            <Text numberOfLines={2} style={circleCardStyles.description}>
              {description}
            </Text>
          ) : null}
        </View>
      </Pressable>

      <Pressable
        accessibilityHint={joinsHere ? undefined : 'Opens the circle'}
        accessibilityLabel={`${actionLabel}: ${circle.name}`}
        accessibilityRole="button"
        accessibilityState={{ busy: join.isPending, disabled: join.isPending }}
        disabled={join.isPending}
        onPress={handleJoin}
        style={({ pressed }) => [
          featured ? styles.primaryButton : styles.secondaryButton,
          (pressed || join.isPending) && styles.pressed,
        ]}
        testID={`recommendation-join-${circle.id}`}
      >
        <Text
          style={featured ? styles.primaryButtonLabel : styles.secondaryLabel}
        >
          {buttonLabel}
        </Text>
      </Pressable>

      {join.isError ? (
        <Text style={styles.error} testID={`recommendation-error-${circle.id}`}>
          {describeError(join.error).message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  activity: {
    color: colors.primaryDark,
    ...typography.itemMeta,
  },
  banner: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    height: 140,
    overflow: 'hidden',
    width: '100%',
  },
  card: {
    flexDirection: 'column',
  },
  error: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  featuredName: {
    fontSize: 18,
  },
  featuredSummary: {
    gap: spacing[12],
  },
  pressed: {
    opacity: 0.7,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  primaryButtonLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
  regionalChip: {
    alignItems: 'center',
    backgroundColor: colors.secondaryBackground,
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing[4],
    paddingHorizontal: spacing[10],
    paddingVertical: spacing[4],
  },
  regionalText: {
    color: colors.primaryDark,
    ...typography.label,
    fontSize: 11,
  },
  secondaryButton: {
    alignItems: 'center',
    borderColor: colors.primaryDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[8],
  },
  secondaryLabel: {
    color: colors.primaryDark,
    ...typography.buttonSmall,
  },
  summary: {
    flexDirection: 'row',
    gap: spacing[12],
  },
});
