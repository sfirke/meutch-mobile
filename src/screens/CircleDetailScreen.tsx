import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  JoinRequestsSection,
  useMemberActions,
} from '../components/CircleAdminSections';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorState } from '../components/ErrorState';
import { HeaderShareButton } from '../components/HeaderShareButton';
import { Icon, type IconName } from '../components/Icon';
import { ImagePlaceholder } from '../components/ImagePlaceholder';
import { LinkedText } from '../components/LinkedText';
import { MemberRow } from '../components/MemberRow';
import { PagingFooter } from '../components/PagingFooter';
import { QueryStateView } from '../components/QueryStateView';
import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import { describeMembership } from '../lib/circleMembership';
import { GEOCODING_FAILED_NOTICE } from '../lib/circleWrites';
import type { CircleDetail, CircleType } from '../lib/circles';
import {
  describeError,
  forbiddenMessageOverride,
  type ErrorCopyOverrides,
} from '../lib/errorCopy';
import { isUuid } from '../lib/parse';
import { getCircleShare } from '../lib/share';
import { useCancelJoinRequestMutation } from '../query/useCancelJoinRequestMutation';
import { useCircleDetailQuery } from '../query/useCircleDetailQuery';
import { useJoinCircleMutation } from '../query/useJoinCircleMutation';
import { useLeaveCircleMutation } from '../query/useLeaveCircleMutation';
import { useSession } from '../session/SessionProvider';
import { colors, radii, spacing, typography } from '../theme';

const DEFAULT_TITLE = 'Circle';

/**
 * A signed-in member can open any circle by its ID, secret ones included, so
 * a 404 means a mistyped ID, an old link, or a deleted circle.
 */
const UNAVAILABLE_COPY = {
  title: "This circle isn't available",
  message:
    'Check the circle ID and try again. The link may be out of date, or the circle may have been deleted.',
};

/** `/circle/<id>?intent=request` opens with the join-request message box. */
export const REQUEST_INTENT = 'request';

const ERROR_OVERRIDES: ErrorCopyOverrides = {
  NOT_FOUND: {
    ...UNAVAILABLE_COPY,
    canRetry: false,
  },
};

const HIDDEN_MEMBERS_COPY = "Join to see who's here";

const GEOCODING_FAILED_COPY =
  "Your circle was created, but we couldn't find that address. Edit the circle to try again.";

function describeLeave(circle: CircleDetail): {
  title: string;
  message: string;
  confirmLabel: string;
} {
  if (circle.is_last_member) {
    return {
      title: 'Leave and delete this circle?',
      message: "You're the last member, so leaving deletes the circle.",
      confirmLabel: 'Leave and delete',
    };
  }

  return {
    title: 'Leave this circle?',
    message: circle.is_admin
      ? "You'll stop seeing items shared only with this circle. If you're the only admin, the longest-standing member becomes one."
      : "You'll stop seeing items shared only with this circle.",
    confirmLabel: 'Leave',
  };
}

const TYPE_CHIP_META: Record<CircleType, { label: string; icon: IconName }> = {
  open: { label: 'Open', icon: 'members' },
  closed: { label: 'Closed', icon: 'lock' },
  secret: { label: 'Secret', icon: 'lock' },
};

function describeMemberCount(memberCount: number): string {
  return `${memberCount} member${memberCount === 1 ? '' : 's'}`;
}

function describeRegional(radiusMiles: number | null): string {
  return radiusMiles === null
    ? 'Regional circle'
    : `Regional circle · ${radiusMiles}-mile radius`;
}

type MembershipBlockProps = {
  circle: CircleDetail;
  /** Open the join-request message box straight away, if a request applies. */
  startRequest?: boolean;
};

