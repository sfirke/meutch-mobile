import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorState } from '../components/ErrorState';
import { HeaderCancelButton } from '../components/HeaderCancelButton';
import { Icon } from '../components/Icon';
import { QueryStateView } from '../components/QueryStateView';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import { isUnconfirmedWriteError } from '../lib/api';
import {
  describeError,
  forbiddenMessageOverride,
  readFieldError,
  type ErrorCopyOverrides,
} from '../lib/errorCopy';
import type { RespondDraft } from '../lib/requests';
import { isItemId } from '../query/useItemDetailQuery';
import { isRequestId } from '../query/useRequestDetailQuery';
import { useRespondDraftQuery } from '../query/useRespondDraftQuery';
import { useRespondToRequestMutation } from '../query/useRespondToRequestMutation';
import { colors, radii, spacing, typography } from '../theme';

export const RESPOND_MESSAGE_LIMIT = 1000;
/** The counter only appears once the message nears the limit. */
export const RESPOND_COUNTER_THRESHOLD = 900;

const TITLE = 'Offer this item';

const UNAVAILABLE_COPY = {
  title: "Can't offer this item",
  message: 'The request or item may have been deleted.',
};

/**
 * The draft runs the same checks as sending, so a 400 ("This request is no
 * longer open.") or 403 ("You can only respond with your own items.") says
 * why; show that message as returned.
 */
function draftErrorOverrides(error: unknown): ErrorCopyOverrides {
  return {
    BAD_REQUEST: { title: UNAVAILABLE_COPY.title },
    INVALID_ACTION: { title: UNAVAILABLE_COPY.title },
    FORBIDDEN: {
      title: UNAVAILABLE_COPY.title,
      ...forbiddenMessageOverride(error)?.FORBIDDEN,
    },
    NOT_FOUND: UNAVAILABLE_COPY,
  };
}

const UNCONFIRMED_MESSAGE =
  "We couldn't confirm your message was sent. Check your conversations before sending again.";

type WarningNoticeProps = {
  message: string;
  testID: string;
};

function WarningNotice({ message, testID }: WarningNoticeProps) {
  return (
    <View style={styles.warning} testID={testID}>
      <Icon color={colors.warning} name="warning" size={16} />
      <Text style={styles.warningText}>{message}</Text>
    </View>
  );
}

type RespondFormProps = {
  requestId: string;
  itemId: string;
  draft: RespondDraft;
};

