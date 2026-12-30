# Meutch mobile style guide

The app should look and sound like the website, and feel like it belongs on a
phone. The website's
[style guide](https://github.com/sfirke/meutch/blob/main/STYLE_GUIDE.md) covers
Meutch's personality, colors, type, shapes, icons, photos and wording. Follow it
here too. This guide covers what is different on a phone. Where the two disagree
about a phone screen, this one wins.

## What carries over, and what changes

- **Words:** use the website's words exactly: "Found!", "Giveaways", "Out on loan".
  Everything is sentence case, with no em dashes in the interface.
- **Colors and type:** use the names in `src/theme`, never a hex value or a font
  size typed into a screen. The app's theme doesn't match the website's palette yet.
  When it changes, change `src/theme`, not one screen at a time.
- **Hover:** there isn't any. Anything you can press changes when pressed.
- **Dropdowns:** use a sheet from the bottom, or a segmented control for two or three
  short choices.
- **Browser dialogs:** use `ConfirmDialog`. Red is only for deleting or removing.
- **Page titles:** the title goes in the header bar. Don't repeat it below, unless
  the page is about a thing with a name, such as an item or a circle.

## Reading and contrast

- Normal text needs at least 4.5:1 contrast with its background. Large text (24px,
  or 19px bold), icons and the borders of inputs need 3:1.
- `primary` and `warning` are fills. They are under 2:1 on a light background, so
  never use them for text. For orange text use `errorLabel`.
- `secondary` text (4.0:1) and white text on `primaryDark` (3.4:1) are still too low.
  Fix them in the theme. Until then, use `text` for anything someone has to read to
  finish a task.
- Never rely on color alone. An overdue loan is red and also says "Overdue".
- Let text grow with the phone's text size setting. Don't give a box with text in it
  a fixed height, and let rows of buttons and tags wrap. There are two exceptions. Big
  titles are already large, so cap them with `maxFontSizeMultiplier` before words break
  in the middle. Initials in an avatar don't grow, because the circle doesn't.

## Screen readers

Every screen should make sense with VoiceOver or TalkBack and the screen off.

- **Label:** what it is, in as few words as possible. A button that is only an icon
  always needs one.
- **Value:** what it's set to. A date field is labeled "Start date" with the value
  "Jun 3, 2026". Setting `accessibilityLabel` hides the text inside, so anything a
  sighted person reads there has to be in the label or the value.
- **State:** selected, checked, disabled, or busy, through `accessibilityState`. Never
  only through color.
- **Role:** give everything you can press a role. Titles of sections and dialogs are
  `header`.
- Rows in a list have to be told apart by sound. A person's name isn't enough if
  they can appear twice. Add the item or circle.
- Offer an action for anything that needs a gesture. Long press and drag also need an
  `accessibilityActions` entry, like "Move earlier" on item photos.
- Announce errors and results that appear without moving to a new screen, with
  `accessibilityLiveRegion` on Android and `AccessibilityInfo` on iOS.
- `Icon` is hidden from screen readers, because the words beside it already say it.

## Touch

- Anything you can press is at least 44 by 44 points. If it looks smaller, extend it
  with `hitSlop`, and don't let two of those areas overlap.
- Put the main action near the bottom, where a thumb reaches.
- Swiping back must always work. If that would lose something the person typed, ask
  first with `useDiscardGuard`.
- Disable a button while its request is running, so a second tap can't send it twice.

## Forms and the keyboard

- The keyboard must never cover the field being typed in, or the buttons of an open
  dialog. Use the keyboard-aware scroll view.
- The label stays visible above the field. A placeholder is only an example.
- Show an error next to its field, and say how to fix it.
- Set the keyboard type and the autofill hints (`autoComplete` and
  `textContentType`), so the phone can offer a saved email, password or address.
- Ask for a permission only when the person taps something that needs it. If they
  refuse, say what still works and how to change it.

## Dates and times

- A chosen day, such as a due date, is the same day everywhere. Show it as written.
- A moment, such as when a message was sent, is shown in the phone's time zone.

## Motion

Keep it short, and only in response to something the person did. When the phone is
set to reduce motion, leave it out.

## Before you open a pull request

Check the screen on a phone, or an emulator, with:

- the keyboard open on every field
- the largest text size
- VoiceOver or TalkBack
- a long name, a long item title, and no photo
- a small phone (320 points wide)
- no connection