function MembershipBlock({
  circle,
  startRequest = false,
}: MembershipBlockProps) {
  const router = useRouter();
  const membership = describeMembership(circle);
  const join = useJoinCircleMutation(circle.id);
  const cancel = useCancelJoinRequestMutation(circle.id);
  const leave = useLeaveCircleMutation(circle.id);
  const [isLeaveOpen, setIsLeaveOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(
    () => startRequest && membership.action === 'request',
  );
  const leaveCopy = describeLeave(circle);
  const [message, setMessage] = useState('');

  const isBusy = join.isPending || cancel.isPending;
  const mutationError: unknown = join.isError
    ? join.error
    : cancel.isError
      ? cancel.error
      : null;
  const confirmation = join.isSuccess
    ? join.data.membership_status === 'member'
      ? "You've joined"
      : 'Request sent'
    : cancel.isSuccess
      ? 'Request cancelled'
      : null;

  const primaryLabel =
    membership.action === 'join' && join.isPending
      ? 'Joining...'
      : membership.action === 'cancel' && cancel.isPending
        ? 'Cancelling...'
        : membership.actionLabel;

  const handlePrimaryPress = () => {
    if (membership.action === 'join') {
      join.mutate(undefined);
      return;
    }

    if (membership.action === 'request') {
      setIsSheetOpen(true);
      return;
    }

    if (membership.action === 'cancel') {
      cancel.mutate();
      return;
    }

    if (membership.action === 'leave') {
      leave.reset();
      setIsLeaveOpen(true);
    }
  };

  const handleLeave = () => {
    leave.mutate(undefined, {
      onSuccess: () => {
        setIsLeaveOpen(false);
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/circles');
        }
      },
    });
  };

  const handleSendRequest = () => {
    join.mutate(message.trim() || undefined, {
      onSuccess: () => {
        setIsSheetOpen(false);
      },
    });
  };

  return (
    <View style={styles.membershipCard} testID="membership-block">
      <Text style={styles.membershipLabel}>{membership.label}</Text>
      {membership.note ? (
        <Text style={styles.membershipNote}>{membership.note}</Text>
      ) : null}

      {primaryLabel && !isSheetOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: isBusy, disabled: isBusy }}
          disabled={isBusy}
          onPress={handlePrimaryPress}
          style={({ pressed }) => [
            membership.action === 'leave'
              ? styles.secondaryButton
              : styles.actionButton,
            (isBusy || pressed) && styles.pressed,
          ]}
          testID="membership-action"
        >
          <Text
            style={
              membership.action === 'leave'
                ? styles.leaveLabel
                : styles.actionButtonLabel
            }
          >
            {primaryLabel}
          </Text>
        </Pressable>
      ) : null}

      {isSheetOpen ? (
        <View style={styles.sheet} testID="join-request-sheet">
          <Text style={styles.sheetTitle}>
            Add a message for the admins (optional)
          </Text>
          <TextInput
            accessibilityLabel="Message to the admins"
            maxLength={500}
            multiline
            onChangeText={setMessage}
            placeholder="Tell them why you'd like to join"
            placeholderTextColor={colors.inputPlaceholder}
            style={styles.messageInput}
            value={message}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              busy: join.isPending,
              disabled: join.isPending,
            }}
            disabled={join.isPending}
            onPress={handleSendRequest}
            style={({ pressed }) => [
              styles.actionButton,
              (join.isPending || pressed) && styles.pressed,
            ]}
          >
            <Text style={styles.actionButtonLabel}>
              {join.isPending ? 'Sending...' : 'Send request'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setIsSheetOpen(false);
            }}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.secondaryButtonLabel}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}

      {mutationError ? (
        <Text style={styles.feedbackError} testID="membership-feedback">
          {describeError(mutationError).message}
        </Text>
      ) : confirmation ? (
        <Text style={styles.feedback} testID="membership-feedback">
          {confirmation}
        </Text>
      ) : null}

      <ConfirmDialog
        cancelLabel="Stay"
        confirmLabel={leaveCopy.confirmLabel}
        destructive
        error={
          leave.isError
            ? describeError(leave.error, forbiddenMessageOverride(leave.error))
                .message
            : null
        }
        message={leaveCopy.message}
        onCancel={() => setIsLeaveOpen(false)}
        onConfirm={handleLeave}
        pending={leave.isPending}
        pendingLabel="Leaving..."
        title={leaveCopy.title}
        visible={isLeaveOpen}
      />
    </View>
  );
}

export type MembersPaging = {
  hasNextPage: boolean;
  hasError: boolean;
  isFetchingNextPage: boolean;
  onShowMore: () => void;
};

