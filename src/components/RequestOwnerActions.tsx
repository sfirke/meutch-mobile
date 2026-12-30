import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeError, forbiddenMessageOverride } from '../lib/errorCopy';
import {
  canDeleteRequest,
  canEditRequest,
  canFulfillRequest,
  type RequestSummary,
} from '../lib/requests';
import { useDeleteRequestMutation } from '../query/useDeleteRequestMutation';
import { useFulfillRequestMutation } from '../query/useFulfillRequestMutation';
import { colors, radii, spacing, typography } from '../theme';
import { ConfirmDialog } from './ConfirmDialog';
import { Icon } from './Icon';

export type RequestOwnerActionsProps = {
  request: RequestSummary;
  viewerId: string;
  /** Called after a successful delete; the screen navigates away. */
  onDeleted: () => void;
};

type Confirming = 'fulfill' | 'delete';

export const REQUEST_FOUND_NOTICE =
  'Marked as found! It will stay up for a week.';

function errorMessage(error: unknown): string {
  return describeError(error, forbiddenMessageOverride(error)).message;
}

/**
 * The owner's Edit, Mark as found and Delete buttons. The can* helpers only
 * choose what to show; the server still decides, and its refusal is shown as
 * returned in the dialog.
 */
export function RequestOwnerActions({
  request,
  viewerId,
  onDeleted,
}: RequestOwnerActionsProps) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [found, setFound] = useState(false);
  const fulfill = useFulfillRequestMutation(request.id);
  const remove = useDeleteRequestMutation(request.id);
  const inFlight = useRef(false);

  const canEdit = canEditRequest(request, viewerId);
  const canFulfill = canFulfillRequest(request, viewerId);
  const canDelete = canDeleteRequest(request, viewerId);

  if (!canEdit && !canFulfill && !canDelete) {
    return null;
  }

  const close = () => {
    setConfirming(null);
    fulfill.reset();
    remove.reset();
    inFlight.current = false;
  };

  const confirmFulfill = () => {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    // The mutation refreshes the detail, so the buttons update on their own.
    fulfill.mutate(undefined, {
      onSuccess: () => {
        setConfirming(null);
        setFound(true);
      },
      onSettled: () => {
        inFlight.current = false;
      },
    });
  };

  const confirmDelete = () => {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    remove.mutate(undefined, {
      onSuccess: () => {
        setConfirming(null);
        onDeleted();
      },
      onSettled: () => {
        inFlight.current = false;
      },
    });
  };

  return (
    <View style={styles.card} testID="request-owner-actions">
      {found ? (
        <View style={styles.notice}>
          <Icon color={colors.success} name="check" size={14} />
          <Text style={styles.noticeText} testID="request-found-notice">
            {REQUEST_FOUND_NOTICE}
          </Text>
        </View>
      ) : null}

      {canEdit || canFulfill ? (
        <View style={styles.row}>
          {canEdit ? (
            <Pressable
              accessibilityLabel="Edit request"
              accessibilityRole="button"
              onPress={() =>
                router.push(`/request/${encodeURIComponent(request.id)}/edit`)
              }
              style={({ pressed }) => [
                styles.button,
                styles.rowButton,
                pressed && styles.pressed,
              ]}
              testID="request-edit"
            >
              <Icon color={colors.text} name="pen" size={14} />
              <Text style={styles.label}>Edit</Text>
            </Pressable>
          ) : null}
          {canFulfill ? (
            <Pressable
              accessibilityLabel="Mark as found"
              accessibilityRole="button"
              onPress={() => setConfirming('fulfill')}
              style={({ pressed }) => [
                styles.button,
                styles.rowButton,
                styles.primaryButton,
                pressed && styles.pressed,
              ]}
              testID="request-fulfill"
            >
              <Icon color={colors.onPrimaryText} name="check" size={14} />
              <Text style={[styles.label, styles.primaryLabel]}>
                Mark as found
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {canDelete ? (
        <Pressable
          accessibilityLabel="Delete request"
          accessibilityRole="button"
          onPress={() => setConfirming('delete')}
          style={({ pressed }) => [
            styles.button,
            styles.deleteButton,
            pressed && styles.pressed,
          ]}
          testID="request-delete"
        >
          <Icon color={colors.danger} name="trash" size={14} />
          <Text style={[styles.label, styles.deleteLabel]}>Delete</Text>
        </Pressable>
      ) : null}

      <ConfirmDialog
        confirmLabel="Mark as found"
        error={fulfill.isError ? errorMessage(fulfill.error) : null}
        message="Your request will show as found and stay up for a week."
        onCancel={close}
        onConfirm={confirmFulfill}
        pending={fulfill.isPending}
        pendingLabel="Marking..."
        title="Mark as found?"
        visible={confirming === 'fulfill'}
      />
      <ConfirmDialog
        confirmLabel="Delete"
        destructive
        error={remove.isError ? errorMessage(remove.error) : null}
        message="This can't be undone."
        onCancel={close}
        onConfirm={confirmDelete}
        pending={remove.isPending}
        pendingLabel="Deleting..."
        title="Delete this request?"
        visible={confirming === 'delete'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // The same inset as the detail screen's sections, and the same gap above.
  card: {
    gap: spacing[8],
    marginTop: spacing[16],
    paddingHorizontal: spacing[16],
  },
  row: {
    flexDirection: 'row',
    gap: spacing[8],
  },
  button: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing[8],
    justifyContent: 'center',
    // Shared by all three buttons so Delete matches the row's height.
    minHeight: 44,
    paddingVertical: spacing[12],
  },
  // Only the paired buttons flex; on web a flexed Delete in the column
  // collapsed to its padding.
  rowButton: {
    flex: 1,
  },
  label: {
    color: colors.text,
    ...typography.label,
  },
  primaryButton: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  primaryLabel: {
    color: colors.onPrimaryText,
  },
  deleteButton: {
    borderColor: colors.danger,
  },
  deleteLabel: {
    color: colors.danger,
  },
  notice: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[8],
  },
  noticeText: {
    color: colors.success,
    flex: 1,
    ...typography.meta,
  },
  pressed: {
    opacity: 0.75,
  },
});
