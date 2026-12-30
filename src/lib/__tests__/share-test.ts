import { Platform, Share } from 'react-native';

import type { ItemSummary } from '../items';
import type { RequestSummary } from '../requests';
import {
  buildLoanItemShare,
  getCircleShare,
  getGiveawayShare,
  getRequestShare,
  openShareSheet,
} from '../share';

jest.mock('../../config/env', () => ({
  buildWebUrl: (path: string) => `https://meutch.example.test${path}`,
}));

const NOW = new Date('2026-06-01T12:00:00Z');

const giveaway = {
  id: 'item-1',
  name: 'Lamp',
  is_giveaway: true,
  giveaway_visibility: 'public',
  claim_status: 'unclaimed',
  owner: { first_name: 'Ada' },
} as ItemSummary;

const request = {
  id: 'request-1',
  title: 'Ladder',
  visibility: 'public',
  status: 'open',
  expires_at: '2026-07-01T00:00:00+00:00',
} as RequestSummary;

describe('what can be shared', () => {
  test('a public, unclaimed giveaway', () => {
    expect(getGiveawayShare(giveaway)).toEqual({
      title: 'Lamp (Giveaway)',
      message: 'Giveaway on Meutch: Lamp',
      url: 'https://meutch.example.test/share/giveaway/item-1',
    });
    expect(
      getGiveawayShare({ ...giveaway, giveaway_visibility: 'default' }),
    ).toBeNull();
    expect(
      getGiveawayShare({ ...giveaway, claim_status: 'pending_pickup' }),
    ).toBeNull();
    expect(getGiveawayShare({ ...giveaway, is_giveaway: false })).toBeNull();
  });

  test('a public, open request', () => {
    expect(getRequestShare(request, NOW)?.url).toBe(
      'https://meutch.example.test/share/request/request-1',
    );
    expect(
      getRequestShare({ ...request, visibility: 'circles' }, NOW),
    ).toBeNull();
    expect(
      getRequestShare({ ...request, status: 'fulfilled' }, NOW),
    ).toBeNull();
    expect(
      getRequestShare(
        { ...request, expires_at: '2026-05-01T00:00:00+00:00' },
        NOW,
      ),
    ).toBeNull();
  });

  test('a circle that is not secret', () => {
    const circle = { id: 'circle-1', name: 'Oak Street' };

    expect(getCircleShare({ ...circle, circle_type: 'closed' })).toEqual({
      title: 'Oak Street Circle',
      message: 'Join the Oak Street circle on Meutch',
      url: 'https://meutch.example.test/share/circle/circle-1',
    });
    expect(getCircleShare({ ...circle, circle_type: 'secret' })).toBeNull();
    expect(getCircleShare({ ...circle, circle_type: null })).toBeNull();
  });
});

describe('openShareSheet', () => {
  const originalOS = Platform.OS;
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction });

  afterEach(() => {
    Platform.OS = originalOS;
    share.mockClear();
  });

  test('puts the link in the message only where there is no url field', async () => {
    const content = buildLoanItemShare(giveaway, 'https://x.test/1');

    Platform.OS = 'ios';
    await openShareSheet(content);
    Platform.OS = 'android';
    await openShareSheet(content);

    expect(share.mock.calls.map(([value]) => value)).toEqual([
      {
        title: 'Lamp',
        message: 'Ada shared an item on Meutch: Lamp',
        url: 'https://x.test/1',
      },
      {
        title: 'Lamp',
        message: 'Ada shared an item on Meutch: Lamp\nhttps://x.test/1',
      },
    ]);
  });
});
