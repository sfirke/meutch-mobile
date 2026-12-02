import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { CircleForm } from '../components/CircleForm';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorState } from '../components/ErrorState';
import { HeaderCancelButton } from '../components/HeaderCancelButton';
import { QueryStateView } from '../components/QueryStateView';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import type { CircleDetail } from '../lib/circles';
import { GEOCODING_FAILED_NOTICE } from '../lib/circleWrites';
import type { ErrorCopyOverrides } from '../lib/errorCopy';
import { isUuid } from '../lib/parse';
import { useCircleDetailQuery } from '../query/useCircleDetailQuery';
import { useCircleWriteMutation } from '../query/useCircleWriteMutation';
import { colors } from '../theme';

const EDIT_GEOCODING_FAILED =
  "Your other changes were saved, but we couldn't find that address. Check it and try again, or use your current location.";

const MISSING_CIRCLE_COPY = {
  title: "This circle isn't available",
  message: 'It may have been deleted, or the link may be out of date.',
};

const ERROR_OVERRIDES: ErrorCopyOverrides = {
  NOT_FOUND: { ...MISSING_CIRCLE_COPY, canRetry: false },
};

const NOT_ADMIN_COPY = {
  title: "You can't edit this circle",
  message: 'Only circle admins can edit circle details.',
};

function CancelHeader({ title }: { title: string }) {
  const router = useRouter();

  return (
    <Stack.Screen
      options={{
        title,
        // iOS draws no back button for the first screen of a nested stack.
        headerLeft:
          Platform.OS === 'ios'
            ? () => <HeaderCancelButton onPress={() => router.back()} />
            : undefined,
      }}
    />
  );
}

function DiscardDialog({
  guard,
}: {
  guard: ReturnType<typeof useDiscardGuard>;
}) {
  return (
    <ConfirmDialog
      {...guard.dialog}
      confirmLabel="Discard"
      destructive
      message="Your changes won't be saved."
      title="Discard changes?"
    />
  );
}

export function NewCircleScreen() {
  const router = useRouter();
  const write = useCircleWriteMutation();
  const guard = useDiscardGuard();

  return (
    <View style={styles.screen}>
      <CancelHeader title="Create a circle" />
      <CircleForm
        error={write.error}
        onClearError={() => write.reset()}
        onDirtyChange={guard.onDirtyChange}
        onSubmit={(input) =>
          write.mutate(input, {
            onSuccess: ({ circle, geocoding_failed }) => {
              guard.allowLeave();
              router.replace(
                geocoding_failed
                  ? `/circle/${circle.id}?notice=${GEOCODING_FAILED_NOTICE}`
                  : `/circle/${circle.id}`,
              );
            },
          })
        }
        pending={write.isPending}
        submitLabel="Create circle"
      />
      <DiscardDialog guard={guard} />
    </View>
  );
}

function EditForm({ circle }: { circle: CircleDetail }) {
  const router = useRouter();
  const write = useCircleWriteMutation(circle.id);
  const guard = useDiscardGuard();
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <>
      <CircleForm
        circle={circle}
        error={write.error}
        notice={notice}
        onClearError={() => {
          setNotice(null);
          write.reset();
        }}
        onDirtyChange={guard.onDirtyChange}
        onSubmit={(input) =>
          write.mutate(input, {
            onSuccess: ({ geocoding_failed }) => {
              if (geocoding_failed) {
                // Everything else saved; the address stays for another try.
                setNotice(EDIT_GEOCODING_FAILED);
                return;
              }
              guard.allowLeave();
              router.back();
            },
          })
        }
        pending={write.isPending}
        submitLabel="Save changes"
      />
      <DiscardDialog guard={guard} />
    </>
  );
}

export function EditCircleScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { circle, error, isPending, isFetching, refetch } =
    useCircleDetailQuery(rawId);

  if (!isUuid(rawId)) {
    return (
      <View style={styles.screen}>
        <CancelHeader title="Edit circle" />
        <ErrorState {...MISSING_CIRCLE_COPY} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <CancelHeader title="Edit circle" />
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
          circle.is_admin ? (
            <EditForm circle={circle} />
          ) : (
            <ErrorState {...NOT_ADMIN_COPY} />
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
