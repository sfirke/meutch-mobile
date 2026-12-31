import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { colors, radii, spacing, typography } from '../theme';

type DialogAlternative = {
  label: string;
  onPress: () => void;
  pending?: boolean;
  pendingLabel?: string;
};

type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message?: string;
  /** Extra content between the message and the buttons, such as an input. */
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** A better choice than confirming. It becomes the dialog's main button. */
  alternative?: DialogAlternative;
  pending?: boolean;
  pendingLabel?: string;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

function DialogRoot({
  avoidKeyboard,
  children,
}: {
  avoidKeyboard: boolean;
  children: ReactNode;
}) {
  return avoidKeyboard ? (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.root}
    >
      {children}
    </KeyboardAvoidingView>
  ) : (
    <View style={styles.root}>{children}</View>
  );
}

// Centred confirmation card. Built on Modal (not Alert.alert) so it works on web.
export function ConfirmDialog({
  visible,
  title,
  message,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  alternative,
  pending = false,
  pendingLabel,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const busy = pending || (alternative?.pending ?? false);
  const quietConfirm = alternative != null && destructive;

  const cancel = () => {
    if (!busy) {
      onCancel();
    }
  };

  return (
    <Modal
      animationType="fade"
      onRequestClose={cancel}
      transparent
      visible={visible}
    >
      <DialogRoot avoidKeyboard={children != null}>
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          onPress={cancel}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.card} testID="confirm-dialog">
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          {children}
          {error ? (
            <Text
              accessibilityLiveRegion="polite"
              style={styles.error}
              testID="confirm-dialog-error"
            >
              {error}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={onCancel}
              style={({ pressed }) => [
                styles.button,
                styles.cancelButton,
                busy && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.cancelLabel}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.button,
                destructive ? styles.destructiveButton : styles.confirmButton,
                quietConfirm && styles.quietDestructiveButton,
                busy && styles.disabled,
                pressed && styles.pressed,
              ]}
              testID="confirm-dialog-confirm"
            >
              {pending ? (
                <ActivityIndicator
                  color={quietConfirm ? colors.danger : colors.onPrimaryText}
                  size="small"
                />
              ) : null}
              <Text
                style={[
                  styles.confirmLabel,
                  quietConfirm && styles.quietDestructiveLabel,
                ]}
              >
                {pending ? (pendingLabel ?? confirmLabel) : confirmLabel}
              </Text>
            </Pressable>
            {alternative ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={alternative.onPress}
                style={({ pressed }) => [
                  styles.button,
                  styles.confirmButton,
                  busy && styles.disabled,
                  pressed && styles.pressed,
                ]}
                testID="confirm-dialog-alternative"
              >
                {alternative.pending ? (
                  <ActivityIndicator
                    color={colors.onPrimaryText}
                    size="small"
                  />
                ) : null}
                <Text style={styles.confirmLabel}>
                  {alternative.pending
                    ? (alternative.pendingLabel ?? alternative.label)
                    : alternative.label}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </DialogRoot>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    flex: 1,
    justifyContent: 'center',
    padding: spacing[24],
  },
  card: {
    backgroundColor: colors.background,
    borderRadius: radii.md,
    gap: spacing[12],
    maxWidth: 420,
    padding: spacing[20],
    width: '100%',
  },
  title: {
    color: colors.text,
    ...typography.value,
  },
  message: {
    color: colors.text,
    ...typography.body,
  },
  error: {
    backgroundColor: colors.errorSurface,
    borderColor: colors.warning,
    borderRadius: radii.sm,
    borderWidth: 1,
    color: colors.errorText,
    paddingHorizontal: spacing[14],
    paddingVertical: spacing[10],
    ...typography.itemMeta,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[12],
    justifyContent: 'flex-end',
  },
  button: {
    alignItems: 'center',
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing[8],
    justifyContent: 'center',
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  cancelButton: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
  },
  confirmButton: {
    backgroundColor: colors.primaryDark,
  },
  destructiveButton: {
    backgroundColor: colors.danger,
  },
  quietDestructiveButton: {
    backgroundColor: colors.surface,
    borderColor: colors.danger,
    borderWidth: 1,
  },
  quietDestructiveLabel: {
    color: colors.danger,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.75,
  },
  cancelLabel: {
    color: colors.text,
    ...typography.buttonLarge,
  },
  confirmLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
});
