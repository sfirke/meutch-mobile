import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { ItemCard } from '../components/ItemCard';
import { PagingFooter } from '../components/PagingFooter';
import { QueryStateView } from '../components/QueryStateView';
import { SegmentedControl } from '../components/SegmentedControl';
import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import type {
  ItemGroupKind,
  ItemGroupPage,
  ItemSummary,
  ItemTypeFilter,
} from '../lib/items';
import { isUuid } from '../lib/parse';
import { circleKeys, itemKeys } from '../lib/queryKeys';
import { useHasCirclesQuery } from '../query/useHasCirclesQuery';
import { useItemGroupQuery } from '../query/useItemGroupQuery';
import { useRefreshOnFocus } from '../query/useRefreshOnFocus';
import { colors, spacing, typography } from '../theme';

const TYPE_OPTIONS: { value: ItemTypeFilter; label: string }[] = [
  { value: 'both', label: 'All items' },
  { value: 'loans', label: 'Loans' },
  { value: 'giveaways', label: 'Giveaways' },
];

const TYPE_NOUNS: Record<ItemTypeFilter, string> = {
  both: 'items',
  loans: 'loans',
  giveaways: 'giveaways',
};

const COPY = {
  category: {
    fallbackTitle: 'Category',
    title: (name: string) => `Items in "${name}"`,
    empty: (noun: string, name: string) => `No ${noun} in "${name}" yet.`,
    missing: {
      title: 'This category is gone',
      message: 'It may have been renamed or removed.',
    },
  },
  tag: {
    fallbackTitle: 'Tag',
    title: (name: string) => `Items tagged "${name}"`,
    empty: (noun: string, name: string) => `No ${noun} have the tag "${name}".`,
    missing: {
      title: 'This tag is gone',
      message: 'It may have been removed.',
    },
  },
};

type ItemGroupScreenProps = {
  kind: ItemGroupKind;
};

