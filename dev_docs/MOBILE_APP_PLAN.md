# Meutch Mobile App Plan

This is the single roadmap for the mobile app: goals, scope, backend status, and the PR sequence with checklists. Setup, environments, and testing rules live in [DEVELOPMENT.md](DEVELOPMENT.md).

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

## Backend Status

The `/api/v1` API already covers nearly the whole web app, including writes (`API_V1_WRITE_ENABLED` defaults to on):

- **Auth:** login, refresh, logout, `me`, register, forgot and reset password, resend confirmation
- **Reads:** feed, items, my items (`kind=lending|active_giveaways|past_giveaways`), my requests (`status=active|fulfilled`), circles, conversations and threads, loans (pending before approved, with `profile_viewable` on each party), profile, settings, categories, tags
- **Items:** create, edit, delete, image upload, reorder, and delete
- **Messaging:** start a conversation about an item or request, reply, mark read, archive and unarchive, bulk archive, bulk mark read, mark all read, mark unread, bulk unarchive
- **Requests:** create, edit, delete, respond with an item, fulfill
- **Loans:** request, approve, deny, cancel, owner cancel, complete, extend
- **Giveaways:** interest list, select or change recipient, release to all, confirm handoff, mark given away
- **Circles:** create, edit, join, cancel join request, leave, approve or reject join requests, remove member, add or remove admin
- **Profile:** view a member's profile, edit profile (name, about me, photo, links), settings, location, delete account

Backend additions the mobile roadmap still needs, each noted on the PR that depends on it:

