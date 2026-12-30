import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, typography } from '../theme';
import { Icon, type IconName } from './Icon';

type LinkChipProps = {
  label: string;
  accessibilityLabel: string;
  icon?: IconName;
  onPress: () => void;
};

/** A small tappable chip inside a full-height touch area. */
export function LinkChip({
  label,
  accessibilityLabel,
  icon,
  onPress,
}: LinkChipProps) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => [styles.touchArea, pressed && styles.pressed]}
    >
      <View style={styles.chip}>
        {icon ? (
          <Icon color={colors.primaryDark} name={icon} size={12} />
        ) : null}
        <Text style={styles.label}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    flexDirection: 'row',
    gap: spacing[4],
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[4],
  },
  label: {
    color: colors.primaryDark,
    flexShrink: 1,
    ...typography.itemMeta,
  },
  pressed: {
    opacity: 0.75,
  },
  touchArea: {
    justifyContent: 'center',
    maxWidth: '100%',
    minHeight: 44,
    minWidth: 44,
  },
});
