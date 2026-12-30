import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { Avatar } from '../components/Avatar';
import { ErrorState } from '../components/ErrorState';
import { HeaderShareButton } from '../components/HeaderShareButton';
import { Icon, type IconName } from '../components/Icon';
import { LinkedText } from '../components/LinkedText';
import { MemberPressable } from '../components/MemberPressable';
import { MessageComposer } from '../components/MessageComposer';
import { QueryStateView } from '../components/QueryStateView';
import { RequestOwnerActions } from '../components/RequestOwnerActions';
import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import type { ErrorCopyOverrides } from '../lib/errorCopy';
import { requestKeys } from '../lib/queryKeys';
import { formatRelativeTime } from '../lib/relativeTime';
import {
  canOfferItem,
  describeRequestStatus,
  formatFulfilledDate,
  formatRequestDate,
  isRequestExpired,
  SEEKING_LABELS,
  VISIBILITY_LABELS,
  type RequestConversation,
  type RequestDisplayStatus,
  type RequestSummary,
} from '../lib/requests';
import { getRequestShare } from '../lib/share';
import {
  isRequestId,
  useRequestDetailQuery,
} from '../query/useRequestDetailQuery';
import { useRefreshOnFocus } from '../query/useRefreshOnFocus';
import { useSession } from '../session/SessionProvider';
import { colors, radii, spacing, typography } from '../theme';

const DEFAULT_TITLE = 'Request';

const MISSING_REQUEST_COPY = {
  title: 'This request is gone',
  message: 'It may have been deleted.',
};

/** The backend 404s a deleted request and 403s one the viewer cannot see. */
const ERROR_OVERRIDES: ErrorCopyOverrides = {
  FORBIDDEN: {
    title: "You can't see this request",
    message: "It's shared with circles you're not part of.",
    canRetry: false,
  },
  NOT_FOUND: {
    ...MISSING_REQUEST_COPY,
    canRetry: false,
  },
};

type StatusBanner = {
  label: string;
  color: string;
  icon: IconName;
  detail: string | null;
};

function buildStatusBanner(
  request: RequestSummary,
  displayStatus: RequestDisplayStatus,
): StatusBanner {
  if (displayStatus === 'fulfilled') {
    const date = request.fulfilled_at
      ? formatFulfilledDate(request.fulfilled_at)
      : null;

    return {
      label: 'Found!',
      color: colors.success,
      icon: 'check',
      detail: date ? `Found on ${date}.` : null,
    };
  }

  const date = formatRequestDate(request.expires_at);

  if (displayStatus === 'expired') {
    return {
      label: 'Expired',
      color: colors.secondary,
      icon: 'pending',
      detail: date ? `Expired on ${date}.` : null,
    };
  }

  return {
    label: 'Open',
    color: colors.warning,
    icon: 'request',
    detail: date ? `Expires ${date}.` : null,
  };
}

type ConversationListProps = {
  conversations: RequestConversation[];
  now: Date;
  onPress: (messageId: string) => void;
};

function ConversationList({
  conversations,
  now,
  onPress,
}: ConversationListProps) {
  return (
    <View style={styles.section} testID="request-conversations">
      <Text style={styles.sectionLabel}>Conversations</Text>
      {conversations.length === 0 ? (
        <Text style={styles.note}>No one has messaged you about this yet.</Text>
      ) : (
        conversations.map(({ latest_message: message, other_user: user }) => (
          <Pressable
            accessibilityLabel={`Conversation with ${user.full_name}`}
            accessibilityRole="button"
            key={message.id}
            onPress={() => onPress(message.id)}
            style={({ pressed }) => [
              styles.conversationRow,
              pressed && styles.pressed,
            ]}
          >
            <Avatar size={40} user={user} />
            <View style={styles.conversationBody}>
              <View style={styles.conversationHeader}>
                <Text numberOfLines={1} style={styles.conversationName}>
                  {user.full_name}
                </Text>
                <Text style={styles.conversationTime}>
                  {formatRelativeTime(message.timestamp, now)}
                </Text>
              </View>
              <Text numberOfLines={1} style={styles.note}>
                {message.body}
              </Text>
            </View>
            <Icon color={colors.secondary} name="chevron" size={12} />
          </Pressable>
        ))
      )}
    </View>
  );
}

