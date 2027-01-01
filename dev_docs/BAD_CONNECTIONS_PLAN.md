# Bad Connections Implementation Plan

**Goal:** Open promptly, show when information may be stale, recover on
reconnect, and never send a write later.

**Spec:** [BAD_CONNECTIONS_DESIGN.md](BAD_CONNECTIONS_DESIGN.md)

**Architecture:** The session client restores from storage without the network
and verifies separately. `src/query/connection.ts` holds the connection state,
fed by `expo-network` and by read results. One banner component renders through
each signed-in navigator's `screenLayout`.

**Constraints:** the only new dependency is `expo-network`; offline means type
`NONE`; offline shows after 2 seconds; sign-out waits at most 5 seconds; copy is
taken verbatim from the spec. Each task is test-first and ends in a commit.

## Review focus

- Several launch requests meet an expired access token: refresh once, and retry
  late arrivals with the new token.
- A slow launch check finishes after sign-out or another sign-in: change nothing.
- The network drops and returns within 2 seconds: no banner.
- A read fails while the phone is offline: no "Can't reach Meutch" on reconnect.
- A new screen opens while offline: the banner is there at once and is not
  announced again.

## Task 1: Launch and sign-out

Files: `src/lib/session.ts`, `src/session/SessionProvider.tsx`, and their tests.

- [ ] `restoreSession()` reads storage only and returns the stored user or null.
- [ ] `refreshUser()` is the launch check. It merges the user into the current
      session and throws `SessionRequiredError` if the sign-in changed meanwhile.
- [ ] A request rejected for an expired token that is no longer current retries
      with the current one. An old sign-in's 401 cannot clear a newer sign-in.
- [ ] Storage writes are queued in order.
- [ ] `logout()` shares one 5-second limit (`LOGOUT_TIMEOUT_MS`) across attempts.
- [ ] `SessionProvider` runs the check after restoring and reports only
      `SessionExpiredError`. A check landing mid-sign-out keeps `signing-out`.

## Task 2: Connection state and recovery

Files: `src/query/connection.ts` (new), `src/query/QueryProvider.tsx`,
`jest.setup.js`, `package.json`, and tests.

- [ ] `startConnectionMonitor(): () => void` feeds `onlineManager` on native,
      rechecks on foreground, and ignores an initial read older than an event.
- [ ] `useConnectionStatus(): 'online' | 'offline' | 'unreachable'`.
- [ ] `reportReadSuccess()`, `reportReadError(error)`, and `resetReadStatus()`,
      called from the query cache and on sign-out. An HTTP error counts as
      reachable; failures while offline are ignored.
- [ ] Queries and mutations use `networkMode: 'always'`; queries set
      `refetchOnReconnect: true`; no automatic retries while offline.

## Task 3: Banner

Files: `src/components/ConnectionBanner.tsx` (new), `app/_layout.tsx`, the seven
stack layouts, the tabs layout, and tests.

- [ ] `ConnectionBanner`, `ConnectionAnnouncer`, and `connectionScreenLayout`.
- [ ] The announcer sits once in the root navigator and speaks only when signed
      in, so stacked screens do not repeat it.

## Task 4: Unconfirmed messages

Files: `src/lib/errorCopy.ts`, `ThreadScreen.tsx`, `MessageComposer.tsx`,
`useReplyMutation.ts`, `useStartConversationMutation.ts`, and tests.

- [ ] `UNCONFIRMED_MESSAGE_COPY` replaces "try again" when
      `isUnconfirmedWriteError(error)`; the typed text stays.
- [ ] Those failures also mark messages stale, so the conversation can be checked.

## Task 5: Verify

- [ ] `npm run verify`, screenshots of the banner, and an independent review.
- [ ] Device checks from the spec, on new development builds.