function ItemGroupScreen({ kind }: ItemGroupScreenProps) {
  const copy = COPY[kind];
  const params = useLocalSearchParams<{ id: string }>();
  const id = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const router = useRouter();
  const queryClient = useQueryClient();
  const paddingBottom = useScrollBottomPadding();
  const [itemType, setItemType] = useState<ItemTypeFilter>('both');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const {
    error,
    fetchNextPage,
    groupName,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isPending: isItemsPending,
    isPlaceholderData,
    isRefetching,
    isSuccess,
    items,
    refetch,
  } = useItemGroupQuery({ kind, id, itemType });

  const groupKey = useMemo(
    () => itemKeys.group({ kind, id, itemType }),
    [id, itemType, kind],
  );

  useRefreshOnFocus(groupKey);

  // An empty page can also mean "you are in no circles"; ask only then.
  const needsCirclesCheck =
    isSuccess && !isPlaceholderData && items.length === 0;
  const circlesQuery = useHasCirclesQuery({ enabled: needsCirclesCheck });
  const hasNextPageError = isError && items.length > 0 && hasNextPage;
  // A placeholder page that is itself empty answered the previous item type.
  const isPending =
    isItemsPending ||
    (isPlaceholderData && items.length === 0) ||
    (needsCirclesCheck && circlesQuery.isPending);

  const handleEndReached = () => {
    if (
      hasNextPage &&
      !isFetchingNextPage &&
      !isPlaceholderData &&
      !hasNextPageError
    ) {
      void fetchNextPage();
    }
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    // `refetch()` re-requests every loaded page, so drop the tail first.
    queryClient.setQueryData<InfiniteData<ItemGroupPage>>(
      groupKey,
      (current) =>
        current && {
          pages: current.pages.slice(0, 1),
          pageParams: current.pageParams.slice(0, 1),
        },
    );
    // The circle probe stays fresh for minutes; a pull should re-ask it too,
    // in case the member joined a circle elsewhere.
    void queryClient.invalidateQueries({ queryKey: circleKeys.hasAny() });

    void refetch().finally(() => {
      setIsRefreshing(false);
    });
  };

  const renderEmpty = () =>
    circlesQuery.data === false ? (
      <EmptyState
        actionLabel="Find circles"
        message="Items on Meutch are shared inside circles. Once you belong to one, everything its members are sharing shows up here."
        onAction={() => router.navigate('/circles?view=discover')}
        title="Join a circle to see items"
      />
    ) : (
      <EmptyState
        message={copy.empty(TYPE_NOUNS[itemType], groupName ?? '')}
        title="Nothing here yet"
      />
    );

  if (!isUuid(id)) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: copy.fallbackTitle }} />
        <ErrorState {...copy.missing} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: groupName ? copy.title(groupName) : copy.fallbackTitle,
        }}
      />

      <View style={styles.segmentRow}>
        <SegmentedControl
          accessibilityLabel="Item type"
          onChange={setItemType}
          options={TYPE_OPTIONS}
          value={itemType}
        />
      </View>

      {isPlaceholderData && items.length > 0 ? (
        <View accessibilityLabel="Updating" style={styles.updatingRow}>
          <ActivityIndicator color={colors.primaryDark} size="small" />
          <Text style={styles.updatingLabel}>Updating...</Text>
        </View>
      ) : null}

      <View style={styles.body}>
        <QueryStateView
          error={error}
          errorOverrides={{ NOT_FOUND: { ...copy.missing, canRetry: false } }}
          isEmpty={items.length === 0}
          isPending={isPending}
          isRefreshing={isRefreshing}
          isRetrying={isRefetching}
          loadingLabel="Loading items"
          onRefresh={handleRefresh}
          onRetry={() => {
            void refetch();
          }}
          renderEmpty={renderEmpty}
        >
          <FlatList
            columnWrapperStyle={styles.columnWrapper}
            contentContainerStyle={[styles.listContent, { paddingBottom }]}
            data={items}
            keyExtractor={(item: ItemSummary) => item.id}
            ListFooterComponent={
              <PagingFooter
                hasError={hasNextPageError}
                isFetchingNextPage={isFetchingNextPage}
                loadingLabel="Loading more items"
                onRetry={() => {
                  void fetchNextPage();
                }}
              />
            }
            numColumns={2}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.5}
            refreshControl={
              <RefreshControl
                colors={[colors.primaryDark]}
                onRefresh={handleRefresh}
                refreshing={isRefreshing}
                tintColor={colors.primaryDark}
              />
            }
            renderItem={({ item, index }) => (
              <>
                <ItemCard
                  item={item}
                  onPress={() => router.push(`/item/${item.id}`)}
                  // On a category's own screen the chip would only reopen it.
                  onPressCategory={
                    kind === 'tag'
                      ? (category) => router.push(`/category/${category.id}`)
                      : undefined
                  }
                />
                {/* ItemCard is flex: 1, so a lone final card would span the row. */}
                {items.length % 2 === 1 && index === items.length - 1 ? (
                  <View style={styles.spacer} />
                ) : null}
              </>
            )}
            testID="item-group-list"
          />
        </QueryStateView>
      </View>
    </View>
  );
}

export function CategoryItemsScreen() {
  return <ItemGroupScreen kind="category" />;
}

export function TagItemsScreen() {
  return <ItemGroupScreen kind="tag" />;
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  columnWrapper: {
    gap: spacing[12],
  },
  container: {
    backgroundColor: colors.background,
    flex: 1,
  },
  listContent: {
    gap: spacing[12],
    paddingHorizontal: spacing[16],
  },
  segmentRow: {
    paddingBottom: spacing[12],
    paddingHorizontal: spacing[16],
    paddingTop: spacing[12],
  },
  spacer: {
    flex: 1,
  },
  updatingLabel: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  updatingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[8],
    paddingBottom: spacing[8],
    paddingHorizontal: spacing[16],
  },
});
