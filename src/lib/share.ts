import { Platform, Share } from 'react-native';

import { buildWebUrl } from '../config/env';
import type { CircleDetail } from './circles';
import type { ItemSummary } from './items';
import { isRequestExpired, type RequestSummary } from './requests';

export type ShareContent = {
  title: string;
  message: string;
  url: string;
};

/** Opens the phone's share sheet. Closing it without sharing is not an error. */
export async function openShareSheet({
  title,
  message,
  url,
}: ShareContent): Promise<void> {
  // Android's sheet has no url field, so the link goes in the message there.
  await Share.share(
    Platform.OS === 'android'
      ? { title, message: `${message}\n${url}` }
      : { title, message, url },
    { subject: title },
  );
}

// The rules for what has a public page, and the wording, are the website's.

export function getGiveawayShare(item: ItemSummary): ShareContent | null {
  if (
    !item.is_giveaway ||
    item.giveaway_visibility !== 'public' ||
    item.claim_status !== 'unclaimed'
  ) {
    return null;
  }

  return {
    title: `${item.name} (Giveaway)`,
    message: `Giveaway on Meutch: ${item.name}`,
    url: buildWebUrl(`/share/giveaway/${item.id}`),
  };
}

export function getRequestShare(
  request: RequestSummary,
  now: Date,
): ShareContent | null {
  if (
    request.visibility !== 'public' ||
    request.status !== 'open' ||
    isRequestExpired(request, now)
  ) {
    return null;
  }

  return {
    title: `${request.title} (Request)`,
    message: `Request on Meutch: ${request.title}`,
    url: buildWebUrl(`/share/request/${request.id}`),
  };
}

export function getCircleShare(
  circle: Pick<CircleDetail, 'id' | 'name' | 'circle_type'>,
): ShareContent | null {
  // An unknown type parses as null; don't offer a link that may not open.
  if (circle.circle_type !== 'open' && circle.circle_type !== 'closed') {
    return null;
  }

  return {
    title: `${circle.name} Circle`,
    message: `Join the ${circle.name} circle on Meutch`,
    url: buildWebUrl(`/share/circle/${circle.id}`),
  };
}

/** `url` comes from the server, which signs a link that lasts 30 days. */
export function buildLoanItemShare(
  item: ItemSummary,
  url: string,
): ShareContent {
  return {
    title: item.name,
    message: item.owner
      ? `${item.owner.first_name} shared an item on Meutch: ${item.name}`
      : item.name,
    url,
  };
}