| Addition | Needed by |
| --- | --- |
| list a circle's pending join requests ([meutch#637](https://github.com/sfirke/meutch/pull/637)) | PR 12 |
| `can_reply` on message threads and `is_system` on users ([meutch#654](https://github.com/sfirke/meutch/pull/654)); an optional `message` when rejecting a join request ([meutch#655](https://github.com/sfirke/meutch/pull/655)) | PR 12 follow-up |
| loan extension requests (borrower asks, owner approves or denies); built on the web, needs API routes and schema fields | PR 14b |
| `GET /categories/<id>/items`, `GET /tags/<id>/items` | PR 18 |
| share-token generation and `share_token` on item detail and loan requests | Later |
| reject selecting a giveaway recipient while one is pending pickup (a bug, see PR 15) | PR 15 follow-up |
| `claimed_at` on item summary and detail; the recipient on `/me/items?kind=past_giveaways` | PR 15 follow-up |
| a way for a giveaway owner to message an interested member with no conversation | PR 15 follow-up |
| `is_giveaway` and `claim_status` on a thread's item context | PR 15 follow-up |

## Release Milestones

- **MVP 1 (internal testers):** PRs 1 through 6. Sign in, stay signed in, browse the feed and items, read and reply to messages, see circles and member profiles, edit about me and settings, all from an installable Android build.
- **Web parity:** PRs 7 through 18. Everything a member does on the web, except the web-only features listed below.
- **Store release:** needs sign up, in-app account deletion, and a linked privacy policy before submission.

## PR Sequence

Status: PRs 1 through 5.6 and 7 through 15 are merged, except PR 6 (Android internal distribution), which is not. PR 16 is next. Later PR order is a proposal and can be reshuffled; each later PR lists what it needs from the backend.

### PR 1: Repo Foundation (merged)

- planning docs in `dev_docs/`, `.gitignore`, `.nvmrc`, workspace file linking the backend repo, README

### PR 2: Expo Scaffold And Tooling (merged)

- Expo TypeScript project, folder structure, environment configuration
- lint, format, typecheck, Jest with React Native Testing Library
- pre-commit hooks and pull-request CI running `npm run verify`

### PR 3: Auth And Session (merged)

- login, secure token storage, refresh-token rotation, logout, session restore on launch
- a token-injecting wrapper around `apiFetch`; callers never read tokens directly
- `eas.json` with `development`, `preview`, and `production` profiles

### PR 4: Feed, Browse, And Item Detail (merged)

- app shell navigation, feed, browse, item detail, loading, empty, and error states

### PR 5: Messaging, Circles, And Profile (merged)

- inbox and thread detail, with reply and mark read
- circles list, discovery, and detail, with join and cancel join request
- profile (about me, web links) and settings (vacation mode, digest frequency, radius)

### PR 5.6: Member Profiles (merged)

- backend: `GET /api/v1/users/<user_id>`, gated by profile access (self, admin, shared circle, shared conversation, or a pending join request to a circle the viewer administers). Return not-found on denial so the route does not confirm which IDs exist.
- return avatar, name, about me, web links, shared circles, and the access reason; like the web page, do not list the member's items or email
- backend: add a `profile_viewable` flag to nested user payloads (item owner, inbox and thread partners, message senders, circle members, and request and request-conversation users), computed with `viewable_profile_user_ids`, following the feed's existing `actor_profile_viewable`
- add a `user/[id]` route, reusing `Avatar` and `WebLinkRow`
- make the feed actor, item "Shared by", thread partner in the thread header, circle `MemberRow`, and request "Requested by" tappable when the payload marks them viewable; inbox rows and request-conversation rows stay whole-row taps to the thread
- loading, not-found, and error states

Circle join requesters are listed for admins since PR 12.

Verification: tapping a member's name or avatar on the feed, item detail, a thread header, or circle detail opens their profile, and members the viewer cannot see are not tappable.

### PR 6: Android Internal Distribution

- produce an internal Android build from the `preview` EAS profile
- verify testers can install it and reach the staging API

### PR 7: Request Detail (merged)

Requests reach members through the home feed, as on the web, so there is no separate request list.

- request detail (`GET /requests/<id>`), opened from feed request cards and from a thread's request context
- message the requester (`POST /messages` with `request_id`), which opens the thread
- the owner sees conversations about the request, each opening its thread
- offering an item, fulfill, edit, and delete pointed to the web until PR 16

### PR 8: Filters And Sorting

All supported by the API today; the app currently sends only a search term. Split into three mobile PRs. Decisions shared by all three:

- a filter sheet holds a draft and sends nothing until Apply is tapped, so one request per visit (the API allows 60 reads a minute)
- filter choices live in screen state and are not remembered across launches
- default values are never sent; list params go as repeated keys; query keys normalise so an omitted filter shares its cache entry with the explicit default
- distance options are disabled, with a hint to set a location on the website, when the profile has no location (the hint now points at the profile since PR 11)
- no new dependencies

#### PR 8a: Browse Filters And Sort

Branch `pr8a-browse-filters`, [PR #17](https://github.com/sfirke/meutch-mobile/pull/17).

- browse: item type (all, loans, giveaways), categories, the member's circles, sort by newest or closest (`ItemListQuerySchema`); "Closest first" is disabled without a location
- shared pieces reused by 8b and 8c: `FilterSheet` (title, scrolling body, Reset and Apply), `SelectList` (single or multi-select rows), `FilterToolbar` (Filters button with an active count, optional Sort button), `disabled` and `hint` options on `OptionSheet`, a `filter` icon
- data: `GET /categories`, all of the member's circles via `membership=mine` pages (50 a page, bounded by the reported page count), `categories`, `circles`, `item_type`, and `sort` on `GET /items`; the category and circle lists are requested only while the sheet is open and stay fresh for five minutes
- a filtered empty state with "Clear filters", shown after the existing no-circles check and before the search empty state; the "Searching..." row now reads "Updating..." since it also shows on filter and sort changes
- the sort picker reads the profile's `has_location`, so Browse now also requests `GET /me/profile` on mount

Verification: `npm run verify` (105 suites, 1065 tests). Browse was run on Expo web with stubbed API data and screenshotted with the sheet open and the sort picker open, with and without a location. Not yet checked against staging: the real `/items` paths with filters applied, and `sort=distance` for a member with a location.

#### PR 8b: Feed Filters

Branch `pr8b-feed-filters`, [PR #18](https://github.com/sfirke/meutch-mobile/pull/18), stacked on 8a.

- feed: all activity or my circles, distance, event types, show my own activity, show given-away giveaways (`FeedQuerySchema`); Apply is disabled with no type ticked; both switches start on, matching the backend defaults, so only `false` is ever sent for either
- distance: leaving it out means 20 miles for a member with a location, so 20 is unsent, "No distance limit" sends `distance=none`, and other choices send the number; every type ticked also counts as the default and sends no `types`
- without a location the distance rows are disabled and "No distance limit" shows ticked, since the server applies no distance for that member; the draft keeps the unsent default
- the Filters toolbar sits outside the list's loading, empty, and error states so it stays reachable; the feed query now keeps the previous list on screen while a new filter set loads, with an "Updating..." row
- not included: a circle picker on the feed

Verification: `npm run verify` (107 suites, 1102 tests). The feed was run on Expo web with stubbed API data and screenshotted with the sheet open, after applying "My circles", and with the distance rows disabled for a member without a location. Not yet checked against staging: the real `/feed` paths, in particular `distance=none` and a numeric distance for a member with a location, and the unsent default for a member without one.

#### PR 8c: Circle Discovery Radius

Branch `pr8c-circle-radius`, [PR #19](https://github.com/sfirke/meutch-mobile/pull/19), stacked on 8a.

- circle discovery: radius on the Discover tab only (Any distance, 5, 10, 25, 50, 100 miles, as on the web), starting on any distance (`CircleListQuerySchema`); any distance is unsent since `radius=none` is rejected, and the radius is never sent for `membership=mine`
- empty state "No circles within N miles" with "Search any distance"; a note that a radius hides circles with no location, shown only while a radius is set
- the picker is a plain `OptionSheet`, not a draft sheet, since there is one choice to make

Verification: `npm run verify` (107 suites, 1116 tests). Circles was run on Expo web with stubbed API data and screenshotted on Discover, with the picker open, after choosing 10 miles, and with the options disabled for a member without a location. Not yet checked against staging: the real `/circles?membership=discoverable&radius=N` path.

Backend follow-up, not part of these PRs: `/items?sort=distance` for a member with no location returns rows in no defined order instead of falling back to date.

### PR 9: Starting Conversations And Inbox Management

Split into two mobile PRs so the first half does not wait on the backend.

#### PR 9a: Message Owner And Links

- "Message owner" on item detail (`POST /messages` with `item_id`), shown to any viewer who is not the owner; the server decides availability and circle rules. On a giveaway, this is also how a member records interest, so the composer carries that hint and the item detail refetches after a send. Messaging a requester landed in PR 7, and its composer is now the shared `MessageComposer`.
- make URLs in messages, item descriptions, request text, circle descriptions, and bios tappable, matching the web app. `splitLinks` ports the backend's `linkify` rules (`http(s)://` and `www.` only, trailing punctuation trimmed); truncated previews stay plain.

#### PR 9b: Inbox Management

- archive and unarchive, bulk archive, bulk unarchive, bulk mark read, mark unread, mark all read, inbox sort (`newest`, `oldest`, `unread`, `name_asc`)
- long-press enters a selection mode with a bottom action bar (archive or unarchive, mark read, mark unread); sort and "Mark all read" sit in a toolbar under the Inbox/Archived switch. No swipe actions.
- one mutation hook patches the cached folder after each action and marks the other folders stale without refetching them, since the API allows 60 reads a minute
- mark unread flips only the latest message the member received in each conversation, as on the web; when fewer conversations were marked than selected, the app says that conversations with no received messages cannot be marked unread
- backend: `POST /conversations/bulk-mark-unread` (returns how many conversations were marked) and `POST /conversations/bulk-unarchive`

### PR 10: My Items And My Activity

- "My activity" group on the Profile tab with three rows: `/profile/items`, `/profile/loans`, `/profile/requests`
- My items: Lending, Giving away, and Given away segments (`GET /me/items?kind=`), search, the Browse grid, paging, pull-to-refresh
- My loans: Borrowing and Lending segments (`GET /me/loans?role=`), a "Requests" (pending) section above "On loan" (approved), paging, refresh on focus
- My requests: Active and Fulfilled segments (`GET /me/requests?status=`)
- loan detail at `/loan/<id>` (`GET /loans/<id>`): status banner with due line, item row, counterpart (tappable when `profile_viewable`), dates, "View conversation", and a role- and status-specific web-only note in place of actions
- shared `NavRow`, `SearchField`, `LoanRow`, `RequestRow`, and `src/lib/loans.ts`, whose label helpers `LoanBanner` now shares
- backend ([meutch#554](https://github.com/sfirke/meutch/pull/554), must merge first): the `kind` filter on `/me/items`, `GET /me/requests`, pending-before-approved ordering on `/me/loans`, and `profile_viewable` on its `owner` and `borrower`
- not included: loan history (completed, denied, canceled), and links to loan detail from the feed or a thread's `LoanBanner`; all write actions stay web-only until PRs 13 to 16

Verification: `npm run verify` (97 suites, 997 tests); backend targeted pytest (169 tests) and pre-commit. Against a local backend on the branch, a seeded member's responses matched the web profile's My Items and Loans & Requests tabs, and the app's parsers and label helpers ran over them. The UI itself was not run (no Android SDK, no Expo web), so screens are covered by Jest screen tests.

### PR 11: Account And Profile Editing

Branch `pr11-account-profile`, stacked on `pr13b-item-photos` (PR #16, itself on #15). [PR #22](https://github.com/sfirke/meutch-mobile/pull/22). No new dependencies.

- Account recovery: "Forgot password?" on sign in opens `/forgot-password`, which requests the reset email (`POST /auth/forgot-password`); the emailed link opens the meutch.com page where the member chooses a new password
- Unconfirmed accounts: a 403 `FORBIDDEN` at sign in shows a "Confirm your email" card with "Resend confirmation email" (`POST /auth/resend-confirmation`); the Profile tab has the same button beside the Unconfirmed chip; sign in moved to `SignInScreen`
- Edit profile (`/profile/edit`): photo (camera, library, remove; resized to 1600px JPEG like item photos), first and last name, About me (500 characters, counter past 450), up to five web links (platform sheet, custom name for "other", `https://` added to a schemeless URL); one Save sends only the changed fields, as JSON or as multipart when a new photo is included; a discard guard; if the backend reports `image_upload_failed`, the other changes are saved and the screen stays with the photo still pending; a 2xx reply the app cannot parse says the changes were saved
- Profile tab: About me is read-only, like links, and its empty-state prompt opens Edit profile. The inline About me editor, `useUpdateAboutMeMutation`, and `updateAboutMe` are gone, so the profile has one edit path, as on the website
- Location (`/profile/location`): "Use my current location" reads the device position with `expo-location` (foreground permission, balanced accuracy) and sends `location_method: "coordinates"`; an address form as the alternative, with a note that the address is geocoded once and not kept; privacy and once-per-day notes; an inline result per backend status (success, removed, rate_limited, geocoding_failed, geocoding_error, unexpected_error, all 200s); a 60 s timeout because geocoding is synchronous, after which the profile is refetched; "Remove location" behind a confirmation. On success the profile flags are merged and item, feed, and circle lists are marked stale
- Delete account (`/profile/delete-account`, from Settings → Account): the website's warning, an outstanding-loans notice counted from `GET /me/loans` for both roles, "View my loans", a typed `DELETE MY ACCOUNT`, a destructive dialog, then `DELETE /me`. The session is discarded locally and sign in shows "Your account has been deleted." A failed loans check shows Retry and does not block deletion
- Session: `discardSession`, `errorCode`, and `notice` on the session context; `authenticatedApiFetch` is typed as `ApiFetch` so timeouts pass through
- Shared: `FormTextField`, `WebLinksEditor`, `ProfilePhotoPicker`, a `warning` icon, `loanKeys.summary()`; picker permission strings now mention profile photos; the "set a location on the website" hints in Browse, the feed filter sheet, Circles, and the item form now point at the profile
- not included: signed-in password or email change, location by typed coordinates or map, email confirmation itself and sign up (PR 17), a loan list on the delete screen

Changes from the plan: password reset finishes on the web, so there is no in-app reset screen or deep link and `/auth/reset-password` is not called. Overdue loans count as outstanding, since every `approved` loan does and backend [meutch#564](https://github.com/sfirke/meutch/pull/564) changed the website's summary to match. The Delete account entry lives in Settings rather than on the Profile tab.

Known limits: removing a location is also blocked by the 24-hour limit and the API cannot say so in advance, so the screen reports it after the attempt. Other devices stay signed in after account deletion or a password reset (backend behaviour). A backend bug deletes the old profile image before a failed re-upload completes (`app/services/profile_service.py`); the app tells the member to retry.

Fixed during device testing: the profile photo is sent as an `expo-file-system` `File`, since Expo's fetch rejects React Native's `{ uri, name, type }` part ("Unsupported FormDataPart implementation"); and development builds append the underlying message to unclassified client-side errors, which otherwise read only "Please try again." (release builds keep the neutral copy).

Verification: `npm run verify` (145 suites, 1482 tests). Headless web screenshots of Profile (the new rows and the resend button beside the Unconfirmed chip), Edit profile prefilled with a photo and two links, Location with a location set, Delete account with the notice counting an overdue loan, and Settings with the Account section. Against a local backend on meutch#564 with curl: forgot-password and resend-confirmation returned 200 and logged an email (an unknown or already confirmed address logged none), the sixth request in an hour returned 429, and an unconfirmed login returned 403 `FORBIDDEN`; a JSON PATCH with one name field left the rest intact, two links came back in order, an "other" link without a name and six links returned 422 in the shapes the app reads; a multipart PATCH with a JSON `links` field and a JPEG stored the photo, a text file as the image returned 200 with `image_upload_failed: true` and the other changes saved, and `delete_image` cleared it; location returned `success` (0.7 s), then `rate_limited`, `geocoding_failed` for a nonsense address, and `removed` only outside the 24-hour window; an approved loan past its end date showed as overdue in `/me/loans` and counted on the web delete page; `DELETE /me` returned 200 and the same token then got 401 `TOKEN_REVOKED`. Not exercised: `geocoding_error`, `unexpected_error`, and the 503 `EMAIL_SEND_FAILED` path. Found in the backend and not addressed here: `DELETE /me` returns 500 for a member who owns an item with loan-request history or a giveaway with interest (the app shows the error in the dialog and keeps the session), and other devices' sessions survive deletion.

Needs a human: the camera and library avatar flow on a device, an iPhone HEIC photo, the keyboard over the links editor, and the real reset email end to end on staging or production (staging sends no email).

### PR 12: Circle Membership And Admin (merged)

Branch `pr12-circles`. Needs backend [meutch#637](https://github.com/sfirke/meutch/pull/637) for the join request list and `has_location`; without it the admin's join request section shows an error and the edit form omits the saved-location line.

- backend: `GET /circles/<id>/join-requests` (admins only, pending, oldest first, paged, requester with `profile_viewable`); `has_location` on circle detail; leaving as the last member no longer 500s when the circle has join request history
- leave a circle from circle detail, behind a confirmation whose copy covers the last member (the circle is deleted) and the only admin (the longest-standing member is promoted); the screen closes afterwards
- create (`/circle/new`, from "Create a circle" on My circles and the empty Discover state) and edit (`/circle/<id>/edit`, a header pen for admins): photo (camera or library, as profile photos), name, description, who can join (closed and secret disabled for a regional circle), and location (skip or keep, current device location, or an address geocoded once); a create whose address can't be found opens the circle with a notice, an edit stays on the form with one
- admin: join requests with Approve and Reject above the member list; a "…" on each other member opens Make admin or Remove admin and Remove from circle, each confirmed, with the server's message in the dialog
- shared: `usePhotoChoice` (the source sheet and permission notice, now also behind `ProfilePhotoPicker`), `src/lib/circleWrites.ts`, a `more` icon

Not included: entering coordinates by hand, regional circle settings (web-only), and removing a circle's location (the API has no way to).

Verification: `npm run verify` (160 suites, 1704 tests). Against a local backend on meutch#637: create with coordinates 201 with `has_location: true`; a duplicate name 409; two join requests listed oldest first with `profile_viewable: true`, the list 403 for a member; approve and reject 200, approving again 400; make and remove admin 200; a multipart edit with a JPEG stored the photo and `delete_image` removed it; an unfindable address 200 with `geocoding_failed: true` and the old location kept; a missing address field 422 per field; a member's edit and removal 403; removing a member 200; the last member's leave 200 and the circle then 404. Headless web screenshots of circle detail as an admin (join requests, member actions, the leave dialog), the edit form with the address fields, the create form, and My circles with "Create a circle".

Needs a human: the camera, library, and device-location flows on a device.

### PR 12 Follow-Up: Join Decisions From The Circle's Admins

Branch `join-decision-messages`. The backend now sends join decisions from a system account named "Meutch" on behalf of the circle's admins ([meutch#654](https://github.com/sfirke/meutch/pull/654)), and an admin can include a message when rejecting ([meutch#655](https://github.com/sfirke/meutch/pull/655)).

**Release order:** both backend PRs must be live before this ships. An older backend ignores the rejection message without an error, and still sends the decision under the admin's name. Builds from before this change can't load an inbox that holds a join decision, because they reject the system account's blank last name, so testers need the new build as soon as meutch#654 is live.

- thread: when `can_reply` is false, a short notice replaces the composer. A missing `can_reply` counts as true, so threads keep working on an older backend. The system account's `profile_viewable` is always false, so its name is not a link
- circle admin: one line above the join requests says the decision goes out without the admin's name. Reject opens a dialog with an optional message (500 characters); Approve stays a single tap with no message, as on the web
- shared: `ConfirmDialog` takes `children`, and avoids the keyboard when it has them
- inbox and thread: a user with `is_system` gets the square logo as its avatar and an "Automated message" label. A missing `is_system` counts as false

Any later automated message, such as a moderation notice, gets the same treatment through `can_reply` and `is_system`.

Needs a human: typing in the reject dialog on a device, to confirm the keyboard doesn't cover it.

### PR 13: Item Posting And Editing

Split into a backend PR and three mobile PRs: 13a (create, edit, delete with the text fields), 13b (photos), and 13c (a Create menu on every tab), the latter two stacked on 13a. Photos come from the library and the camera; reordering is hand-built drag and drop on the installed gesture-handler and reanimated, with no sortable library.

#### Backend ([meutch#557](https://github.com/sfirke/meutch/pull/557), must merge first)

- [x] `POST /items` accepts an optional `creation_token` (UUID): the first request returns 201, a replay of the same token returns 200 with the existing item, so a retry after a timeout cannot create a duplicate
- [x] `PATCH /items/<id>` accepts multipart `images`, `delete_image_ids`, and `image_order` (existing ids or `new-N`, consuming uploads in order) and applies everything in one transaction; capacity is checked before any upload; a JSON PATCH behaves as before
- [x] an unknown `category_id` is a 422 on `category_id` ("Choose a category.") instead of a server error
- [x] docs: `dev_docs/API_PR8s.md` (local only; the backend ignores `dev_docs/`) and `CHANGELOG.md`

#### PR 13a: Create, Edit, And Delete

- [x] Stage 1, foundations: `createItem`, `updateItem`, `deleteItem` in `src/lib/items.ts`; `fetchTags` with a day-long cached query (categories reuse PR 8a's `useCategoriesQuery`, sorted by name in `ItemForm`); `ConfirmDialog` (a `Modal`, since `Alert.alert` does nothing on web); `TagInput`; a scrollable `OptionSheet`; the 422 helpers moved out of Settings into `src/lib/validation.ts` and `FieldError`; `expo-crypto` for the creation token; `plus`, `pen`, `trash` icons and a `danger` colour
- [x] Stage 2: `useCreateItemMutation`, `useUpdateItemMutation`, `useDeleteItemMutation` (set the detail cache, mark item lists and the feed stale without refetching); `ItemForm` (name, description with counter, category sheet, tags, Lend / Give away, My circles / Public with a no-location hint)
- [x] Stage 3: `/item/new` and `/item/[id]/edit` screens with a leave-confirmation on a dirty form (`useDiscardGuard`, on `usePreventRemove`); Edit and Delete on item detail (delete shows the server's 409 in the dialog); a "+" header action and empty-state buttons on My items; My items and the feed refetch on focus so they pick up writes
- [x] Stage 4: assembled, screenshots, manual checks against a local backend, draft PR

Changes from the plan: the tags hook keeps a day-long `staleTime` but no `gcTime` override, which kept Jest alive; My items and the feed gained `useRefreshOnFocus`, which the plan had not called for but which the stale-without-refetch strategy needs since stack screens stay mounted; the backend's over-capacity and upload-failure errors are 400 `BAD_REQUEST`, not 422, and `describeError` already shows them verbatim.

Verification: `npm run verify` (112 suites, 1108 tests). Headless web screenshots of the new form, the give-away controls with the no-location hint, the category sheet, the edit form prefilled, the empty My items state with its button, the owner's Edit and Delete, and the delete dialog showing a 409. Against a local backend on meutch#557: create returned 201, a replay with the same token returned 200 with the same id and one item in My items, an edit with a type change, an unknown category returned 422 on `category_id`, delete returned 200 then 404, and deleting an item on loan returned the 409 message.

Changes from device QA: `useDiscardGuard` moved from a bare `beforeRemove` listener to `usePreventRemove`, because the native stack could not see the listener and an iOS swipe-back popped a dirty form anyway. The swipe stays enabled, so it raises the discard dialog after the previous screen shows briefly. Both forms gained a header Cancel button on iOS (`HeaderCancelButton`). Item detail and `ItemForm` add the bottom safe-area inset to their scroll padding (`useScrollBottomPadding`), which had left the last row inside the home indicator area.

Follow-ups, each its own PR:

- [ ] **Header back button on iOS:** iOS draws a back button only when the previous screen is in the same stack, so every screen opened into its own nested stack has none and can only be left by swiping: item, request, and loan detail, the message thread, circle detail, member profile, and the four profile sub-screens. Add one shared header button in the stack layouts.
- [ ] **Bottom safe-area padding:** apply `useScrollBottomPadding` to the request detail, circle detail, and member profile screens, which still end their scroll content with a fixed 24pt (loan detail got it in PR 14a).

#### PR 13b: Photos

- [x] Stage 5, foundations: per-request timeouts and `buildMultipartRequestInit` in `src/lib/api.ts`; `expo-image-picker` and `expo-image-manipulator`; pure reorder math; `FormData`-aware test utilities; `camera` and `photos` icons; copy for the backend's 413
- [x] Stage 6: `PhotoDraft` model, `preparePhoto` (resize to 1600px, JPEG, which also converts HEIC), `buildItemFormData`; `PhotoGrid` with cover badge, remove, count, add tile (camera or library), long-press drag to reorder, and "Move earlier" / "Move later" accessibility actions
- [x] Stage 7: photos wired into `ItemForm` and the screens; one multipart request per save, JSON when nothing about photos changed; assembled, screenshots, manual checks, draft PR stacked on 13a
- [x] Photo editing, matching the web form's crop editor: an edit button on each photo opens the native crop screen from `react-native-image-crop-picker` (free-form crop, zoom, rotate), wrapped in `src/lib/photoCropper.ts`. The result goes through `preparePhoto`. An edited photo is uploaded as a new image in the same position and an edited uploaded photo is deleted, as on the web. The module is native, so the app needs a development build ([DEVELOPMENT.md](DEVELOPMENT.md)); the web build hides the button. A hand-built editor on gesture-handler and reanimated was tried first and removed: it passed Jest and headless web checks but did not work on an iPhone.

Changes from the plan: `preparePhoto` lives in `src/lib/photoPicker.ts` beside the picker calls rather than in `itemPhotos.ts`, so the grid and the form-data code could be built in parallel; the drag commits through `scheduleOnRN` because `runOnJS` is deprecated in reanimated 4; `GestureHandlerRootView` now wraps the app root; the gesture-handler, worklets, and reanimated mocks are global in `jest.setup.js`.

Verification: `npm run verify` (128 suites, 1316 tests). Headless web screenshots of the form with its empty photo section and of the edit form prefilled with an existing photo (cover badge, remove, add tile, count). Against a local backend on meutch#557 with generated JPEGs: a multipart create with two photos returned 201 with both in order; a replay with the same token returned 200 with the existing item and no extra images; one PATCH that deleted one image, added one, and reordered returned the expected order; an over-capacity PATCH was rejected with the item untouched.

Needs a human: on a device, library multi-select, camera capture, an iPhone HEIC photo, permission denial, the drag feel, and the crop screen on both a new and an already-uploaded photo (nothing about it runs in Jest or a browser); confirmation that staging uploads go to a non-production bucket before any write testing against staging.

#### PR 13c: Create Menu

Stacked on 13a. The web app's nav bar gained a Create menu on every page ([meutch#546](https://github.com/sfirke/meutch/pull/546)); this mirrors it so listing an item is one tap from anywhere, not only from My items.

- [x] `CreateMenu`: a header "+" that opens an `OptionSheet` titled Create with one row, "List an item", pushing `/item/new`; the entries are a small array so "Create a request" is a one-line addition in PR 16
- [x] `OptionSheet` takes an optional `value` so it can act as an action menu with no selected row
- [x] `headerRight` on the tab group's `screenOptions` puts the menu on all five tabs; My items reuses it in place of its own "+". The pushed stacks do not get it, so the create and edit forms stay without it, as on the web

Verification: `npm run verify` (122 suites, 1229 tests). Headless web screenshots of the Feed and Browse headers with the "+", the open Create sheet, and My items.

### PR 14: Loans (merged)

Loan detail, My loans, item detail, and the thread banner are read-only in the app today; every loan action is a "do this on meutch.com" note. PR 14 makes them real actions. The seven classic actions (request, approve, deny, cancel, owner cancel, mark returned, extend) already have `/api/v1` endpoints. Loan extension requests are fully built on the web ([meutch#226](https://github.com/sfirke/meutch/issues/226)); only API routes and schema fields are missing, so the backend PR adds those and no migration.

Split into a backend PR and two mobile PRs: 14a (the classic actions) and 14b (extension requests), the latter stacked on 14a and blocked on the backend PR. Dates use `@react-native-community/datetimepicker`, a native module, with a plain `YYYY-MM-DD` input on web. In the thread, the loan banner only links to loan detail: no message cards and no actions in the thread.

#### Backend ([meutch#565](https://github.com/sfirke/meutch/pull/565), must merge before 14b)

- [x] `LoanExtensionRequestSchema` (id, status, previous and proposed end dates, message, created and responded at); a nullable `pending_extension_request` on loan list and detail reads and on the thread's `active_loan`, but not on item detail's `current_loan`, which non-participants can see; a nullable `loan_extension_request` on messages
- [x] `POST /loans/<id>/extension-requests` (201), `POST /loan-extension-requests/<id>/approve` and `/deny`, each returning `{loan, message}` through the existing service functions; the create payload rejects a past `proposed_end_date` and requires a 10 to 1000 character message
- [x] fixes found on the way: eager-load extension requests on loan reads, `profile_viewable` on mutation responses, and a past `start_date` on a new loan request is a 422 like the web form
- [x] tests, `CHANGELOG.md`

#### PR 14a: Loan Actions

- [x] Stage 1, foundations: the date picker dependency and its Jest mock; `DateField` (native picker, `YYYY-MM-DD` input on web); calendar-date helpers in `src/lib/dates.ts`; `LoanMutationResponse` and the write functions in `src/lib/loans.ts`; one cache helper for every loan mutation (invalidate loans, the item detail, item lists and the feed, and messages)
- [x] Stage 2: `useRequestLoanMutation`, `useLoanActionMutation` (approve, deny, cancel, owner cancel, complete), `useExtendLoanMutation`; `RequestLoanScreen` at `/item/[id]/request` and `ExtendLoanScreen` at `/loan/[id]/extend` on the full-screen form pattern from 13a
- [x] Stage 3: `LoanActions` on loan detail (borrower: cancel a pending request; owner: approve, deny, change dates on pending; mark returned, change due date, cancel loan on approved), each confirmed through `ConfirmDialog` with the server's message in the dialog; "Request to Borrow" enabled on item detail and the active borrower's note becomes a "View loan" link; the thread banner opens the loan
- [x] Stage 4: assembled, screenshots, manual checks against a local backend, draft PR ([#27](https://github.com/sfirke/meutch-mobile/pull/27))

Permission rules are not reimplemented in the client: the server's 403 and 409 messages show as returned.

Changes from the plan: the five bodyless actions share one `performLoanAction` and one `useLoanActionMutation` rather than a function and hook each; a second borrow request for the same item is a 400 (`BAD_REQUEST`), not a 409, and the app shows its message as it does for other write failures; loan 403s say why ("You are not authorized to extend this loan."), so the loan screens pass the server's message through `forbiddenMessageOverride` instead of the generic "You don't have permission" copy; the cache helper refetches only the loan and the item on screen and marks loan lists, item lists, the feed, and messages stale, so screens with `useRefreshOnFocus` refetch when next shown; loan detail also took the bottom safe-area padding from the 13a follow-up.

Verification: `npm run verify` (137 suites, 1411 tests). Headless web screenshots of loan detail as the borrower of a pending request with its cancel dialog, as the owner of a pending request (Approve, Deny, Change due date) with the deny dialog and the same dialog showing a 409, as the owner of an overdue approved loan (Mark returned, Change due date, Cancel loan) with the Mark returned dialog, and as the borrower of an approved loan (no actions yet); the request form; the change due date form; item detail with Request to Borrow enabled and with the borrower's View loan row; the thread banner. Against a local backend on meutch `main` with two seeded users: request 201, approve 200, owner extend 200 with `is_extension: true` (the borrower's extend 403), complete 200; request 201 then deny 200; request 201, a second request 400 "You already have a pending request for this item.", cancel 200; request, approve, then owner-cancel by the borrower 403 and by the owner 200; a 9-character message and an end date before the start date each 422 on their field.

Needs a human: the date picker is a native module, so a new development build is needed before device QA on iOS and Android; the web screenshots cover only the `YYYY-MM-DD` fallback input. On a device: the iOS spinner sheet and the Android dialog, their minimum dates, and the discard guard on swipe-back.

#### PR 14b: Extension Requests

Stacked on 14a; cannot merge until the backend PR does.

- [x] Stage 5: `LoanExtensionRequest` type and parser; `pending_extension_request` on loans and the thread's `active_loan`; `requestLoanExtension`, `approveLoanExtension`, `denyLoanExtension`; `useRequestExtensionMutation`, `useExtensionDecisionMutation`
- [x] Stage 6: `RequestExtensionScreen` at `/loan/[id]/request-extension` (proposed date no earlier than the later of the day after the current due date and today; a required 10 to 1000 character message); on approved loans the borrower sees "Ask for more time" or "You asked to extend to <date>", and the owner sees the proposed date, extra days, the borrower's note, and Approve / Deny, with "Change due date" hidden while a request is pending; the thread banner adds "More time requested until <date>"
- [x] Stage 7: assembled, screenshots, manual checks against a local backend on the backend branch, draft PR stacked on 14a ([#28](https://github.com/sfirke/meutch-mobile/pull/28))

Changes from the plan: a missing `pending_extension_request` or `loan_extension_request` key parses as `null`, so the branch runs against a backend without meutch#565 (the fields simply stay empty); `useExtensionDecisionMutation` takes no loan id, since the extension id is enough; the owner's panel shows the extra days relative to the current due date, and a request the owner has already overtaken by extending the loan gets the server's 409 in the approve dialog rather than a client-side rule; the extension type and parser live in `src/lib/loans.ts` and `messages.ts` imports them, a cycle that is harmless because neither module calls the other while loading.

Verification: `npm run verify` (140 suites, 1463 tests). Headless web screenshots of loan detail as the borrower of an approved loan with "Ask for more time" and, while a request is pending, the "You asked to extend to" note; the request form; the owner's extension panel with the proposed date, extra days, and the borrower's note, its deny dialog, and the same dialog showing a 409; the thread banner's "More time requested until" line. Against a local backend on meutch#565 with two seeded users: request extension 201 with the pending request in the response, a second request 409, the borrower's approve 403, the owner's approve 200 with the due date moved and no pending request, approving again 409; request then deny 200 with the due date unchanged; request, then the owner extending past it 200 with the request auto-approved so approving it afterwards is a 409; a past proposed date and a short message each 422 on their field, a date not after the due date 409; a past start date on a new loan request 422.

Needs a human: 14b cannot merge until meutch#565 does, and the branch is stacked on 14a. The date picker is a native module (added in 14a), so a new development build is needed before device QA on iOS and Android; the web screenshots cover only the `YYYY-MM-DD` fallback input.

### PR 15: Giveaways (merged)

Giveaways are read-only in the app today: item detail shows the owner an interest count and status banners, with no actions. Every route PR 15 needs is already in `/api/v1` (interest list, select or change recipient, release to all, confirm handoff, mark given away), so it is mobile-only. Buttons follow the server's `actions` and `claim_status`, and the server's 403, 409, and 400 messages show as returned.

- [x] Stage 1, foundations: `src/lib/giveaways.ts` (types, parsers, `fetchGiveawayInterests`, `selectRecipient`, `changeRecipient`, `performGiveawayAction`); `itemKeys.giveawayInterests`; one cache helper for every giveaway mutation (refetch the item detail and interest list, mark item lists, the feed, and messages stale)
- [x] Stage 2: `useGiveawayInterestsQuery`, `useRecipientMutation` (select or change), `useGiveawayActionMutation` (release to all, confirm handoff, mark given away); `GiveawayInterestsScreen` at `/item/[id]/interests` (pick a person, or let Meutch pick first, next, or at random); `GiveawayOwnerActions`
- [x] Stage 3: owner actions on item detail in place of the interest-count note; a giveaway banner in the thread, with "Give it to this person" for the owner of an unclaimed giveaway
- [x] Stage 4: assembled, independent review, screenshots, manual checks against a local backend, draft PR ([#35](https://github.com/sfirke/meutch-mobile/pull/35))

Changes from the plan: the pending-pickup recipient is named by the item's existing status banner ("Going to …"), so the owner actions don't repeat it; "Change recipient" shows only when someone else is still waiting (item detail's `interested_count` counts active interests only), since the server's change otherwise returns 409; "Mark handoff complete" asks for confirmation, which the web does not; the cache helper also writes the mutation's `item` into the detail cache, refetches open threads (selecting a recipient posts a message into the thread), and refreshes on a 400, 404, or 409 so stale buttons don't linger; the thread banner is skipped on threads with an active loan, since the thread payload has no giveaway flag and each banner costs an item read; each confirm guards against a double tap.

Verification: `npm run verify` (164 suites, 1754 tests). Headless web screenshots of item detail as the owner of an unclaimed giveaway with and without interest, pending pickup with and without someone else waiting, and claimed; the Mark as given away, Mark handoff complete, and Release to everyone dialogs, and the handoff dialog showing a 409; the interest list in select and change mode with a person picked (the current recipient shown as "Chosen now" and not selectable) and its confirm dialog; the thread banner as the owner with "Give it to this person" and its dialog, and as an interested member. Against a local backend on meutch `main` with seeded users: interest list 200 with `actions`; select first 200 with the "You've been selected" message in the recipient's thread; change next 200; change manual to the current recipient 409 "That recipient is currently selected."; release 200; select manual for someone who never asked 400 "You can only select someone who has asked about this giveaway."; select random then confirm handoff 200, again 409 "This giveaway is not pending pickup."; mark given away 200, again 409 "This giveaway is no longer available."; a non-owner on all six routes 403; manual without `user_id` 422; a claimed giveaway's detail 404 for anyone but the owner and recipient, which the thread banner treats as "show nothing".

Needs a human: device QA on iOS and Android (no native modules are added, so no new build is needed), including screen reader labels on the interest list and thread banner.

Follow-ups:
- Backend: `select_recipient` accepts an item already in `pending_pickup`, so a second select (for example from a thread banner that hasn't refreshed) leaves two interests `selected` and never tells the first person; it should be a 409 like the other state checks.
- API: `claimed_at` on item summary and detail; the recipient on `/me/items?kind=past_giveaways`; a way for the owner to message an interested member who has no conversation; giveaway state (`is_giveaway`, `claim_status`) on the thread's item context, so the banner needs no item read.
- App: the interest list's unread counts can lag for up to 30 seconds after reading a chat, since reading a thread doesn't mark the interest list stale.

### PR 16: Request Writes

Branch `claude/pensive-sagan-5lz3h5`. Mobile-only: every route was already in `/api/v1` (`app/api/v1/requests.py`). No new dependencies. Built by an orchestrating agent that delegated each stage to subagents and checked each stage before the next.

- [x] Stage 1, foundations: `createRequest`, `updateRequest`, `deleteRequest`, `fulfillRequest`, `fetchRespondDraft`, `respondToRequest` in `src/lib/requests.ts`, with `toRequestPayload` sending exactly the five schema fields (PATCH is a full replace and unknown keys are a 422); `canEditRequest`, `canFulfillRequest`, `canDeleteRequest`, `canOfferItem` decide which buttons show, and the server's 403, 409, and 400 messages show as returned; `addCalendarMonths` clamps like `relativedelta`, so the picker's six-month limit matches the server's; `maximumDate` on `DateField` (native only; the web input enforces neither limit); `src/query/requestCacheUpdates.ts`
- [x] Stage 2: `useRequestWriteMutation` (create or update), `useDeleteRequestMutation`, `useFulfillRequestMutation`, `useRespondDraftQuery`, `useRespondToRequestMutation`; `RequestForm` with the web form's labels, help text, and limits, defaulting to My circles when the profile has no location; `DisableOverlay` moved to its own component, shared with `ItemForm`
- [x] Stage 3: `/request/new` ("Need something?") and `/request/[id]/edit`; `RequestOwnerActions` on request detail (Edit, Mark as found, Delete, each confirmed); "Offer one of my items" opens `/request/[id]/offer` (Lending and Giving away from My items) and then `/request/[id]/offer/[itemId]`, which shows the server's suggested message, editable, with any seeking-mismatch or visibility-gap warning, and opens the thread on send; "Create a request" in the Create menu, which My requests now shows, and an empty-state button there; request detail refreshes on focus and pads for the home indicator; `webOnly.ts` removed
- [x] Stage 4: independent review, web screenshots, checks against a local backend, fixes, draft PR

Duplicate posts: request create and respond have no idempotency token on the server, unlike item create. The mutations never retry, and when a write's outcome is unknown (timeout, dropped connection, unreadable reply, or 5xx; `isUnconfirmedWriteError`) the screen says it may have gone through, disables the submit button, links to My requests or the inbox, and lets the member leave without a discard prompt.

Changes from the plan: the seeking choice reads Either, Loan, Giveaway, since the web's longer labels wrapped in three segments; visibility reads My circles and Public, as on the web; the expiry picker's limits use the UTC date, which matches the server and `isRequestExpired`; edit and offer show only while the status is `open` (the parser maps `deleted` and unknown statuses to `null`); a delete that returns 404 or 409 refetches the detail into its "gone" state; the offer picker also hides claimed giveaways, which the server's `active_giveaways` already leaves out.

Verification: `npm run verify` (179 suites, 2013 tests). Headless web screenshots with stubbed API data of the new form (default, a 422 on the expiry date, Public disabled without a location), the edit form, request detail as the owner of an open, expired, and found request, the Mark as found dialog, the delete dialog showing a 409, the Create menu with both rows, the empty My requests, request detail as a non-owner with "Offer one of my items", the offer picker, and the offer screen with both warnings. Against a local backend on meutch `main` with seeded users: create 201; public without a location 400; 422 for a past date, six months plus a day (exactly six months 201), an unknown key, and a blank title; full PATCH 200 and a title-only PATCH 422; respond draft 200 and respond 201 with the message in the owner's conversations; respond to your own request 400; fulfill 200, again 409, then PATCH 409 and respond 400 "This request is no longer open."; delete 200, then GET 404 and delete 409; another member's PATCH and DELETE 403.

Needs a human: device QA on iOS and Android (no native modules added, so no new build): the date picker's minimum and maximum, the keyboard over the description, and the discard guard on swipe-back.

Follow-ups:
- Backend: an optional `creation_token` on `POST /requests` and on respond, like item create, so a retry after a timeout cannot post twice.
- Backend: request expiry is validated against the server's `date.today()`; `datetime.now(UTC).date()` would match the stored UTC expiry.
- Backend: omitting `description` from a PATCH clears it; the app always sends it.
- App: the header "+" on the My items and My requests stacks sits close to the right edge on web; the tab layout sets a `headerRightContainerStyle` that those stacks lack.

### PR 17: Sign Up And Onboarding

Sign up with email confirmation, onboarding for members with no circles, and finding a secret circle by its ID. Needs backend [meutch#642](https://github.com/sfirke/meutch/pull/642), which must merge first: the app always sends `age_confirm`, which the current API rejects as an unknown field.

Decisions: email confirmation opens the web page (no backend confirm route, no deep links); the age confirmation is a required `age_confirm: true` on register with the web form's wording; a signed-in non-member can open a secret circle's detail by exact ID, as on the web, without seeing its members; sign up offers all three location methods (current device location, address, skip).

#### Backend ([meutch#642](https://github.com/sfirke/meutch/pull/642), must merge first)

- [x] `POST /auth/register` requires `age_confirm: true`; missing, null, or false is a 422 on the field with the web form's message, now a shared constant
- [x] `GET /circles/recommendations?limit=1..4` (default 4) returns `{recommendations: [{circle, join_label, activity_text}]}` from the web's onboarding helper, pinned regional circles first; never secret circles or circles already joined
- [x] `GET /circles/<id>` shows a secret circle to a signed-in non-member with `can_view_members: false`, no members, and their own pending request; `join-requests` stays 404 and secret circles stay out of every list
- [x] tests, `CHANGELOG.md`

#### Mobile

- [x] Stage 1, foundations: `src/lib/registration.ts` (payload per location method, 201 parser, 409 `email_status`) and `useRegisterMutation` on the bare fetch; `buildWebUrl` derived from the API base for the Terms link; `fetchCircleRecommendations`, `circleKeys.recommendations`, `useCircleRecommendationsQuery`; a secret circle reads "Request to join" for a non-member; `LocationMethodFields`, a controlled method picker, device button, and address fields shared with the location screen
- [x] Stage 2, screens: `SignUpScreen` at `/sign-up` (names, email, password with show and hide, location, the age box with a Terms link; client checks for blanks, password length, the unticked box, and an unlocated device; server field errors under their fields; 409 unconfirmed with resend, 409 confirmed with sign in and forgot password; "Check your email" with resend, Go to sign in with the email prefilled, and a hint to set a location later after skip or a failed geocode) and "Create an account" on sign in; after a fresh sign in a member with no circles lands on `/circles?view=discover`, others and a failed check on the Feed; Discover's "Recommended for you" (a featured card, then smaller ones, with activity text, the regional badge, and the server's join label), a "Set your location" hint, and "Have a circle ID?"; Browse's join button opens Discover; the Feed's join prompt with one suggestion; circle detail's 404 copy covers a mistyped ID, and a secret non-member sees "Join to see who's here"
- [x] Stage 3: assembled, independent review, screenshots, an end-to-end run against a local backend, draft PR ([#38](https://github.com/sfirke/meutch-mobile/pull/38))

Changes from the plan: the landing decision treats a status that turns signed-in while the auth layout is on screen as a fresh sign in, since the root navigator renders nothing during a restore, and seeds the has-circles cache with its answer; joining an open circle from a recommendation opens its detail (the card would vanish from the refreshed list), and "Request to join" opens detail with the message box already open; recommendations fail quietly so the rest of Discover still works; a malformed 201 on sign up is shown as unreadable rather than inviting a retry, since the account already exists; the review's fixes: leaving your last circle refreshes the has-circles check so the Feed prompt appears, a failed re-locate keeps the coordinates already found, a recommendation with a pending request says "Request pending", the check-your-email copy no longer names meutch.com, and the current-location option in the sign-up picker reads "Locate me" so the three options fit on a phone.

Verification: `npm run verify` (175 suites, 1953 tests). Backend `tests/unit` 946 passed and `tests/integration` 1082 passed. Headless web screenshots (stubbed API) of the sign-up form empty, with client errors, with server field errors, both 409 cards, and "Check your email"; Discover with recommendations and the location hint; the circle ID sheet with an error; a secret circle as a non-member; the Feed's join prompt. Against a local backend on meutch#642 with seeded data: sign up with current location (201, `coordinates` sent), address (201, `geocoding_failed` true since the sandbox reaches no geocoder, with the matching hint), and skip (201); a duplicate unconfirmed email showed its card and a duplicate confirmed email showed sign in and forgot password; an implausible first name showed the server's message on the field; a short password and an unticked box made no request; resend reached the server (503 locally because no mail service is configured, shown as an error). Accounts were confirmed through the logged confirmation links (the web page's GET then POST). Signing in landed on Discover with a nearby regional circle pinned first; joining it opened its detail as a member; a closed circle's request was sent with a message; a secret circle's ID typed in upper case with spaces opened it without members, and its request was sent; the Feed showed the join prompt; signing in again with a circle landed on the Feed.

Needs a human: meutch#642 must merge before this PR. On a device: the keyboard over the long sign-up form, the device location permission prompt and a denial, password autofill and saving a new password, and the real confirmation email end to end (staging sends no email). No native modules are added, so no new build is needed.

Follow-ups:
- Backend: the recommendation `join_label` ignores a pending request (the app now shows "Request pending" from `has_pending_join_request`).
- App: Expo web needs `react-native-web` and a web session store to run from the repo; screenshots in this PR used a scratch copy with both.
- App: the forgot-password screen also says the link opens meutch.com, which is wrong on staging and local builds.
- Docs: the README's "Still on meutch.com" line predates PRs 12 and 14.

### PR 18: Category And Tag Browse

Deferred to last: it needs two new backend endpoints.

- backend: `GET /api/v1/categories/<category_id>/items` and `GET /api/v1/tags/<tag_id>/items`, reusing the `build_category_items_pagination` and `build_tag_items_pagination` helpers in `app/utils/item_queries.py` that back the web app's `/category/<id>` and `/tag/<id>` pages. Today `/categories` and `/tags` only return flat lists, and `/items` filters by category but not by tag.
- make the category chip on item cards and item detail, and each tag chip on item detail, tappable
- add `category/[id]` and `tag/[id]` routes with a paginated item list, reusing the item-card and pagination patterns from browse
- support the loans / giveaways / both filter the web pages offer (`item_type`)
- loading, empty, and error states

Verification: tapping a category or tag chip anywhere opens a paginated list of its items.

### Later

- **Share links:** native share sheet for public giveaway, request, and circle URLs (no API needed). Owner-generated 30-day share links for loan items need backend work (token generation, `share_token` on item detail and loan requests) and deep-link handling.
- **Push notifications:** replacing the emails the web sends, such as message notifications and loan due-soon and overdue reminders.
- **Static pages and contact:** link to About, How it works, Terms, Privacy policy, and the Contact form on the web. The privacy policy link is required for store listings.
- **Store submission** and release automation.

## Web-Only By Design

- admin panel, regional circle settings, and the activity log admin view
- email digest management and unsubscribe pages, reached from email links
- reply by email, handled by the backend's inbound mail webhook
- the logged-out landing page and public share preview pages, which are for people without the app

The web app has no ratings, blocking or reporting, map view, message attachments, or signed-in password or email change, so those are not gaps.

## Risks And Mitigations

### Backend additions gate some PRs

Mitigation: each PR lists the backend change it needs. Land the change in `meutch` first or in parallel, rather than building screens against a placeholder.

### Expo Go is limited

Mitigation: the app moved to development builds once it needed native modules Expo Go lacks. See [DEVELOPMENT.md](DEVELOPMENT.md).

### Staging holds a copy of production data

Mitigation: staging is isolated from production and sends no email, so QA can use it freely. If staging ever gains outbound email or a write path to production, the mobile team needs a different target. See [DEVELOPMENT.md](DEVELOPMENT.md).

### Mobile UX can drift from backend rules

Mitigation: use the API docs and schemas in the backend repo as the source of truth, and don't reimplement permission rules in the client; rely on server flags like `profile_viewable`.

## Success Criteria

MVP 1 succeeds when a tester with the Android build can, without the web app:

- sign in and stay signed in across restarts
- browse the feed and items
- read and reply to messages
- see circles and the profiles of members they share them with
- update about me and settings

Web parity succeeds when a member can do everything outside [Web-Only By Design](#web-only-by-design) from the app.
