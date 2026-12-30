import {
  buildItemHref,
  getScreenForSystemUrl,
  getScreenForWebUrl,
} from '../webLinks';

jest.mock('../../config/env', () => ({
  buildWebUrl: (path: string) => `https://meutch.example.test${path}`,
}));

const ID = 'b2222222-2222-4222-8222-222222222222';
const SITE = 'https://meutch.example.test';

describe('getScreenForWebUrl', () => {
  test.each([
    [`/share/item/abc.DEF-1_2`, '/item/shared?share_token=abc.DEF-1_2'],
    [`/share/giveaway/${ID}`, `/item/${ID}`],
    [`/share/request/${ID}`, `/request/${ID}`],
    [`/share/circle/${ID}`, `/circle/${ID}`],
    [`/item/${ID}`, `/item/${ID}`],
    [`/item/${ID}?share_token=abc.1`, `/item/${ID}?share_token=abc.1`],
    [`/requests/${ID}/detail`, `/request/${ID}`],
    [`/circles/${ID}/`, `/circle/${ID}`],
    [`/circles/${ID}#members`, `/circle/${ID}`],
  ])('opens %s in the app', (path, screen) => {
    expect(getScreenForWebUrl(`${SITE}${path}`)).toBe(screen);
  });

  test.each([
    `${SITE}/`,
    `${SITE}/about`,
    `${SITE}/item/not-an-id`,
    `${SITE}/item/${ID}/edit`,
    `${SITE}/circles/new`,
    `https://elsewhere.example.test/item/${ID}`,
    `https://meutch.example.test.evil.test/item/${ID}`,
    `https://meutch.example.test@evil.test/item/${ID}`,
  ])('leaves %s to the browser', (url) => {
    expect(getScreenForWebUrl(url)).toBeNull();
  });
});

describe('getScreenForSystemUrl', () => {
  test.each([
    'https://meutch.com/share/item/abc.1',
    'meutch://share/item/abc.1',
    '/share/item/abc.1',
  ])('opens %s as a shared item', (url) => {
    expect(getScreenForSystemUrl(url)).toBe('/item/shared?share_token=abc.1');
  });

  test.each([
    'meutch://',
    `meutch://loan/${ID}`,
    'meutch://expo-development-client/?url=http%3A%2F%2F10.0.0.2%3A8081',
  ])('leaves %s alone', (url) => {
    expect(getScreenForSystemUrl(url)).toBeNull();
  });
});

test('buildItemHref carries the share token to item screens', () => {
  expect(buildItemHref(ID)).toBe(`/item/${ID}`);
  expect(buildItemHref(ID, 'a.b', 'request')).toBe(
    `/item/${ID}/request?share_token=a.b`,
  );
});
