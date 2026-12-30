import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CircleSummary } from '../lib/circles';
import { useCircleRecommendationsQuery } from '../query/useCircleRecommendationsQuery';
import { colors, radii, shadows, spacing, typography } from '../theme';
import { getMemberCountLabel } from './CircleCard';
import { RegionalBadge } from './CircleRecommendationCard';

export type JoinCirclePromptProps = {
  onOpenCircle: (circle: CircleSummary) => void;
  onFindCircles: () => void;
};

const GENERIC_COPY =
  'Circles connect you with nearby people who share, request, and lend items.';

/**
 * The Feed's nudge for a member in no circles, after the web home page: one
 * suggested circle when there is one, and a way into Discover for the rest.
 * A failed suggestion falls back to the generic line.
 */
export function JoinCirclePrompt({
  onOpenCircle,
  onFindCircles,
}: JoinCirclePromptProps) {
  const recommendations = useCircleRecommendationsQuery(1);
  const featured = recommendations.data?.[0];
  const circle = featured?.circle;

  return (
    <View style={styles.card} testID="join-circle-prompt">
      <Text accessibilityRole="header" style={styles.title}>
        Join a circle to get started
      </Text>

      {circle ? (
        <>
          {circle.is_regional ? (
            <View style={styles.badgeRow}>
              <RegionalBadge />
            </View>
          ) : null}
          <Text style={styles.message}>
            {'Start with '}
            <Text
              accessibilityRole="link"
              onPress={() => onOpenCircle(circle)}
              style={styles.link}
              testID="join-circle-prompt-circle"
            >
              {circle.name}
            </Text>
            {circle.distance ? `, ${circle.distance} away` : ''}
            {`. It has ${getMemberCountLabel(circle.member_count)}.`}
          </Text>
          {featured.activity_text ? (
            <Text style={styles.activity}>{featured.activity_text}</Text>
          ) : null}
        </>
      ) : recommendations.isPending ? null : (
        <Text style={styles.message}>{GENERIC_COPY}</Text>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={onFindCircles}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        testID="join-circle-prompt-find"
      >
        <Text style={styles.buttonLabel}>Find circles to join</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  activity: {
    color: colors.secondary,
    textAlign: 'center',
    ...typography.itemMeta,
  },
  badgeRow: {
    alignItems: 'center',
  },
  button: {
    alignSelf: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    marginTop: spacing[4],
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  buttonLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
  card: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing[8],
    marginBottom: spacing[12],
    padding: spacing[16],
    ...shadows.card,
  },
  link: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  message: {
    color: colors.secondary,
    textAlign: 'center',
    ...typography.body,
  },
  pressed: {
    opacity: 0.7,
  },
  title: {
    color: colors.text,
    textAlign: 'center',
    ...typography.itemName,
    fontSize: 18,
  },
});