type MembersSectionProps = {
  circle: CircleDetail;
  paging: MembersPaging;
};

function MembersSection({ circle, paging }: MembersSectionProps) {
  const { user } = useSession();
  const memberActions = useMemberActions(circle.id);
  const showFooter = paging.isFetchingNextPage || paging.hasError;

  if (!circle.can_view_members) {
    // Closed and secret circles hide members from non-members but still take
    // join requests; anything else simply has nothing to show.
    if (circle.circle_type !== 'closed' && circle.circle_type !== 'secret') {
      return null;
    }

    return (
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Members</Text>
        <Text style={styles.hiddenMembers}>{HIDDEN_MEMBERS_COPY}</Text>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>Members</Text>
      {circle.members.map((member) => (
        <MemberRow
          key={member.user.id}
          member={member}
          onOpenActions={
            circle.is_admin && member.user.id !== user?.id
              ? () => memberActions.open(member)
              : undefined
          }
        />
      ))}
      {memberActions.elements}
      {circle.members_total > circle.members.length ? (
        <Text style={styles.membersFooter}>
          {`Showing ${circle.members.length} of ${circle.members_total} members`}
        </Text>
      ) : null}
      {showFooter ? (
        <PagingFooter
          hasError={paging.hasError}
          isFetchingNextPage={paging.isFetchingNextPage}
          loadingLabel="Loading more members"
          onRetry={paging.onShowMore}
        />
      ) : paging.hasNextPage ? (
        <Pressable
          accessibilityRole="button"
          onPress={paging.onShowMore}
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed && styles.pressed,
          ]}
          testID="show-more-members"
        >
          <Text style={styles.secondaryButtonLabel}>Show more members</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type CircleDetailBodyProps = {
  circle: CircleDetail;
  notice: string | null;
  startRequest: boolean;
  isRefreshing: boolean;
  membersPaging: MembersPaging;
  onRefresh: () => void;
};

function CircleDetailBody({
  circle,
  notice,
  startRequest,
  isRefreshing,
  membersPaging,
  onRefresh,
}: CircleDetailBodyProps) {
  const paddingBottom = useScrollBottomPadding();
  const typeChip = circle.circle_type
    ? TYPE_CHIP_META[circle.circle_type]
    : null;
  const description = circle.description?.trim() || null;

  return (
    <KeyboardAwareScrollView
      bottomOffset={spacing[16]}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom }}
      refreshControl={
        <RefreshControl
          onRefresh={onRefresh}
          refreshing={isRefreshing}
          tintColor={colors.primaryDark}
        />
      }
      testID="circle-detail-scroll"
    >
      <View style={styles.imageBox}>
        {circle.image_url ? (
          <Image
            accessibilityLabel={circle.name}
            contentFit="cover"
            source={{ uri: circle.image_url }}
            style={styles.image}
            testID="circle-detail-image"
            transition={150}
          />
        ) : (
          <ImagePlaceholder />
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.name}>{circle.name}</Text>

        {typeChip ? (
          <View style={styles.chipRow}>
            <View style={styles.chip}>
              <Icon color={colors.secondary} name={typeChip.icon} size={12} />
              <Text style={styles.chipText}>{typeChip.label}</Text>
            </View>
          </View>
        ) : null}

        {description ? (
          <LinkedText style={styles.description} text={description} />
        ) : null}

        <View style={styles.metaRow}>
          <Icon color={colors.secondary} name="members" size={14} />
          <Text style={styles.meta}>
            {describeMemberCount(circle.member_count)}
          </Text>
        </View>

        {circle.distance ? (
          <View style={styles.metaRow}>
            <Icon color={colors.secondary} name="location" size={14} />
            <Text style={styles.meta}>{circle.distance}</Text>
          </View>
        ) : null}

        {circle.is_regional ? (
          <Text style={styles.meta}>
            {describeRegional(circle.regional_radius_miles)}
          </Text>
        ) : null}
      </View>

      {notice ? (
        <Text style={styles.notice} testID="circle-notice">
          {notice}
        </Text>
      ) : null}
      <MembershipBlock circle={circle} startRequest={startRequest} />
      <JoinRequestsSection circle={circle} />
      <MembersSection circle={circle} paging={membersPaging} />
    </KeyboardAwareScrollView>
  );
}

export function CircleDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id: string;
    notice?: string;
    intent?: string;
  }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const notice =
    params.notice === GEOCODING_FAILED_NOTICE ? GEOCODING_FAILED_COPY : null;
  const {
    circle,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchNextPageError,
    isFetching,
    isFetchingNextPage,
    isPending,
    isRefetching,
    refetch,
  } = useCircleDetailQuery(rawId);

  if (!isUuid(rawId)) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: DEFAULT_TITLE }} />
        <ErrorState {...UNAVAILABLE_COPY} />
      </View>
    );
  }

  const share = circle ? getCircleShare(circle) : null;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: circle?.name ?? DEFAULT_TITLE,
          headerRight:
            circle && (share || circle.is_admin)
              ? () => (
                  <View style={styles.headerActions}>
                    {share ? <HeaderShareButton content={share} /> : null}
                    {circle.is_admin ? (
                      <Pressable
                        accessibilityLabel="Edit circle"
                        accessibilityRole="button"
                        onPress={() => router.push(`/circle/${circle.id}/edit`)}
                        style={styles.headerButton}
                        testID="edit-circle"
                      >
                        <Icon color={colors.primaryDark} name="pen" size={18} />
                      </Pressable>
                    ) : null}
                  </View>
                )
              : undefined,
        }}
      />

      <QueryStateView
        error={error}
        errorOverrides={ERROR_OVERRIDES}
        isEmpty={circle === undefined}
        isPending={isPending}
        isRetrying={isFetching}
        loadingLabel="Loading circle"
        onRetry={() => {
          void refetch();
        }}
      >
        {circle ? (
          <CircleDetailBody
            circle={circle}
            isRefreshing={isRefetching}
            notice={notice}
            startRequest={params.intent === REQUEST_INTENT}
            membersPaging={{
              hasNextPage,
              hasError: isFetchNextPageError,
              isFetchingNextPage,
              onShowMore: () => {
                void fetchNextPage();
              },
            }}
            onRefresh={() => {
              void refetch();
            }}
          />
        ) : null}
      </QueryStateView>
    </View>
  );
}

