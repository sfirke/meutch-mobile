import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ErrorState } from '../components/ErrorState';
import { QueryStateView } from '../components/QueryStateView';
import { buildItemHref } from '../lib/webLinks';
import { useSharedItemQuery } from '../query/useSharedItemQuery';
import { colors } from '../theme';

const EXPIRED_COPY = {
  title: "This link doesn't work anymore",
  message:
    'Links to an item last 30 days. Ask the person who sent it for a new one.',
};

/** Opens a share link: finds its item, then hands over to item detail. */
export function SharedItemScreen() {
  const params = useLocalSearchParams<{ share_token?: string }>();
  const token = Array.isArray(params.share_token)
    ? params.share_token[0]
    : params.share_token;
  const { data, error, isFetching, isPending, refetch } =
    useSharedItemQuery(token);

  if (data) {
    return <Redirect href={buildItemHref(data.itemId, data.shareToken)} />;
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Item' }} />
      {token ? (
        <QueryStateView
          error={error}
          errorOverrides={{ NOT_FOUND: { ...EXPIRED_COPY, canRetry: false } }}
          isEmpty
          isPending={isPending}
          isRetrying={isFetching}
          loadingLabel="Loading item"
          onRetry={() => {
            void refetch();
          }}
        >
          {null}
        </QueryStateView>
      ) : (
        <ErrorState {...EXPIRED_COPY} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.background,
    flex: 1,
  },
});
