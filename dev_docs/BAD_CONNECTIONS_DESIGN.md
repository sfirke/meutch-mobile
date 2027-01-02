# Handling Bad Connections

Status: approved

## Goal

Before store release, the app should behave predictably on a slow or missing
connection: it opens promptly, says when information may be out of date,
recovers when the connection returns, and never loses typed text or sends
something later without the member knowing.

This is preventive work, not a fix for a reported problem.

**Non-goals:** reading saved data after a restart with no connection, queued
writes, background sync, and drafts that survive closing the app.

## Approaches

| Approach | Trade-off |
| --- | --- |
| **Online-only, handled gracefully (chosen)** | Small, and stores nothing new on the phone. Opening with no connection shows an offline message, not old content. |
| Also save viewed data for offline reading | More useful offline, but puts private messages and member details on disk, with expiry, sign-out wiping, and format changes to manage. Can be added later. |
| Full offline use with queued writes | Loans, giveaways, and requests depend on other members' actions, so a queued write can be wrong by the time it is sent. Most writes also have no duplicate protection on the server. |

## Behaviour

### 1. Launch

Today the splash screen stays up until `/auth/me` answers, up to 20 seconds on
a bad connection and longer if the token also needs refreshing.

- With a stored session, open the app at once and check the session in the
  background. With none, show sign-in, as now.
- If the server rejects the session, go to sign-in with the existing "session
  has expired" message. A network failure, timeout, or 5xx never signs anyone
  out.
- The check must not write back the session it started with. Another request may
  have rotated the tokens meanwhile, and replaying an old refresh token makes the
  backend revoke the session. Update only the user on the current session, and
  only if it still belongs to the same sign-in. Storage writes run in order.

### 2. Connection banner

A strip below the header on every signed-in screen, pushing content down:

```text
+--------------------------------------+
|  Inbox                            +  |
+--------------------------------------+
|  You're offline. Information may be  |
|  out of date.                        |
+--------------------------------------+
|  Conversation rows...                |
```

| State | When | Text |
| --- | --- | --- |
| Offline | The phone reports no network for 2 seconds | You're offline. Information may be out of date. |
| Unreachable | The latest read timed out or failed at the network level | Can't reach Meutch. Information may be out of date. |

Offline takes priority. Unreachable clears on the next successful read. The
banner is announced to screen readers, follows the style guide, and has no
buttons; screens keep their own retry and pull-to-refresh.

### 3. Recovery

- When the phone reconnects, refetch stale queries on screen, including any that
  failed with nothing to show. Keep the 30-second stale time to stay within the
  API rate limit.
- Reading a reply's body has its own 20-second limit. Without one, a connection
  lost partway through a reply would leave the screen loading forever.
- Recheck the network state when the app returns to the foreground.
- While the phone reports no network, skip automatic read retries so the offline
  message appears without a delay.

### 4. Writes

- Writes are attempted immediately and fail visibly. They are never paused and
  sent later.
- Typed text stays in place after a failure, as it does now.
- Thread replies and the item and request message box currently say "try again"
  after a timeout or dropped connection, though the message may have been sent.
  They will say: "We couldn't confirm your message was sent. Check the
  conversation before sending it again." New requests and offers already do this.

### 5. Sign-out

Sign-out waits for the server, up to 40 seconds if both attempts time out. Limit
the whole server step to 5 seconds, then clear the session on the phone
regardless. If the server was not reached, its tokens stay valid until they
expire; that is already true today.

## Implementation notes

- **Dependency:** `expo-network`, the version Expo SDK 57 expects. It adds the
  Android permissions `ACCESS_NETWORK_STATE` and `ACCESS_WIFI_STATE`, needs new
  development builds, and needs the `Approved-dependency-change` line in the PR.
- **Offline means network type `NONE`.** An unknown type counts as online, and
  being connected does not prove the internet is reachable. The network state
  drives the banner and refetching; it never blocks a request.
- **TanStack Query:** feed the network state to `onlineManager` on native. Set
  `networkMode: 'always'` for queries and mutations. The default would leave
  first loads on a spinner and hold writes to send later. With `'always'`,
  `refetchOnReconnect` turns off unless it is set to `true`.
- **Banner placement:** the navigators' `screenLayout` renders it below each
  header without changing safe-area handling. Nested navigators must not show it
  twice.
- No backend changes.

## Testing

Automated:

- launch opens before `/auth/me` answers; a rejected session signs out; network
  failures, timeouts, and 5xx do not
- a token refresh, sign-out, or new sign-in during the launch check is not
  overwritten
- each banner state appears, clears, and follows the priority above
- reconnecting refetches a failed first load, and a write that failed offline is
  not sent
- unconfirmed message copy, with the typed text kept
- sign-out finishes within its limit when the server never answers

On an Android and an iOS device: airplane mode at launch, mid-use, and while
sending; a throttled connection; Wi-Fi with no internet; and the message box with
the banner and keyboard both showing.

## Size

One pull request, in this order: launch and sign-out, connection state and
recovery, banner, message copy.
