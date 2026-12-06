import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { isUuid } from '../lib/parse';
import { colors, radii, spacing, typography } from '../theme';
import { FormTextField } from './FormTextField';

export const INVALID_CIRCLE_ID_COPY =
  "That doesn't look like a circle ID. It's 36 characters: letters, numbers and dashes.";

/** A circle ID as typed or pasted, or `null` when it cannot be one. */
export function normalizeCircleId(value: string): string | null {
  const trimmed = value.trim();

  return isUuid(trimmed) ? trimmed.toLowerCase() : null;
}

export type CircleIdSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Called with a well-formed, lowercased ID. */
  onSubmit: (id: string) => void;
};

/**
 * Bottom sheet for opening a circle by its ID, e.g. a secret circle an admin
 * shared. Only the format is checked here; whether the circle exists is the
 * detail screen's question.
 */
export function CircleIdSheet({
  visible,
  onClose,
  onSubmit,
}: CircleIdSheetProps) {
  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      {/* Mounted only while open, so each opening starts with an empty field. */}
      {visible ? <CircleIdForm onClose={onClose} onSubmit={onSubmit} /> : null}
    </Modal>
  );
}

function CircleIdForm({
  onClose,
  onSubmit,
}: Pick<CircleIdSheetProps, 'onClose' | 'onSubmit'>) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);

  const handleChange = (next: string) => {
    setValue(next);
    setError(undefined);
  };

  const handleSubmit = () => {
    const id = normalizeCircleId(value);

    if (!id) {
      setError(INVALID_CIRCLE_ID_COPY);
      return;
    }

    onSubmit(id);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <Pressable
        accessibilityLabel="Close"
        accessibilityRole="button"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.sheet} testID="circle-id-sheet">
        <Text accessibilityRole="header" style={styles.title}>
          Find a circle by ID
        </Text>
        <Text style={styles.message}>
          Paste the circle ID a member or admin shared with you.
        </Text>
        <FormTextField
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          error={error}
          field="circle-id"
          label="Circle ID"
          onChangeText={handleChange}
          onSubmitEditing={handleSubmit}
          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          returnKeyType="go"
          value={value}
        />
        <Pressable
          accessibilityRole="button"
          onPress={handleSubmit}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          testID="circle-id-submit"
        >
          <Text style={styles.buttonLabel}>Open circle</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.secondaryLabel}>Cancel</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  buttonLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
  message: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  pressed: {
    opacity: 0.7,
  },
  root: {
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  secondaryButton: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  secondaryLabel: {
    color: colors.text,
    ...typography.buttonSmall,
  },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    gap: spacing[12],
    paddingBottom: spacing[24],
    paddingHorizontal: spacing[20],
    paddingTop: spacing[20],
  },
  title: {
    color: colors.secondary,
    ...typography.label,
  },
});
