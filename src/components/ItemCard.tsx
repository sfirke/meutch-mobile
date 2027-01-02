import { Image } from 'expo-image';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';

import type { ItemCategory, ItemSummary } from '../lib/items';
import { colors, radii, shadows, spacing, typography } from '../theme';
import { Icon } from './Icon';
import { ImagePlaceholder } from './ImagePlaceholder';
import { getAvailabilityBadge, type AvailabilityBadgeTone } from './itemBadge';

export type ItemCardProps = {
  item: ItemSummary;
  onPress?: (item: ItemSummary) => void;
  /** Makes the category chip tappable. */
  onPressCategory?: (category: ItemCategory) => void;
  style?: StyleProp<ViewStyle>;
};

const badgeToneColors: Record<AvailabilityBadgeTone, string> = {
  success: colors.success,
  warning: colors.warning,
};

function buildAccessibilityLabel(
  item: ItemSummary,
  badgeLabel: string | undefined,
): string {
  const parts = [item.name];

  if (item.is_giveaway) {
    parts.push('Giveaway');
  }

  if (badgeLabel) {
    parts.push(badgeLabel);
  }

  return parts.join(', ');
}

const CATEGORY_ACTION = 'category';

const CATEGORY_HIT_SLOP = { bottom: 10, left: 10, right: 10, top: 10 };

export function ItemCard({
  item,
  onPress,
  onPressCategory,
  style,
}: ItemCardProps) {
  const badge = getAvailabilityBadge(item);
  const truncatedDescription = item.description?.trim() || null;

  return (
    <Pressable
      // Screen readers treat the card as one element, so the chip inside it is
      // offered as an action instead.
      accessibilityActions={
        onPressCategory
          ? [
              {
                name: CATEGORY_ACTION,
                label: `See items in ${item.category.name}`,
              },
            ]
          : undefined
      }
      accessibilityLabel={buildAccessibilityLabel(item, badge?.label)}
      accessibilityRole={onPress ? 'button' : undefined}
      onAccessibilityAction={
        onPressCategory
          ? ({ nativeEvent }) => {
              if (nativeEvent.actionName === CATEGORY_ACTION) {
                onPressCategory(item.category);
              }
            }
          : undefined
      }
      onPress={onPress ? () => onPress(item) : undefined}
      style={[styles.card, style]}
    >
      <View style={styles.imageBox}>
        {item.image_url ? (
          <Image
            accessibilityLabel={item.name}
            contentFit="cover"
            recyclingKey={item.id}
            source={{ uri: item.image_url }}
            style={styles.image}
            testID="item-card-image"
            transition={150}
          />
        ) : (
          <ImagePlaceholder />
        )}

        {item.is_giveaway ? (
          <View style={styles.ribbon}>
            <Icon color={colors.onPrimaryText} name="giveaway" size={11} />
            <Text style={styles.ribbonText}>GIVEAWAY</Text>
          </View>
        ) : null}

        {badge ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: badgeToneColors[badge.tone] },
            ]}
          >
            <Icon color={colors.onPrimaryText} name={badge.icon} size={11} />
            <Text style={styles.badgeText}>{badge.label}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text numberOfLines={2} style={styles.name}>
          {item.name}
        </Text>

        {truncatedDescription ? (
          <Text numberOfLines={3} style={styles.description}>
            {truncatedDescription}
          </Text>
        ) : null}

        <Pressable
          accessible={false}
          disabled={!onPressCategory}
          hitSlop={CATEGORY_HIT_SLOP}
          onPress={() => onPressCategory?.(item.category)}
          style={({ pressed }) => [
            styles.categoryChip,
            pressed && styles.pressed,
          ]}
          testID="item-card-category"
        >
          <Icon color={colors.secondary} name="category" size={11} />
          <Text style={styles.categoryText}>{item.category.name}</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing[4],
    paddingHorizontal: spacing[10],
    paddingVertical: spacing[4],
    position: 'absolute',
    right: spacing[8],
    top: spacing[8],
  },
  badgeText: {
    color: colors.onPrimaryText,
    ...typography.label,
    fontSize: 11,
  },
  body: {
    gap: spacing[4],
    padding: spacing[10],
  },
  card: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
    ...shadows.card,
  },
  categoryChip: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    flexDirection: 'row',
    gap: spacing[4],
    marginTop: spacing[4],
    paddingHorizontal: spacing[10],
    paddingVertical: spacing[4],
  },
  categoryText: {
    color: colors.secondary,
    ...typography.itemMeta,
    fontSize: 12,
  },
  description: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  image: {
    height: '100%',
    width: '100%',
  },
  imageBox: {
    aspectRatio: 4 / 3,
    position: 'relative',
    width: '100%',
  },
  name: {
    color: colors.text,
    ...typography.itemName,
  },
  pressed: {
    opacity: 0.75,
  },
  ribbon: {
    alignItems: 'center',
    backgroundColor: colors.success,
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing[4],
    left: spacing[8],
    paddingHorizontal: spacing[10],
    paddingVertical: spacing[4],
    position: 'absolute',
    top: spacing[8],
  },
  ribbonText: {
    color: colors.onPrimaryText,
    ...typography.label,
    fontSize: 11,
  },
});
