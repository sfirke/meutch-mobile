import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorState } from '../components/ErrorState';
import { HeaderCancelButton } from '../components/HeaderCancelButton';
import { QueryStateView } from '../components/QueryStateView';
import { RequestForm, requestToFormValues } from '../components/RequestForm';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import type { ErrorCopyOverrides } from '../lib/errorCopy';
import {
  canEditRequest,
  isRequestOwner,
  type RequestSummary,
} from '../lib/requests';
import {
  isRequestId,
  useRequestDetailQuery,
} from '../query/useRequestDetailQuery';
import { useRequestWriteMutation } from '../query/useRequestWriteMutation';
import { useSession } from '../session/SessionProvider';
import { colors } from '../theme';

const TITLE = 'Edit request';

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
  NOT_FOUND: { ...MISSING_REQUEST_COPY, canRetry: false },
};

const NOT_OWNER_COPY = {
  title: "You can't edit this request",
  message: 'Only the person who posted this request can edit it.',
};

const NOT_EDITABLE_COPY = {
  title: "You can't edit this request",
  message: "Found requests can't be edited.",
};

type EditFormProps = {
  request: RequestSummary;
};

function EditForm({ request }: EditFormProps) {
  const router = useRouter();
  const updateRequest = useRequestWriteMutation(request.id);
  const guard = useDiscardGuard();
  // The form reads these once on mount, so pin them to the same snapshot.
  const [initialValues] = useState(() => requestToFormValues(request));

  return (
    <>
      <RequestForm
        error={updateRequest.error}
        initialValues={initialValues}
        onClearError={() => updateRequest.reset()}
        onDirtyChange={guard.onDirtyChange}
        onSubmit={(input) =>
          updateRequest.mutate(input, {
            onSuccess: () => {
              guard.allowLeave();
              router.back();
            },
          })
        }
        pending={updateRequest.isPending}
        submitLabel="Save"
      />

      <ConfirmDialog
        {...guard.dialog}
        confirmLabel="Discard"
        destructive
        message="Your changes won't be saved."
        title="Discard changes?"
      />
    </>
  );
}

export function EditRequestScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { user } = useSession();
  const { data, error, isPending, isFetching, refetch } =
    useRequestDetailQuery(rawId);

  if (!isRequestId(rawId)) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: TITLE }} />
        <ErrorState {...MISSING_REQUEST_COPY} />
      </View>
    );
  }

  const request = data?.request;
  const viewerId = user?.id;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: TITLE,
          headerLeft:
            Platform.OS === 'ios'
              ? () => <HeaderCancelButton onPress={() => router.back()} />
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
        {request ? (
          !isRequestOwner(request, viewerId) ? (
            <ErrorState {...NOT_OWNER_COPY} />
          ) : canEditRequest(request, viewerId) ? (
            <EditForm request={request} />
          ) : (
            <ErrorState {...NOT_EDITABLE_COPY} />
          )
        ) : null}
      </QueryStateView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.background,
    flex: 1,
  },
});
