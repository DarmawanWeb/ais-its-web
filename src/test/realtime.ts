import type { RealtimeAlert } from '@darmawanweb/ais-its-contracts/realtime';
import { act } from '@testing-library/react';

import { realtime, type AlertEventKind } from '@/shared/realtime';

/**
 * Delivers an `alert:raised` / `alert:updated` push to the app's stream handlers as the socket
 * would (validated with the contracts schema first), for component tests without a socket.
 */
export function pushAlert(alert: RealtimeAlert, kind: AlertEventKind = 'raised'): void {
  act(() => {
    (realtime as unknown as { emitAlert(alert: unknown, kind: AlertEventKind): void }).emitAlert(
      alert,
      kind,
    );
  });
}
