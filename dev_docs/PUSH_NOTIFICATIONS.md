# Push notifications

Push reaches people when the app is closed, which is when a borrow request or a reply matters. WebSockets would only update a screen that is already open, and would need the backend to hold a connection per person, so Meutch doesn't use them. A push that arrives while the app is open refreshes the inbox, the open thread and loans instead.

## How it works

1. The app asks permission, gets an Expo push token and sends it to `PUT /me/push-device`.
2. The backend stores it with the login session. Signing out, deleting the account or revoking the session ends its notifications.
3. The backend sends through [Expo's push service](https://docs.expo.dev/push-notifications/overview/), which passes it to Apple or Google.
4. Tapping a notification opens the message, loan or circle. The payload holds a type and an id, never a path, and the API checks access as usual.

The backend side is in `app/services/push_service.py` in [sfirke/meutch](https://github.com/sfirke/meutch).

## Decisions

- **What sends one:** messages, loan requests, decisions and due date reminders, circle join requests and decisions. New giveaways and requests stay in the digest.
- **Email:** still sent. "Skip emails about the same things" in Settings turns those emails off, except when a push can't be sent. If someone blocks notifications in the phone's settings, the app unregisters the phone the next time it's opened, and emails resume.
- **Text:** the sender and the item, never what someone wrote. It shows on lock screens and passes through Expo and Apple or Google.
- **Asking:** once, after the first message or loan request, with our own dialog before the phone's. iOS only shows its prompt once.
- **Android icon:** `assets/notification_icon.png` is a bolder, all-white version of the logo's M, because Android ignores an icon's colors and draws it at 24dp. Changing it needs a new build.

Not included: a count on the app icon, and separate switches per kind of notification.

## Setup

Needs a new build, since it adds native code.

- **Android:** create a Firebase project with the package `com.meutch.app`. Put `google-services.json` in the repo root and set `expo.android.googleServicesFile` in `app.json` to `./google-services.json`. Expo's docs say that file [can be committed](https://docs.expo.dev/push-notifications/fcm-credentials/). Upload the service account key with `eas credentials`. **Never commit the service account key.**
- **iOS:** needs a paid Apple Developer account. Say yes when `eas build` offers to set up push notifications.
- **Backend:** set `EXPO_ACCESS_TOKEN` and schedule the receipts job, as described in its DEPLOYMENT.md. Turn on enhanced push security for the Expo project.

Until the Android and iOS steps are done, turning on notifications in the app shows an error and everything else works.
