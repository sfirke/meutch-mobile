import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { ProfilePhotoChange } from '../lib/profile';
import { colors, spacing, typography } from '../theme';
import { Avatar, type AvatarUser } from './Avatar';
import { usePhotoChoice } from './usePhotoChoice';

export type ProfilePhotoPickerProps = {
  user: AvatarUser;
  /** `null` means unchanged. */
  change: ProfilePhotoChange | null;
  onChange: (change: ProfilePhotoChange | null) => void;
  disabled?: boolean;
};

const AVATAR_SIZE = 96;

function displayedUser(
  user: AvatarUser,
  change: ProfilePhotoChange | null,
): AvatarUser {
  if (change?.kind === 'new') return { ...user, profile_image_url: change.uri };
  if (change?.kind === 'remove') return { ...user, profile_image_url: null };
  return user;
}

/** Controlled profile photo field: pick a new photo or remove the saved one. */
export function ProfilePhotoPicker({
  user,
  change,
  onChange,
  disabled = false,
}: ProfilePhotoPickerProps) {
  const choice = usePhotoChoice({
    hasSaved: Boolean(user.profile_image_url),
    change,
    onChange,
    sheetTitle: 'Profile photo',
    testIDPrefix: 'profile-photo',
  });
  const inactive = disabled || choice.busy;

  return (
    <View style={styles.root} testID="profile-photo-picker">
      <View style={styles.avatar}>
        <Avatar
          size={AVATAR_SIZE}
          testID="profile-photo-avatar"
          user={displayedUser(user, change)}
        />
        {choice.busy ? (
          <View style={styles.busy}>
            <ActivityIndicator
              color={colors.primaryDark}
              testID="profile-photo-busy"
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
        style={({ pressed }) => (inactive || pressed) && styles.dimmed}
        testID="profile-photo-change"
      >
        <Text style={styles.changeText}>Change photo</Text>
      </Pressable>

      {choice.elements}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    gap: spacing[8],
  },
  avatar: {
    height: AVATAR_SIZE,
    width: AVATAR_SIZE,
  },
  busy: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    borderRadius: AVATAR_SIZE / 2,
    justifyContent: 'center',
    ...StyleSheet.absoluteFill,
  },
  changeText: {
    ...typography.buttonSmall,
    color: colors.primaryDark,
  },
  dimmed: {
    opacity: 0.5,
  },
});