type RequestDetailBodyProps = {
  request: RequestSummary;
  conversations: RequestConversation[];
  viewerId: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenThread: (messageId: string) => void;
  onOffer: () => void;
  onDeleted: () => void;
};

function RequestDetailBody({
  request,
  conversations,
  viewerId,
  isRefreshing,
  onRefresh,
  onOpenThread,
  onOffer,
  onDeleted,
}: RequestDetailBodyProps) {
  const now = useMemo(() => new Date(), []);
  const paddingBottom = useScrollBottomPadding();
  const isOwner = viewerId !== null && request.user.id === viewerId;
  const isExpired = isRequestExpired(request, now);
  const isOpen = request.status === 'open' && !isExpired;
  const banner = buildStatusBanner(
    request,
    describeRequestStatus(request, now),
  );
  const description = request.description?.trim() || null;
  const subject = useMemo(() => ({ requestId: request.id }), [request.id]);

  return (
    <KeyboardAwareScrollView
      bottomOffset={spacing[16]}
      contentContainerStyle={{ paddingBottom }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          onRefresh={onRefresh}
          refreshing={isRefreshing}
          tintColor={colors.primaryDark}
        />
      }
      testID="request-detail-scroll"
    >
      <View style={styles.section}>
        <View style={styles.typeChip}>
          <Icon color={colors.text} name="request" size={11} />
          <Text style={styles.typeChipText}>REQUEST</Text>
        </View>

        <Text style={styles.title}>{request.title}</Text>

        <View
          style={[styles.banner, { borderColor: banner.color }]}
          testID="request-status-banner"
        >
          <Icon color={banner.color} name={banner.icon} size={18} />
          <View style={styles.bannerCopy}>
            <Text style={styles.bannerLabel}>{banner.label}</Text>
            {banner.detail ? (
              <Text style={styles.note}>{banner.detail}</Text>
            ) : null}
          </View>
        </View>

        {description ? (
          <LinkedText style={styles.description} text={description} />
        ) : null}

        <View style={styles.chipRow}>
          {request.seeking ? (
            <View style={styles.chip}>
              <Text style={styles.chipText}>
                {SEEKING_LABELS[request.seeking]}
              </Text>
            </View>
          ) : null}
          {request.visibility ? (
            <View style={styles.chip}>
              <Text style={styles.chipText}>
                {VISIBILITY_LABELS[request.visibility]}
              </Text>
            </View>
          ) : null}
          {/* A coarse bucket from the API; render verbatim. */}
          {request.distance && !isOwner ? (
            <View style={styles.chip}>
              <Icon color={colors.secondary} name="location" size={11} />
              <Text style={styles.chipText}>{request.distance}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Requested by</Text>
        <View style={styles.ownerRow}>
          {isOwner ? (
            <>
              <Avatar testID="request-owner-avatar" user={request.user} />
              <Text style={styles.ownerName}>You</Text>
            </>
          ) : (
            <MemberPressable style={styles.ownerRowLink} user={request.user}>
              <Avatar testID="request-owner-avatar" user={request.user} />
              <Text style={styles.ownerName}>{request.user.full_name}</Text>
            </MemberPressable>
          )}
        </View>
      </View>

      {isOwner && viewerId !== null ? (
        <>
          <ConversationList
            conversations={conversations}
            now={now}
            onPress={onOpenThread}
          />
          <RequestOwnerActions
            onDeleted={onDeleted}
            request={request}
            viewerId={viewerId}
          />
        </>
      ) : isOpen ? (
        <View style={styles.actionCard}>
          <MessageComposer
            errorTestID="request-send-error"
            onSent={onOpenThread}
            placeholder="Offer help or ask a question"
            recipientName={request.user.first_name}
            subject={subject}
            testID="request-composer"
          />
          {canOfferItem(request, viewerId, now) ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOffer}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
              ]}
              testID="request-offer-item"
            >
              <Text style={styles.secondaryButtonLabel}>
                Offer one of my items
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.actionCard}>
          <Text style={styles.note}>Messaging is closed for this request.</Text>
        </View>
      )}
    </KeyboardAwareScrollView>
  );
}

