// The last website link the phone handed to the app, so that signing in can
// open it. The router can't supply this: when a link arrives in a running app,
// the first screen to render does not have the link's ids or query yet.
let pendingLink: string | null = null;
// The member whose session ended with the link still held, if any.
let ownerId: string | null = null;

export function setPendingLink(href: string | null): void {
  pendingLink = href;
  ownerId = null;
}

export function keepPendingLinkFor(userId: string): void {
  ownerId = userId;
}

/** Returns the link, unless it was kept for a different member, and clears it. */
export function takePendingLink(userId: string | undefined): string | null {
  const href = ownerId === null || ownerId === userId ? pendingLink : null;
  setPendingLink(null);

  return href;
}