function RespondForm({ requestId, itemId, draft }: RespondFormProps) {
  const router = useRouter();
  const respond = useRespondToRequestMutation(requestId, itemId);
  const guard = useDiscardGuard();
  const paddingBottom = useScrollBottomPadding();
  const [body, setBody] = useState(draft.suggested_body);

  const pending = respond.isPending;
  const unconfirmed =
    respond.error !== null && isUnconfirmedWriteError(respond.error);
  const dirty = body !== draft.suggested_body;
  const { onDirtyChange, allowLeave } = guard;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  // The message may already be sent, so there is nothing left to discard:
  // leaving needs no prompt.
  useEffect(() => {
    if (unconfirmed) {
      allowLeave();
    }
  }, [unconfirmed, allowLeave]);

  const changeBody = (value: string) => {
    // An unconfirmed send keeps its notice: the message may already be out.
    if (respond.error && !unconfirmed) {
      respond.reset();
    }

    setBody(value);
  };

  const trimmed = body.trim();
  const sendDisabled = pending || unconfirmed || trimmed === '';

  const send = () => {
    if (sendDisabled) {
      return;
    }

    respond.mutate(trimmed, {
      onSuccess: (message) => {
        guard.allowLeave();
        router.replace(`/message/${message.id}`);
      },
    });
  };

  const openConversations = () => {
    guard.allowLeave();
    router.replace('/(tabs)/inbox');
  };

  const errorMessage =
    respond.error && !unconfirmed
      ? (readFieldError(respond.error, 'body') ??
        describeError(respond.error, forbiddenMessageOverride(respond.error))
          .message)
      : null;

  return (
    <>
      <KeyboardAwareScrollView
        bottomOffset={spacing[16]}
        contentContainerStyle={[styles.content, { paddingBottom }]}
        keyboardShouldPersistTaps="handled"
        testID="respond-form"
      >
        {draft.seeking_mismatch ? (
          <WarningNotice
            message={draft.seeking_mismatch}
            testID="respond-seeking-mismatch"
          />
        ) : null}
        {draft.visibility_gap ? (
          <WarningNotice
            message={draft.visibility_gap}
            testID="respond-visibility-gap"
          />
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Message</Text>
          <TextInput
            accessibilityLabel="Message"
            editable={!pending}
            maxLength={RESPOND_MESSAGE_LIMIT}
            multiline
            onChangeText={changeBody}
            placeholderTextColor={colors.inputPlaceholder}
            style={[styles.input, pending && styles.dim]}
            testID="respond-message"
            value={body}
          />
          {body.length > RESPOND_COUNTER_THRESHOLD ? (
            <Text style={styles.counter} testID="respond-message-counter">
              {body.length}/{RESPOND_MESSAGE_LIMIT}
            </Text>
          ) : null}
        </View>

        <View style={styles.section}>
          {unconfirmed ? (
            <View style={styles.notice} testID="respond-unconfirmed">
              <Text style={styles.errorText}>{UNCONFIRMED_MESSAGE}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={openConversations}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.pressed,
                ]}
                testID="respond-open-conversations"
              >
                <Text style={styles.secondaryButtonLabel}>
                  Open conversations
                </Text>
              </Pressable>
            </View>
          ) : null}
          {errorMessage ? (
            <Text style={styles.errorText} testID="respond-error">
              {errorMessage}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: sendDisabled }}
            disabled={sendDisabled}
            onPress={send}
            style={({ pressed }) => [
              styles.submitButton,
              (sendDisabled || pressed) && styles.disabled,
            ]}
            testID="respond-send"
          >
            <Text style={styles.submitLabel}>
              {pending ? 'Sending...' : 'Send'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>

      <ConfirmDialog
        {...guard.dialog}
        confirmLabel="Discard"
        destructive
        message="Your message won't be sent."
        title="Discard this message?"
      />
    </>
  );
}

type RespondDraftViewProps = {
  requestId: string;
  itemId: string;
};

function RespondDraftView({ requestId, itemId }: RespondDraftViewProps) {
  const { data, error, isPending, isFetching, refetch } = useRespondDraftQuery(
    requestId,
    itemId,
  );

  return (
    <QueryStateView
      error={error}
      errorOverrides={draftErrorOverrides(error)}
      isEmpty={data === undefined}
      isPending={isPending}
      isRetrying={isFetching}
      loadingLabel="Loading message"
      onRetry={() => {
        void refetch();
      }}
    >
      {data ? (
        <RespondForm draft={data} itemId={itemId} requestId={requestId} />
      ) : null}
    </QueryStateView>
  );
}

/** Step two of offering an item: edit the suggested message and send it. */
export function RespondToRequestScreen() {
  const params = useLocalSearchParams<{ id: string; itemId: string }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const rawItemId = Array.isArray(params.itemId)
    ? params.itemId[0]
    : params.itemId;
  const router = useRouter();

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: TITLE,
          // iOS draws no back button for the first screen of a nested stack.
          headerLeft:
            Platform.OS === 'ios'
              ? () => <HeaderCancelButton onPress={() => router.back()} />
              : undefined,
        }}
      />

      {isRequestId(rawId) && isItemId(rawItemId) ? (
        <RespondDraftView itemId={rawItemId} requestId={rawId} />
      ) : (
        <ErrorState {...UNAVAILABLE_COPY} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing[8],
    paddingHorizontal: spacing[16],
    paddingTop: spacing[16],
  },
  counter: {
    color: colors.secondary,
    textAlign: 'right',
    ...typography.itemMeta,
  },
  dim: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.5,
  },
  errorText: {
    color: colors.errorText,
    ...typography.itemMeta,
  },
  input: {
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    color: colors.text,
    minHeight: 160,
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[10],
    textAlignVertical: 'top',
    ...typography.body,
  },
  notice: {
    backgroundColor: colors.errorSurface,
    borderColor: colors.warning,
    borderRadius: radii.sm,
    borderWidth: 1,
    gap: spacing[10],
    padding: spacing[12],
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
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  secondaryButtonLabel: {
    color: colors.text,
    ...typography.buttonSmall,
  },
  section: {
    gap: spacing[8],
    paddingTop: spacing[12],
  },
  sectionLabel: {
    color: colors.secondary,
    ...typography.label,
  },
  submitButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryDark,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
  },
  submitLabel: {
    color: colors.onPrimaryText,
    ...typography.buttonLarge,
  },
  warning: {
    alignItems: 'flex-start',
    backgroundColor: colors.errorSurface,
    borderColor: colors.warning,
    borderRadius: radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing[10],
    padding: spacing[12],
  },
  warningText: {
    color: colors.text,
    flex: 1,
    ...typography.itemMeta,
  },
});