export function RequestDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { user } = useSession();
  const { data, error, isPending, isFetching, isRefetching, refetch } =
    useRequestDetailQuery(rawId);
  const detailKey = useMemo(() => requestKeys.detail(rawId ?? ''), [rawId]);

  // Picks up edits and a found status made on screens pushed from here.
  useRefreshOnFocus(detailKey);

  const handleOpenThread = useCallback(
    (messageId: string) => {
      router.push(`/message/${messageId}`);
    },
    [router],
  );

  const handleOffer = useCallback(() => {
    router.push(`/request/${rawId}/offer`);
  }, [rawId, router]);

  const handleDeleted = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }, [router]);

  if (!isRequestId(rawId)) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: DEFAULT_TITLE }} />
        <ErrorState {...MISSING_REQUEST_COPY} />
      </View>
    );
  }

  const share = data ? getRequestShare(data.request, new Date()) : null;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: DEFAULT_TITLE,
          headerRight: share
            ? () => <HeaderShareButton content={share} />
            : undefined,
        }}
      />

      <QueryStateView
        error={error}
        errorOverrides={ERROR_OVERRIDES}
        isEmpty={data === undefined}
        isPending={isPending}
        isRetrying={isFetching}
        loadingLabel="Loading request"
        onRetry={() => {
          void refetch();
        }}
      >
        {data ? (
          <RequestDetailBody
            conversations={data.conversations}
            isRefreshing={isRefetching}
            onDeleted={handleDeleted}
            onOffer={handleOffer}
            onOpenThread={handleOpenThread}
            onRefresh={() => {
              void refetch();
            }}
            request={data.request}
            viewerId={user?.id ?? null}
          />
        ) : null}
      </QueryStateView>
    </View>
  );
}

const styles = StyleSheet.create({
  actionCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing[12],
    marginHorizontal: spacing[16],
    marginTop: spacing[16],
    padding: spacing[16],
  },
  banner: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing[10],
    padding: spacing[12],
  },
  bannerCopy: {
    flex: 1,
    gap: spacing[4],
  },
  bannerLabel: {
    color: colors.text,
    ...typography.label,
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
  conversationBody: {
    flex: 1,
    gap: spacing[4],
  },
  conversationHeader: {
    flexDirection: 'row',
    gap: spacing[8],
    justifyContent: 'space-between',
  },
  conversationName: {
    color: colors.text,
    flexShrink: 1,
    ...typography.label,
  },
  conversationRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing[12],
    padding: spacing[12],
  },
  conversationTime: {
    color: colors.secondary,
    ...typography.itemMeta,
    fontSize: 12,
  },
  description: {
    color: colors.text,
    ...typography.body,
  },
  note: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  ownerName: {
    color: colors.text,
    ...typography.body,
  },
  ownerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[12],
  },
  ownerRowLink: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: spacing[12],
  },
  pressed: {
    opacity: 0.75,
  },
  screen: {
    backgroundColor: colors.background,
    flex: 1,
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing[8],
    justifyContent: 'center',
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
  title: {
    color: colors.text,
    ...typography.value,
  },
  typeChip: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.warning,
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing[4],
    paddingHorizontal: spacing[10],
    paddingVertical: spacing[4],
  },
  typeChipText: {
    color: colors.text,
    ...typography.label,
    fontSize: 11,
  },
});
