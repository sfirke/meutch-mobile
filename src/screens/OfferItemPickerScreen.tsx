import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';

import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { ItemCard } from '../components/ItemCard';
import { PagingFooter } from '../components/PagingFooter';
import { QueryStateView } from '../components/QueryStateView';
import { SearchField } from '../components/SearchField';
import { SegmentedControl } from '../components/SegmentedControl';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useScrollBottomPadding } from '../hooks/useScrollBottomPadding';
import type { ItemListPage, ItemSummary, MyItemKind } from '../lib/items';
import { itemKeys } from '../lib/queryKeys';
import { useMyItemsQuery } from '../query/useMyItemsQuery';
import { useRefreshOnFocus } from '../query/useRefreshOnFocus';
import { isRequestId } from '../query/useRequestDetailQuery';
import { colors, spacing, typography } from '../theme';

export const SEARCH_DEBOUNCE_MS = 350;

const TITLE = 'Offer an item';

type OfferKind = Extract<MyItemKind, 'lending' | 'active_giveaways'>;

const KIND_OPTIONS: { value: OfferKind; label: string }[] = [
  { value: 'lending', label: 'Lending' },
  { value: 'active_giveaways', label: 'Giving away' },
];

const EMPTY_TITLES: Record<OfferKind, string> = {
  lending: "You're not lending anything yet.",
  active_giveaways: "You're not giving anything away right now.",
};

const EMPTY_MESSAGES: Record<OfferKind, string> = {
  lending: 'Items you list for lending can be offered here.',
  active_giveaways: "Items you're giving away can be offered here.",
};

export type OfferItemPickerScreenProps = {
  /** Overridable so tests need not wait out the real debounce. */
  searchDebounceMs?: number;
};

function keyExtractor(item: ItemSummary): string {
  return item.id;
}

/**
 * A claimed giveaway is no longer viewable outside the handoff, so the web
 * picker hides it and the server refuses it. `active_giveaways` already
 * leaves them out; this guards against a row going stale mid-list.
 */
function isOfferable(item: ItemSummary): boolean {
  return !(item.is_giveaway && item.claim_status === 'claimed');
}

type OfferItemListProps = {
  requestId: string;
  searchDebounceMs: number;
};

