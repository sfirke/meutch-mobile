import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { CircleSummary } from '../lib/circles';
import { describeError } from '../lib/errorCopy';
import { useCircleRecommendationsQuery } from '../query/useCircleRecommendationsQuery';
import { useHasCirclesQuery } from '../query/useHasCirclesQuery';
import { colors, radii, spacing, typography } from '../theme';
import {
  CircleRecommendationCard,
  type OpenCircleOptions,
} from './CircleRecommendationCard';
import { Icon } from './Icon';

export type DiscoverHeaderProps = {
  /** Leaves out the suggestions, so search results aren't pushed off screen. */
  isSearching: boolean;
  /** Only once the profile says so; unknown shows nothing. */
  showLocationHint: boolean;
  onSetLocation: () => void;
  onOpenCircleId: () => void;
  onOpenCircle: (circle: CircleSummary, options?: OpenCircleOptions) => void;
};

function RecommendationsSection({
  onOpenCircle,
}: Pick<DiscoverHeaderProps, 'onOpenCircle'>) {
  const hasCircles = useHasCirclesQuery({ enabled: true });
  // Onboarding only: a member already in a circle browses the list below.
  const isOnboarding = hasCircles.data === false;
  const recommendations = useCircleRecommendationsQuery(undefined, {
    enabled: isOnboarding,
  });

  if (!isOnboarding) {
    return null;
  }

  if (recommendations.isPending) {
    return (
      <View accessibilityLabel="Loading recommendations" style={styles.loading}>
        <ActivityIndicator color={colors.primaryDark} size="small" />
      </View>
    );
  }

  // Quiet: the list below still works without suggestions.
  if (recommendations.isError) {
    return (
      <Text style={styles.quietError} testID="recommendations-error">
        {describeError(recommendations.error).message}
      </Text>
    );
  }

  const [featured, ...rest] = recommendations.data;

  if (!featured) {
    return null;
  }

  return (
    <View style={styles.section} testID="circle-recommendations">
      <Text accessibilityRole="header" style={styles.sectionLabel}>
        Recommended for you
      </Text>
      <CircleRecommendationCard
        featured
        onOpenCircle={onOpenCircle}
        recommendation={featured}
      />
      {rest.map((recommendation) => (
        <CircleRecommendationCard
          key={recommendation.circle.id}
          onOpenCircle={onOpenCircle}
          recommendation={recommendation}
        />
      ))}
      <Text style={styles.sectionLabel}>All circles</Text>
    </View>
  );
}

/** Discover's extras above the circle list. */
export function DiscoverHeader({
  isSearching,
  showLocationHint,
  onSetLocation,
  onOpenCircleId,
  onOpenCircle,
}: DiscoverHeaderProps) {
  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        onPress={onOpenCircleId}
        style={({ pressed }) => [styles.idRow, pressed && styles.pressed]}
        testID="discover-circle-id"
      >
        <Icon color={colors.secondary} name="link" size={14} />
        <Text style={styles.idText}>Have a circle ID?</Text>
        <Icon color={colors.secondary} name="chevron" size={12} />
      </Pressable>

      {showLocationHint && !isSearching ? (
        <Pressable
          accessibilityRole="button"
          onPress={onSetLocation}
          style={({ pressed }) => [styles.hintRow, pressed && styles.pressed]}
          testID="discover-location-hint"
        >
          <Icon color={colors.primaryDark} name="location" size={16} />
          <View style={styles.hintBody}>
            <Text style={styles.hintTitle}>Set your location</Text>
            <Text style={styles.hintText}>
              See circles near you and how far away they are.
            </Text>
          </View>
          <Icon color={colors.secondary} name="chevron" size={12} />
        </Pressable>
      ) : null}

      {isSearching ? null : (
        <RecommendationsSection onOpenCircle={onOpenCircle} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing[12],
  },
  hintBody: {
    flex: 1,
    gap: spacing[4],
  },
  hintRow: {
    alignItems: 'center',
    backgroundColor: colors.secondaryBackground,
    borderRadius: radii.md,
    flexDirection: 'row',
    gap: spacing[12],
    padding: spacing[12],
  },
  hintText: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  hintTitle: {
    color: colors.text,
    ...typography.itemName,
  },
  idRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[8],
    paddingVertical: spacing[4],
  },
  idText: {
    color: colors.text,
    flex: 1,
    ...typography.itemMeta,
  },
  loading: {
    alignItems: 'center',
    paddingVertical: spacing[12],
  },
  pressed: {
    opacity: 0.7,
  },
  quietError: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  section: {
    gap: spacing[12],
  },
  sectionLabel: {
    color: colors.secondary,
    ...typography.label,
  },
});
