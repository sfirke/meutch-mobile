// The last website link the phone handed to the app, so that signing in can
// open it. The router can't supply this: when a link arrives in a running app,
// the first screen to render does not have the link's ids or query yet.
let pendingLink: string | null = null;

export function setPendingLink(href: string | null): void {
  pendingLink = href;
}

export function takePendingLink(): string | null {
  const href = pendingLink;
  pendingLink = null;

  return href;
}