function OfferItemList({ requestId, searchDebounceMs }: OfferItemListProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const paddingBottom = useScrollBottomPadding();
  const [kind, setKind] = useState<OfferKind>('lending');
  const [searchText, setSearchText] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const debouncedSearchText = useDebouncedValue(searchText, searchDebounceMs);
  const searchQuery = debouncedSearchText.trim();
  const isSearching = searchQuery !== '';

  const {
    error,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isPending: isItemsPending,
    isPlaceholderData,
    isRefetching,
    items: allItems,
    refetch,
  } = useMyItemsQuery({ kind, q: searchQuery });

  const items = useMemo(() => allItems.filter(isOfferable), [allItems]);

  const itemsKey = useMemo(
    () => itemKeys.mine({ kind, q: searchQuery }),
    [kind, searchQuery],
  );

  useRefreshOnFocus(itemsKey);

  const handleListItem = useCallback(() => {
    router.push('/item/new');
  }, [router]);

  const handleClearSearch = useCallback(() => {
    setSearchText('');
  }, []);

  const handlePressItem = useCallback(
    (item: ItemSummary) => {
      router.push(`/request/${requestId}/offer/${item.id}`);
    },
    [requestId, router],
  );

  const hasNextPageError = isError && allItems.length > 0 && hasNextPage;

  const handleEndReached = useCallback(() => {
    if (
      hasNextPage &&
      !isFetchingNextPage &&
      !isPlaceholderData &&
      !hasNextPageError
    ) {
      void fetchNextPage();
    }
  }, [
    fetchNextPage,
    hasNextPage,
    hasNextPageError,
    isFetchingNextPage,
    isPlaceholderData,
  ]);

  const handleRetryNextPage = useCallback(() => {
    void fetchNextPage();
  }, [fetchNextPage]);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    // `refetch()` re-requests every loaded page, so drop the tail first.
    queryClient.setQueryData<InfiniteData<ItemListPage>>(
      itemsKey,
      (current) =>
        current && {
          pages: current.pages.slice(0, 1),
          pageParams: current.pageParams.slice(0, 1),
        },
    );

    void refetch().finally(() => {
      setIsRefreshing(false);
    });
  }, [itemsKey, queryClient, refetch]);

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<ItemSummary>) => {
      // ItemCard is flex: 1, so a lone final card would span the whole row.
      const needsSpacer = items.length % 2 === 1 && index === items.length - 1;

      return (
        <>
          <ItemCard item={item} onPress={handlePressItem} />
          {needsSpacer ? <View style={styles.spacer} /> : null}
        </>
      );
    },
    [handlePressItem, items.length],
  );

  const renderEmpty = useCallback(() => {
    if (searchQuery) {
      return (
        <EmptyState
          actionLabel="Clear search"
          message="Try a different word, or clear the search to see everything again."
          onAction={handleClearSearch}
          title={`No items match “${searchQuery}”`}
        />
      );
    }

    return (
      <EmptyState
        actionLabel="List an item"
        message={EMPTY_MESSAGES[kind]}
        onAction={handleListItem}
        title={EMPTY_TITLES[kind]}
      />
    );
  }, [handleClearSearch, handleListItem, kind, searchQuery]);

  // A placeholder page that is itself empty is the *previous* query's answer,
  // so it must never be shown as this one's result.
  const isPending =
    isItemsPending || (isPlaceholderData && allItems.length === 0);

  return (
    <>
      <View style={styles.segmentRow}>
        <SegmentedControl
          accessibilityLabel="Item kind"
          onChange={setKind}
          options={KIND_OPTIONS}
          value={kind}
        />
      </View>

      <SearchField
        onChangeText={setSearchText}
        onClear={handleClearSearch}
        placeholder="Search my items"
        value={searchText}
      />

      {isPlaceholderData && allItems.length > 0 ? (
        <View
          accessibilityLabel={isSearching ? 'Searching' : 'Loading'}
          style={styles.searchingRow}
        >
          <ActivityIndicator color={colors.primaryDark} size="small" />
          <Text style={styles.searchingLabel}>
            {isSearching ? 'Searching...' : 'Loading...'}
          </Text>
        </View>
      ) : null}

      <View style={styles.body}>
        <QueryStateView
          error={error}
          isEmpty={items.length === 0 && !hasNextPage}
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
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            keyExtractor={keyExtractor}
            ListFooterComponent={
              <PagingFooter
                hasError={hasNextPageError}
                isFetchingNextPage={isFetchingNextPage}
                loadingLabel="Loading more items"
                onRetry={handleRetryNextPage}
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
            renderItem={renderItem}
            testID="offer-item-list"
          />
        </QueryStateView>
      </View>
    </>
  );
}

/** Step one of offering an item: pick which of your items to offer. */
export function OfferItemPickerScreen({
  searchDebounceMs = SEARCH_DEBOUNCE_MS,
}: OfferItemPickerScreenProps = {}) {
  const params = useLocalSearchParams<{ id: string }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: TITLE }} />

      {isRequestId(rawId) ? (
        <OfferItemList requestId={rawId} searchDebounceMs={searchDebounceMs} />
      ) : (
        <ErrorState
          message="It may have been deleted."
          title="This request is gone"
        />
      )}
    </View>
  );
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
  searchingLabel: {
    color: colors.secondary,
    ...typography.itemMeta,
  },
  searchingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing[8],
    paddingBottom: spacing[8],
    paddingHorizontal: spacing[16],
  },
  segmentRow: {
    paddingHorizontal: spacing[16],
    paddingTop: spacing[12],
  },
  spacer: {
    flex: 1,
  },
});
