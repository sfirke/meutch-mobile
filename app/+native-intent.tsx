import { getScreenForSystemUrl } from '../src/lib/webLinks';
import { setPendingLink } from '../src/session/pendingLink';

/** Turns a website share link into the app screen that shows the same thing. */
export function redirectSystemPath({ path }: { path: string }): string {
  const screen = getScreenForSystemUrl(path);

  setPendingLink(screen);

  return screen ?? path;
}
