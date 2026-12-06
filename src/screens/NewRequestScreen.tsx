import { useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { HeaderCancelButton } from '../components/HeaderCancelButton';
import { RequestForm } from '../components/RequestForm';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import { isUnconfirmedWriteError } from '../lib/api';
import { markRequestListsStale } from '../query/requestCacheUpdates';
import { useRequestWriteMutation } from '../query/useRequestWriteMutation';
import { colors, radii, spacing, typography } from '../theme';

export const REQUEST_UNCONFIRMED_COPY =
  "We couldn't confirm your request was posted. Check My requests before trying again.";

export const REQUEST_UNCONFIRMED_NEXT_STEP =
  "If it isn't there, go back and start a new request.";

export function NewRequestScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const createRequest = useRequestWriteMutation();
  const guard = useDiscardGuard();

  // Posting a request has no idempotency token, so a lost response may still
  // have created it. Say so instead of offering a blind retry.
  const unconfirmed =
    createRequest.isError && isUnconfirmedWriteError(createRequest.error);
  const { allowLeave } = guard;

  // The request may already be posted, so the form no longer holds unsaved
  // work: leaving needs no discard prompt.
  useEffect(() => {
    if (unconfirmed) {
      allowLeave();
    }
  }, [unconfirmed, allowLeave]);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'Need something?',
          // iOS draws no back button for the first screen of a nested stack.
          headerLeft:
            Platform.OS === 'ios'
              ? () => <HeaderCancelButton onPress={() => router.back()} />
              : undefined,
        }}
      />

      {unconfirmed ? (
        <View style={styles.notice} testID="request-unconfirmed">
          <Text style={styles.noticeText}>{REQUEST_UNCONFIRMED_COPY}</Text>
          <Text style={styles.noticeText}>{REQUEST_UNCONFIRMED_NEXT_STEP}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              guard.allowLeave();
              router.replace('/profile/requests');
            }}
            style={({ pressed }) => [
              styles.noticeButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.noticeButtonLabel}>View my requests</Text>
          </Pressable>
        </View>
      ) : null}

      <RequestForm
        error={unconfirmed ? null : createRequest.error}
        // An unconfirmed post keeps its notice and a disabled submit: it may
        // already exist, and posting again could duplicate it.
        onClearError={() => {
          if (!unconfirmed) {
            createRequest.reset();
          }
        }}
        onDirtyChange={guard.onDirtyChange}
        onSubmit={(input) =>
          createRequest.mutate(input, {
            onSuccess: (request) => {
              guard.allowLeave();
              router.replace(`/request/${request.id}`);
            },
            onError: (error) => {
              if (isUnconfirmedWriteError(error)) {
                void markRequestListsStale(queryClient);
              }
            },
          })
        }
        pending={createRequest.isPending}
        submitDisabled={unconfirmed}
        submitLabel="Post request"
      />

      <ConfirmDialog
        {...guard.dialog}
        confirmLabel="Discard"
        destructive
        message="Your changes won't be saved."
        title="Discard this request?"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    backgroundColor: colors.errorSurface,
    borderRadius: radii.sm,
    gap: spacing[12],
    marginHorizontal: spacing[16],
    marginTop: spacing[16],
    padding: spacing[12],
  },
  noticeButton: {
    alignSelf: 'flex-start',
    borderColor: colors.primaryDark,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[8],
  },
  noticeButtonLabel: {
    color: colors.primaryDark,
    ...typography.buttonSmall,
  },
  noticeText: {
    color: colors.errorText,
    ...typography.body,
  },
  pressed: {
    opacity: 0.7,
  },
  screen: {
    backgroundColor: colors.background,
    flex: 1,
  },
});
