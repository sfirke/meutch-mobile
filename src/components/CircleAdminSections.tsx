import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type {
  CircleDetail,
  CircleJoinRequest,
  CircleMember,
} from '../lib/circles';
import type { CircleMemberAction } from '../lib/circleWrites';
import { describeError, forbiddenMessageOverride } from '../lib/errorCopy';
import {
  useCircleMemberActionMutation,
  useJoinRequestDecisionMutation,
} from '../query/useCircleAdminMutations';
import { useCircleJoinRequestsQuery } from '../query/useCircleJoinRequestsQuery';
import { colors, radii, spacing, typography } from '../theme';
import { Avatar } from './Avatar';
import { ConfirmDialog } from './ConfirmDialog';
import { FormTextField } from './FormTextField';
import { MemberPressable } from './MemberPressable';
import { OptionSheet, type OptionSheetOption } from './OptionSheet';

function errorMessage(error: unknown): string {
  return describeError(error, forbiddenMessageOverride(error)).message;
}

type JoinRequestRowProps = {
  request: CircleJoinRequest;
  busy: boolean;
  pendingDecision: 'approve' | 'reject' | null;
  error: string | null;
  onDecide: (decision: 'approve' | 'reject') => void;
};

function JoinRequestRow({
  request,
  busy,
  pendingDecision,
  error,
  onDecide,
}: JoinRequestRowProps) {
  const message = request.message?.trim();

  return (
    <View style={styles.requestRow} testID={`join-request-${request.id}`}>
      <MemberPressable
        accessibilityHint="Opens profile"
        accessibilityLabel={request.user.full_name}
        style={styles.requester}
        user={request.user}
      >
        <Avatar size={40} user={request.user} />
        <View style={styles.requesterBody}>
          <Text style={styles.name}>{request.user.full_name}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>
      </MemberPressable>

      <View style={styles.buttonRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{
            busy: pendingDecision === 'approve',
            disabled: busy,
          }}
          disabled={busy}
          onPress={() => onDecide('approve')}
          style={({ pressed }) => [
            styles.primaryButton,
            (busy || pressed) && styles.dimmed,
          ]}
        >
          <Text style={styles.primaryLabel}>
            {pendingDecision === 'approve' ? 'Approving...' : 'Approve'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{
            busy: pendingDecision === 'reject',
            disabled: busy,
          }}
          disabled={busy}
          onPress={() => onDecide('reject')}
          style={({ pressed }) => [
            styles.secondaryButton,
            (busy || pressed) && styles.dimmed,
          ]}
        >
          <Text style={styles.secondaryLabel}>
            {pendingDecision === 'reject' ? 'Rejecting...' : 'Reject'}
          </Text>
        </Pressable>
      </View>

      {error ? (
        <Text style={styles.error} testID="join-request-error">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const MAX_REJECTION_MESSAGE_LENGTH = 500;

/** An admin's list of pending join requests, with approve and reject. */
export function JoinRequestsSection({ circle }: { circle: CircleDetail }) {
  const enabled = circle.is_admin && circle.pending_join_request_count > 0;
  const query = useCircleJoinRequestsQuery(circle.id, enabled);
  const decide = useJoinRequestDecisionMutation(circle.id);
  const [rejecting, setRejecting] = useState<CircleJoinRequest | null>(null);
  const [rejectionMessage, setRejectionMessage] = useState('');

  if (!enabled) return null;

  const closeRejection = () => {
    setRejecting(null);
    decide.reset();
  };

  const count = query.total ?? circle.pending_join_request_count;
  const decidingId = decide.isPending ? decide.variables?.requestId : undefined;

  return (
    <View style={styles.section} testID="join-requests-section">
      <Text style={styles.sectionLabel}>{`Join requests (${count})`}</Text>
      <Text style={styles.message}>
        {
          "Meutch sends your decision on behalf of the circle's admins, without your name."
        }
      </Text>

      {query.isPending ? (
        <ActivityIndicator
          accessibilityLabel="Loading join requests"
          color={colors.primaryDark}
        />
      ) : query.isError && query.joinRequests.length === 0 ? (
        <View style={styles.inlineError}>
          <Text style={styles.error}>{describeError(query.error).message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void query.refetch();
            }}
          >
            <Text style={styles.link}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        query.joinRequests.map((request) => (
          <JoinRequestRow
            busy={decide.isPending}
            error={
              decide.isError &&
              decide.variables.decision === 'approve' &&
              decide.variables.requestId === request.id
                ? errorMessage(decide.error)
                : null
            }
            key={request.id}
            onDecide={(decision) => {
              if (decision === 'approve') {
                decide.mutate({ requestId: request.id, decision });
                return;
              }

              decide.reset();
              setRejectionMessage('');
              setRejecting(request);
            }}
            pendingDecision={
              decidingId === request.id
                ? (decide.variables?.decision ?? null)
                : null
            }
            request={request}
          />
        ))
      )}

      {query.hasNextPage ? (
        <Pressable
          accessibilityRole="button"
          disabled={query.isFetchingNextPage}
          onPress={() => {
            void query.fetchNextPage();
          }}
          style={({ pressed }) => [
            styles.secondaryButton,
            (query.isFetchingNextPage || pressed) && styles.dimmed,
          ]}
        >
          <Text style={styles.secondaryLabel}>
            {query.isFetchingNextPage ? 'Loading...' : 'Show more requests'}
          </Text>
        </Pressable>
      ) : null}

      <ConfirmDialog
        confirmLabel="Reject"
        error={decide.isError ? errorMessage(decide.error) : null}
        message={
          rejecting
            ? `${rejecting.user.full_name} won't be added to the circle.`
            : undefined
        }
        onCancel={closeRejection}
        onConfirm={() => {
          if (!rejecting) return;
          decide.mutate(
            {
              requestId: rejecting.id,
              decision: 'reject',
              message: rejectionMessage.trim() || undefined,
            },
            { onSuccess: closeRejection },
          );
        }}
        pending={decide.isPending}
        pendingLabel="Rejecting..."
        title="Reject this request?"
        visible={rejecting !== null}
      >
        <FormTextField
          editable={!decide.isPending}
          field="rejection-message"
          hint="They'll see this as a message from the circle's admins."
          label="Message (optional)"
          maxLength={MAX_REJECTION_MESSAGE_LENGTH}
          multiline
          onChangeText={setRejectionMessage}
          style={styles.rejectionInput}
          value={rejectionMessage}
        />
      </ConfirmDialog>
    </View>
  );
}

type DialogCopy = {
  title: string;
  message: string;
  confirmLabel: string;
  pendingLabel: string;
  destructive: boolean;
};

function describeMemberDialog(
  action: CircleMemberAction,
  member: CircleMember,
): DialogCopy {
  const name = member.user.full_name;

  switch (action) {
    case 'make-admin':
      return {
        title: `Make ${name} an admin?`,
        message:
          'Admins can edit the circle, approve join requests, and manage members.',
        confirmLabel: 'Make admin',
        pendingLabel: 'Saving...',
        destructive: false,
      };
    case 'remove-admin':
      return {
        title: `Remove ${name} as an admin?`,
        message: 'They stay a member of the circle.',
        confirmLabel: 'Remove admin',
        pendingLabel: 'Saving...',
        destructive: true,
      };
    case 'remove':
      return {
        title: `Remove ${name} from the circle?`,
        message: "They'll stop seeing items shared only with this circle.",
        confirmLabel: 'Remove',
        pendingLabel: 'Removing...',
        destructive: true,
      };
  }
}

/**
 * The actions sheet and confirmation for an admin managing a member. `open`
 * goes on each managed row; render `elements` once.
 */
export function useMemberActions(circleId: string) {
  const mutation = useCircleMemberActionMutation(circleId);
  const [member, setMember] = useState<CircleMember | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [action, setAction] = useState<CircleMemberAction | null>(null);

  const options: OptionSheetOption<CircleMemberAction>[] = member
    ? [
        member.is_admin
          ? { value: 'remove-admin', label: 'Remove admin' }
          : { value: 'make-admin', label: 'Make admin' },
        { value: 'remove', label: 'Remove from circle' },
      ]
    : [];
  const copy = member && action ? describeMemberDialog(action, member) : null;

  const close = () => {
    setAction(null);
    mutation.reset();
  };

  const elements = (
    <>
      <OptionSheet<CircleMemberAction>
        onClose={() => setSheetVisible(false)}
        onSelect={(value) => {
          mutation.reset();
          setAction(value);
        }}
        options={options}
        title={member?.user.full_name ?? 'Member'}
        visible={sheetVisible}
      />
      <ConfirmDialog
        confirmLabel={copy?.confirmLabel ?? ''}
        destructive={copy?.destructive}
        error={mutation.isError ? errorMessage(mutation.error) : null}
        message={copy?.message}
        onCancel={close}
        onConfirm={() => {
          if (!member || !action) return;
          mutation.mutate(
            { userId: member.user.id, action },
            { onSuccess: close },
          );
        }}
        pending={mutation.isPending}
        pendingLabel={copy?.pendingLabel}
        title={copy?.title ?? ''}
        visible={copy !== null}
      />
    </>
  );

  return {
    open: (next: CircleMember) => {
      setMember(next);
      setSheetVisible(true);
    },
    elements,
  };
}

const styles = StyleSheet.create({
  buttonRow: {
    flexDirection: 'row',
    gap: spacing[8],
  },
  dimmed: {
    opacity: 0.6,
  },
  error: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  inlineError: {
    gap: spacing[4],
  },
  link: {
    color: colors.primaryDark,
    ...typography.buttonSmall,
  },
  message: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  name: {
    color: colors.text,
    ...typography.itemName,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    flex: 1,
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[8],
  },
  primaryLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonSmall,
  },
  rejectionInput: {
    maxHeight: 160,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  requestRow: {
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing[8],
    padding: spacing[12],
  },
  requester: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[12],
  },
  requesterBody: {
    flex: 1,
    gap: spacing[4],
  },
  secondaryButton: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    flex: 1,
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[8],
  },
  secondaryLabel: {
    color: colors.text,
    ...typography.buttonSmall,
  },
  section: {
    gap: spacing[10],
    paddingHorizontal: spacing[16],
    paddingTop: spacing[16],
  },
  sectionLabel: {
    color: colors.secondary,
    ...typography.label,
  },
});
