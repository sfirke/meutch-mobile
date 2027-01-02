import { parsePushTarget, pushTargetHref } from '../push';

const ID = '0f2f0d1a-6e8b-4f0f-9c2f-1b9d2a3c4d5e';

describe('push targets', () => {
  test.each([
    [{ type: 'message', message_id: ID }, `/message/${ID}`],
    [{ type: 'loan', loan_id: ID }, `/loan/${ID}`],
    [{ type: 'circle', circle_id: ID }, `/circle/${ID}`],
  ])('opens the screen for %p', (data, href) => {
    const target = parsePushTarget(data);

    expect(target && pushTargetHref(target)).toBe(href);
  });

  test.each([
    [undefined],
    [{}],
    [{ type: 'message' }],
    [{ type: 'message', message_id: '../profile/delete-account' }],
    [{ type: 'message', loan_id: ID }],
    [{ type: 'url', url_id: ID }],
  ])('ignores %p', (data) => {
    expect(parsePushTarget(data)).toBeNull();
  });
});
