/**
 * The read mark of the notification service is a watermark (README "Read marks"): unread = open
 * alerts whose `updatedAt` is after the mark, so `POST /alerts/read { upTo }` marks every open
 * alert changed up to `upTo` — shown or not. The bell therefore moves it only when every unread
 * alert is among those it shows; otherwise it leaves the mark and offers "mark all as read".
 */
export interface ReadMarkPlan {
  /** Mark to send (just after the newest change shown), or null to leave the mark. */
  upTo: string | null;
  /** Unread alerts the popover does not show. */
  hidden: number;
}

export function readMarkPlan(
  shown: readonly { status: string; updatedAt: string }[],
  unread: number,
  readUpTo: string | null | undefined,
): ReadMarkPlan {
  const mark = readUpTo ? Date.parse(readUpTo) : Number.NEGATIVE_INFINITY;
  let shownUnread = 0;
  let newest: number | null = null;
  for (const alert of shown) {
    const at = Date.parse(alert.updatedAt);
    if (alert.status !== 'open' || Number.isNaN(at) || at <= mark) continue;
    shownUnread += 1;
    if (newest === null || at > newest) newest = at;
  }
  const hidden = Math.max(0, unread - shownUnread);
  // The service compares `updated_at > mark` with the database's microseconds while the API's
  // timestamps stop at milliseconds: the mark goes to the next millisecond.
  return {
    upTo: hidden === 0 && unread > 0 && newest !== null ? new Date(newest + 1).toISOString() : null,
    hidden,
  };
}
