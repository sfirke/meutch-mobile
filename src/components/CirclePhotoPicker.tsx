import { Image } from 'expo-image';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { CirclePhotoChange } from '../lib/circleWrites';
import { colors, radii, spacing, typography } from '../theme';
import { ImagePlaceholder } from './ImagePlaceholder';
import { usePhotoChoice } from './usePhotoChoice';

export type CirclePhotoPickerProps = {
  savedUrl: string | null;
  /** `null` means unchanged. */
  change: CirclePhotoChange | null;
  onChange: (change: CirclePhotoChange | null) => void;
  disabled?: boolean;
};

/** Controlled circle photo field, shown as the banner circle detail uses. */
export function CirclePhotoPicker({
  savedUrl,
  change,
  onChange,
  disabled = false,
}: CirclePhotoPickerProps) {
  const choice = usePhotoChoice({
    hasSaved: savedUrl !== null,
    change,
    onChange,
    sheetTitle: 'Circle photo',
    testIDPrefix: 'circle-photo',
  });
  const inactive = disabled || choice.busy;
  const shownUrl =
    change?.kind === 'new'
      ? change.uri
      : change?.kind === 'remove'
        ? null
        : savedUrl;

  return (
    <View style={styles.root} testID="circle-photo-picker">
      <Text style={styles.label}>Photo</Text>
      <View style={styles.banner}>
        {shownUrl ? (
          <Image
            accessibilityLabel="Circle photo"
            contentFit="cover"
            source={{ uri: shownUrl }}
            style={styles.image}
            testID="circle-photo-image"
          />
        ) : (
          <ImagePlaceholder />
        )}
        {choice.busy ? (
          <View style={styles.busy}>
            <ActivityIndicator
              color={colors.primaryDark}
              testID="circle-photo-busy"
            />
          </View>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: inactive, busy: choice.busy }}
        disabled={inactive}
        hitSlop={6}
        onPress={choice.open}
        style={({ pressed }) => [
          styles.button,
          (inactive || pressed) && styles.dimmed,
        ]}
        testID="circle-photo-change"
      >
        <Text style={styles.buttonText}>
          {shownUrl ? 'Change photo' : 'Add photo'}
        </Text>
      </Pressable>

      {choice.elements}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing[8],
  },
  label: {
    color: colors.secondary,
    ...typography.label,
  },
  banner: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    height: 140,
    overflow: 'hidden',
    width: '100%',
  },
  image: {
    height: '100%',
    width: '100%',
  },
  busy: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    justifyContent: 'center',
    ...StyleSheet.absoluteFill,
  },
  button: {
    alignSelf: 'flex-start',
  },
  buttonText: {
    ...typography.buttonSmall,
    color: colors.primaryDark,
  },
  dimmed: {
    opacity: 0.5,
  },
});
