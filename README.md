# Meutch Mobile

React Native mobile client for the Meutch sharing platform.

## Status

The app does nearly everything a member can do on meutch.com. The exceptions are listed in the [plan](dev_docs/MOBILE_APP_PLAN.md#web-only-by-design).

- Feed and Browse with search, filters, and sorting; items by category and tag; item detail
- Sharing giveaways, requests, circles and items, and opening Meutch links in the app
- Messaging, with inbox management (archive, read state, bulk actions)
- Circles: browse, join, create, edit and administer, recommendations for new members, and open a circle by ID
- Requests, loans, and "My activity" (items, loans, requests)
- Item posting and editing, with photos
- Profile editing (photo, name, links, location) and member profiles
- Sign up, account recovery (forgot password, resend confirmation), and account deletion

The session layer uses secure JWT persistence via Expo Secure Store, login/refresh/logout/restore against `/api/v1/auth`, and a token-injecting fetch wrapper so components never read tokens directly. See [Auth Flow](#auth-flow).

## Project Layout

```text
app/                      routes only — every file here becomes a route, so no tests or helpers
  +native-intent.tsx      maps links from outside the app to screens
  _layout.tsx             providers + splash hold
  (auth)/sign-in.tsx      /sign-in
  (auth)/forgot-password.tsx  /forgot-password
  (tabs)/index.tsx        /        Feed
  (tabs)/browse.tsx       /browse  Browse
  (tabs)/inbox.tsx        /inbox   Inbox
  (tabs)/circles.tsx      /circles Circles
  (tabs)/profile.tsx      /profile Profile
  item/[id].tsx           /item/<uuid>
  item/[id]/edit.tsx      /item/<uuid>/edit
  item/new.tsx            /item/new
  item/shared.tsx         /item/shared  opens a 30-day share link
  category/[id].tsx       /category/<uuid>
  tag/[id].tsx            /tag/<uuid>
  loan/[id].tsx           /loan/<uuid>
  message/[id].tsx        /message/<uuid>
  circle/[id].tsx         /circle/<uuid>
  request/[id].tsx        /request/<uuid>
  user/[id].tsx           /user/<uuid>
  profile/edit.tsx        /profile/edit
  profile/location.tsx    /profile/location
  profile/delete-account.tsx  /profile/delete-account
  profile/settings.tsx    /profile/settings
  profile/items.tsx       /profile/items
  profile/loans.tsx       /profile/loans
  profile/requests.tsx    /profile/requests
src/screens/              screen implementations (most route files re-export these) + __tests__/
src/components/           shared presentational components
src/hooks/                small shared hooks (debounce, discard guard)
src/query/                QueryProvider, use*Query hooks, and use*Mutation hooks
src/session/              SessionProvider and the session context
src/lib/                  API request functions, parsers, query keys, token storage
src/theme/                colors, spacing, radii, typography, shadows
src/test-utils/           renderWithProviders and fakes
```

Route groups `(auth)` and `(tabs)` don't appear in the URL. The signed-out/signed-in gate is `src/components/RequireSession.tsx`, applied by the `(tabs)` layout and the detail and form group layouts.

## Expected Local Repo Layout

This repo is meant to live beside the main Meutch backend repo:

```text
~/git/
	meutch/
	meutch-mobile/
```

Open `meutch-mobile.code-workspace` in VS Code to work on both repos together.

## Prerequisites

- Node 24 LTS, matching `.nvmrc`
- npm
- A development build of the app on a device or emulator; see [dev_docs/DEVELOPMENT.md](dev_docs/DEVELOPMENT.md#expo-and-eas)

## Getting Started

Install dependencies:

```bash
npm install
```

Copy the example environment file and adjust values for your target backend:

```bash
cp .env.example .env.local
```

Start the Metro development server:

```bash
npm run start
```

Useful commands:

```bash
npm run android
npm run lint
npm run typecheck
npm run test
npm run format:check
npm run verify
```

## Quality Gates

Running `npm install` also installs the repo's Git hook setup.

On each commit, the pre-commit hook runs fast staged-file checks:

- `eslint --fix`
- `prettier --write`
- Jest with `--findRelatedTests`

GitHub Actions runs the full verification suite on pull requests and pushes to `main`:

```bash
npm run verify
```

That command runs format checking, linting, TypeScript typechecking, and the full Jest test suite.

## Environment Targets

The app supports three backend targets:

- `local` — the Flask server running from the sibling `meutch` repo
- `integration` — `https://staging.meutch.com/api/v1`, the shared target for testers
- `production` — `https://meutch.com/api/v1`

When `EXPO_PUBLIC_ENV_NAME` is not set, the app defaults to `local`. Set `EXPO_PUBLIC_ENV_NAME` and the matching URL values in `.env.local` to switch environments cleanly.

Testers and internal `preview` builds point at `staging.meutch.com`. It carries a copy of the production database but is isolated from production and does not send email, which makes it safe for routine mobile QA.

The mobile client talks to the Meutch API under the versioned `/api/v1` prefix.

## Auth Flow

The current foundation assumes the existing Meutch JWT contract from the sibling backend repo:

- `POST /auth/login` returns access and refresh tokens plus the authenticated user
- `POST /auth/refresh` rotates the refresh token and returns a fresh token pair
- `POST /auth/logout` revokes the whole token family for the current mobile session
- `GET /auth/me` restores or refreshes the last valid signed-in state on app launch

Tokens are stored through Expo Secure Store and are only read inside the shared session client. Entries are written with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, so a 30-day refresh token cannot ride an encrypted device backup onto different hardware.

## Security Guardrails

Refresh tokens are long-lived bearer credentials, so a few rules are enforced by tooling rather than left to review:

- `no-restricted-imports` and `no-restricted-syntax` reject AsyncStorage outright. Session data belongs in `src/lib/sessionStorage.ts`, which is also the only file allowed to import `expo-secure-store`.
- `no-console` keeps logging out of the source, and `babel-plugin-transform-remove-console` strips `console.*` from production bundles so a logged response object cannot leak tokens or member PII into device logs or a crash reporter.
- The `dependency-review` CI job lists every dependency addition and version change against the base branch and fails until the pull request body carries an acknowledgement line:

  ```
  Approved-dependency-change: adds expo-image-picker for camera uploads
  ```

  Editing the body re-runs the check, so the acknowledgement takes effect without another push. Run the same check locally with `node scripts/check-dependency-changes.mjs main`.

## Docs

- [STYLE_GUIDE.md](STYLE_GUIDE.md): how the app should look, sound and work, including accessibility
- [dev_docs/MOBILE_APP_PLAN.md](dev_docs/MOBILE_APP_PLAN.md): goals, scope, status, and what is left
- [dev_docs/DEVELOPMENT.md](dev_docs/DEVELOPMENT.md): machine setup, backend targets, EAS builds, and testing rules

## Backend Relationship

The mobile client stays in this separate repo.

The backend, data model, and API contract stay in the sibling `meutch` repo. The app consumes its JWT-backed `/api/v1` API, which already supports nearly every web feature, writes included. Backend follow-ups are listed in the plan.

## What's Next

See the [plan](dev_docs/MOBILE_APP_PLAN.md#next).
