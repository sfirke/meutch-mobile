# Meutch Mobile App Plan

This is the single roadmap for the mobile app: goals, scope, status, and what is left. Setup, environments, and testing rules live in [DEVELOPMENT.md](DEVELOPMENT.md).

## Goal

Build a single React Native app for Android and iOS that lets Meutch members do on their phone what they already do on the web app. The app uses the existing Meutch backend through its `/api/v1` API and stays in a repo separate from the Python backend (`sfirke/meutch`, expected at `../meutch`).

## Product Principles

1. Keep the architecture simple: one Expo-managed React Native app, not separate Android and iOS codebases.
2. Ship in narrow slices. Read flows first, then the write flows the API already supports, one area at a time.
3. Prefer mobile-native UX over web parity. Keep the same product rules, but redesign navigation and interaction for phones.
4. Develop Android-first. Keep iOS compatibility in code and dependency choices, but don't let iOS release requirements slow the first usable build.
5. Keep the repos separate. Share context through docs and the workspace file, not by coupling Git history.
6. The backend is the source of truth for behavior and data shapes. Link to its API schemas rather than restating them here.

## Stack

- Expo managed workflow, React Native, TypeScript
- Expo Router for navigation
- TanStack Query for server state
- Expo Secure Store for tokens, behind a small session layer
- EAS for builds, with development builds as the development loop

## Status

The app now covers what a member does on the website, apart from the [web-only features](#web-only-by-design). For how each part was built, see the merged PRs.

| Area | PRs | Status |
| --- | --- | --- |
| Scaffold, sign in and session | 1 to 3 | Merged |
| Feed, browse, item detail, messaging, circles, profiles | 4, 5, 5.6 | Merged |
| Android internal distribution | 6 | To do |
| Request detail | 7 | Merged |
| Filters and sorting | 8a to 8c | Merged |
| Starting conversations, inbox management | 9a, 9b | Merged |
| My items and my activity | 10 | Merged |
| Account and profile editing | 11 | Merged |
| Circle membership and admin | 12 | Merged |
| Item posting, editing and photos | 13a to 13c | Merged |
| Loans and extension requests | 14a, 14b | Merged |
| Giveaways | 15 | Merged |
| Request writes | 16 | Merged |
| Sign up and onboarding | 17 | Merged |
| Back button on iOS | [#48](https://github.com/sfirke/meutch-mobile/pull/48) | Merged |
| Category and tag browse | 18, [#49](https://github.com/sfirke/meutch-mobile/pull/49) | Merged |
| Share links | [#50](https://github.com/sfirke/meutch-mobile/pull/50) | Merged |
| Push notifications | [#53](https://github.com/sfirke/meutch-mobile/pull/53) | Merged, see [PUSH_NOTIFICATIONS.md](PUSH_NOTIFICATIONS.md) |
| Bad connections | [#55](https://github.com/sfirke/meutch-mobile/pull/55) | Merged, see [BAD_CONNECTIONS_DESIGN.md](BAD_CONNECTIONS_DESIGN.md) |

The numbers in the PRs column are this plan's own, except where they link to GitHub.

## Next

### Let share links open the app

1. Merge [meutch#661](https://github.com/sfirke/meutch/pull/661) and set `IOS_APP_ID` and `ANDROID_CERT_FINGERPRINTS` on the server. Then make a new build, with the Associated Domains capability turned on for the iOS app ID.
2. Tap a `https://meutch.com/share/...` link in another app, on iOS and Android, with the app installed and without it.

### PR 6: Android internal distribution

- produce an internal Android build from the `preview` EAS profile
- verify testers can install it and reach the staging API
- fix the launcher icon cropping ([#29](https://github.com/sfirke/meutch-mobile/issues/29))

### Later

- **Push notifications:** finish the credential [setup](PUSH_NOTIFICATIONS.md#setup).
- **Static pages and contact:** link to About, How it works, Terms, Privacy policy, and the Contact form on the web. The privacy policy link is required for store listings.
- **Store submission** and release automation. Sign up and in-app account deletion, which the stores require, are done.

## Open Follow-Ups

Backend:

- Someone who asks to borrow through a share link can't open the item without the link until the request is approved.
- `/items?sort=distance` for a member with no location returns rows in no defined order instead of falling back to date.
- Giveaways: `claimed_at` on item summary and detail; the recipient on `/me/items?kind=past_giveaways`; a way for the owner to message an interested member who has no conversation; `is_giveaway` and `claim_status` on a thread's item context, so the banner needs no item read.
- Requests: an optional `creation_token` on `POST /requests` and on respond, like item create, so a retry after a timeout can't post twice.
- Requests: expiry is checked against the server's `date.today()`; `datetime.now(UTC).date()` would match the stored UTC expiry.
- Requests: leaving `description` out of a PATCH clears it. The app always sends it.
- Circle recommendations: `join_label` ignores a pending request. The app uses `has_pending_join_request` instead.

App:

- The giveaway interest list's unread counts can lag for up to 30 seconds after reading a chat.
- The forgot-password screen says the link opens meutch.com, which is wrong on staging and local builds.
- API responses are validated by hand-written parsers; [#25](https://github.com/sfirke/meutch-mobile/issues/25) proposes zod.

Still to check on a device:

- item photos: library multi-select, camera, an iPhone HEIC photo, permission denial, dragging to reorder, and the crop screen
- profile and circle photos from the camera and library
- the location permission prompt and a denial, at sign up and in the profile
- password autofill, and the real confirmation and reset emails (staging sends no email)
- the Android date picker, including its minimum and maximum dates
- the [bad connection checks](BAD_CONNECTIONS_DESIGN.md#testing), on new development builds

## Web-Only By Design

- admin panel, regional circle settings, and the activity log admin view
- email digest management and unsubscribe pages, reached from email links
- reply by email, handled by the backend's inbound mail webhook
- the logged-out landing page and public share preview pages, which are for people without the app

The web app has no ratings, blocking or reporting, map view, message attachments, or signed-in password or email change, so those are not gaps.

## Risks And Mitigations

### Expo Go is limited

Mitigation: the app moved to development builds once it needed native modules Expo Go lacks. See [DEVELOPMENT.md](DEVELOPMENT.md).

### Staging holds a copy of production data

Mitigation: staging is isolated from production and sends no email, so QA can use it freely. If staging ever gains outbound email or a write path to production, the mobile team needs a different target. See [DEVELOPMENT.md](DEVELOPMENT.md).

### Mobile UX can drift from backend rules

Mitigation: use the API docs and schemas in the backend repo as the source of truth, and don't reimplement permission rules in the client; rely on server flags like `profile_viewable`.

## Success Criteria

The first tester release succeeds when a tester with the Android build can, without the web app, sign in and stay signed in, browse, message, borrow, lend, and manage their circles and profile.

Web parity succeeds when a member can do everything outside [Web-Only By Design](#web-only-by-design) from the app.
