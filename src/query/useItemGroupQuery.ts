import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import {
  fetchItemGroup,
  type ItemGroupPage,
  type ItemSummary,
} from '../lib/items';
import { isUuid } from '../lib/parse';
import { itemKeys, type ItemGroupFilters } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';

/** Infinite list of the items in one category or with one tag, de-duplicated. */
export function useItemGroupQuery(filters: ItemGroupFilters) {
  const { authenticatedApiFetch } = useSession();

  const query = useInfiniteQuery({
    queryKey: itemKeys.group(filters),
    queryFn: ({ pageParam, signal }) =>
      fetchItemGroup(authenticatedApiFetch, {
        ...filters,
        page: pageParam,
        signal,
      }),
    enabled: isUuid(filters.id),
    initialPageParam: 1,
    getNextPageParam: (lastPage: ItemGroupPage): number | undefined =>
      lastPage.pagination.has_next ? lastPage.pagination.page + 1 : undefined,
    // Keeps the previous list on screen while another item type loads.
    placeholderData: keepPreviousData,
  });

  // Offset paging over live data can repeat a row across pages.
  const items = new Map<string, ItemSummary>();

  for (const page of query.data?.pages ?? []) {
    for (const item of page.items) {
      if (!items.has(item.id)) {
        items.set(item.id, item);
      }
    }
  }

  return {
    ...query,
    groupName: query.data?.pages[0]?.group.name,
    items: [...items.values()],
  };
}