const styles = StyleSheet.create({
  actionButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  actionButtonLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
  chip: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    flexDirection: 'row',
    gap: spacing[4],
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[4],
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[8],
  },
  chipText: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  description: {
    color: colors.text,
    ...typography.body,
  },
  feedback: {
    color: colors.success,
    ...typography.itemMeta,
  },
  feedbackError: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  headerActions: {
    flexDirection: 'row',
  },
  headerButton: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  hiddenMembers: {
    color: colors.secondary,
    ...typography.body,
  },
  image: {
    height: '100%',
    width: '100%',
  },
  imageBox: {
    backgroundColor: colors.surface,
    height: 160,
    overflow: 'hidden',
    width: '100%',
  },
  membersFooter: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  membershipCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing[8],
    marginHorizontal: spacing[16],
    marginTop: spacing[16],
    padding: spacing[16],
  },
  membershipLabel: {
    color: colors.text,
    ...typography.label,
  },
  membershipNote: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  messageInput: {
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    color: colors.text,
    fontSize: typography.body.fontSize,
    minHeight: 80,
    padding: spacing[12],
    textAlignVertical: 'top',
  },
  leaveLabel: {
    color: colors.danger,
    ...typography.buttonSmall,
  },
  meta: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  metaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[8],
  },
  name: {
    color: colors.text,
    ...typography.value,
  },
  notice: {
    color: colors.errorText,
    marginHorizontal: spacing[16],
    marginTop: spacing[16],
    ...typography.itemMeta,
  },
  pressed: {
    opacity: 0.7,
  },
  screen: {
    backgroundColor: colors.background,
    flex: 1,
  },
  secondaryButton: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  secondaryButtonLabel: {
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
  sheet: {
    gap: spacing[8],
  },
  sheetTitle: {
    color: colors.text,
    ...typography.itemMeta,
  },
});
