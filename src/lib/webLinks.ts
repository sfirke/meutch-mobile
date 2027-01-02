import type { Href } from 'expo-router';

import { buildWebUrl } from '../config/env';
import { isUuid } from './parse';

/** `action` is a screen under the item, such as the borrow request form. */
export function buildItemHref(
  itemId: string,
  shareToken?: string,
  action?: 'request',
): Href {
  const query = shareToken
    ? `?share_token=${encodeURIComponent(shareToken)}`
    : '';

  return `/item/${itemId}${action ? `/${action}` : ''}${query}` as Href;
}

const SCREEN_BY_WEB_PATH: [pattern: RegExp, screen: string][] = [
  [/^\/share\/giveaway\/([^/]+)$/, '/item'],
  [/^\/share\/request\/([^/]+)$/, '/request'],
  [/^\/share\/circle\/([^/]+)$/, '/circle'],
  [/^\/item\/([^/]+)$/, '/item'],
  [/^\/requests\/([^/]+)\/detail$/, '/request'],
  [/^\/circles\/([^/]+)$/, '/circle'],
];

const SHARED_ITEM_PATH = /^\/share\/item\/([^/]+)$/;

// Scheme, host, path, query.
const URL_PARTS = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?/i;

function readShareToken(query: string | undefined): string | null {
  const match = /(?:^|&)share_token=([^&]+)/.exec(query ?? '');

  return match ? match[1] : null;
}

/** The app screen for a page on the website, or null if the app has none. */
function mapWebPath(path: string, query?: string): string | null {
  const trimmedPath = path.replace(/\/+$/, '');
  const sharedItem = SHARED_ITEM_PATH.exec(trimmedPath);

  if (sharedItem) {
    return `/item/shared?share_token=${sharedItem[1]}`;
  }

  for (const [pattern, screen] of SCREEN_BY_WEB_PATH) {
    const id = pattern.exec(trimmedPath)?.[1];

    if (id && isUuid(id)) {
      const token = screen === '/item' ? readShareToken(query) : null;

      return `${screen}/${id}${token ? `?share_token=${token}` : ''}`;
    }
  }

  return null;
}

/** For a link tapped inside the app: only this environment's own website. */
export function getScreenForWebUrl(url: string): string | null {
  const parts = URL_PARTS.exec(url);
  const site = URL_PARTS.exec(buildWebUrl('/'));

  if (!parts || !site || parts[2].toLowerCase() !== site[2].toLowerCase()) {
    return null;
  }

  return mapWebPath(parts[3], parts[4]);
}

/**
 * For a link the phone hands to the app: a website link it is registered for,
 * or the same path on the app's own scheme (`meutch://share/item/<token>`).
 */
export function getScreenForSystemUrl(url: string): string | null {
  const parts = URL_PARTS.exec(url);

  if (!parts) {
    const [path, query] = url.split('?');
    return mapWebPath(path, query);
  }

  const [, scheme, host, path, query] = parts;

  // A custom scheme has no host, so the first part of the path lands there.
  return /^https?$/i.test(scheme)
    ? mapWebPath(path, query)
    : mapWebPath(`/${host}${path}`, query);
}
