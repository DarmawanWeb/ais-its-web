import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import type { AlertDto } from '@/shared/api/generated/notification/model';
import { renderApp } from '@/test/render';
import { server } from '@/test/msw/server';

import { pushAlert } from '@/test/realtime';

import {
  ALERT,
  pageOf,
  realtimeOf,
  RESOLVED_BY_DETECTOR,
  SUMMARY,
  WARNING_ALERT,
} from '../test/fixtures';

// MapLibre needs WebGL (not in jsdom): the drawer's mini map is replaced.
vi.mock('../components/alert-mini-map', () => ({
  AlertMiniMap: () => <div data-testid="alert-mini-map" />,
}));

function mockInbox(alerts: AlertDto[] = [ALERT, WARNING_ALERT]) {
  const acknowledged: string[] = [];
  server.use(
    http.get('*/api/v2/alerts/summary', () => HttpResponse.json(SUMMARY)),
    http.get('*/api/v2/alerts', ({ request }) => {
      const status = new URL(request.url).searchParams.get('status');
      return HttpResponse.json(pageOf(alerts.filter((a) => !status || a.status === status)));
    }),
    http.get('*/api/v2/alerts/:id', ({ params }) => {
      const alert = alerts.find((a) => a.id === params.id);
      return alert
        ? HttpResponse.json(alert)
        : HttpResponse.json(
            { status: 404, code: 'ALERT_NOT_FOUND', title: 'Alert not found' },
            { status: 404 },
          );
    }),
    http.post('*/api/v2/alerts/:id/ack', ({ params }) => {
      acknowledged.push(String(params.id));
      const alert = alerts.find((a) => a.id === params.id) as AlertDto;
      return HttpResponse.json({
        ...alert,
        status: 'acknowledged',
        acknowledgedAt: new Date().toISOString(),
      });
    }),
  );
  return { acknowledged };
}

/** The app shell and the lazy page can take a while on a busy machine. */
const APP = { timeout: 10_000 };

describe('AlertsPage', { timeout: 30_000 }, () => {
  it('lists the open alerts with the summary and the realtime state', async () => {
    mockInbox();
    renderApp({ route: '/alerts' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Alert' }, APP),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Kotak masuk alert' });
    expect(await within(table).findByText('Bahaya EWS: KM Bahari Nusantara')).toBeInTheDocument();
    expect(
      within(table).getByText('Risiko tubrukan: TB Pelita 5 ↔ Lion City Spirit'),
    ).toBeInTheDocument();
    expect(within(table).getAllByText('Terbuka')).toHaveLength(2);
    expect(screen.getByText('Keselamatan 2 · Pengawasan 0')).toBeInTheDocument();
  });

  it('shows a raised alert in the UI language from its messageKey, the toast too', async () => {
    const english: AlertDto = {
      ...ALERT,
      title: 'Pipeline danger: KM Bahari Nusantara (MMSI 525005223)',
      message:
        'KM Bahari Nusantara (MMSI 525005223) is predicted at anchor 103 m from pipeline Pipa Gas Batam (danger below 500 m)',
      messageKey: 'safety.ews.anchored_near_pipeline',
      messageParams: {
        vessel: 'KM Bahari Nusantara (MMSI 525005223)',
        mmsi: 525005223,
        status: 'danger',
        distanceM: 103,
        thresholdM: 500,
        zoneCode: 'PIPE-BTM',
        zoneName: 'Pipa Gas Batam',
      },
    };
    mockInbox([english]);
    renderApp({ route: '/alerts' });
    const table = await screen.findByRole('table', { name: 'Kotak masuk alert' }, APP);
    expect(
      await within(table).findByText('EWS pipa – bahaya: KM Bahari Nusantara (MMSI 525005223)'),
    ).toBeInTheDocument();
    expect(
      within(table).getByText(
        'KM Bahari Nusantara (MMSI 525005223) diprediksi berlabuh jangkar 103 m dari pipa Pipa Gas Batam (bahaya di bawah 500 m)',
      ),
    ).toBeInTheDocument();
    expect(within(table).queryByText(/Pipeline danger/)).not.toBeInTheDocument();
  });

  it('sends the MMSI filter only once the MMSI is complete', async () => {
    const user = userEvent.setup();
    mockInbox();
    const sent: (string | null)[] = [];
    server.use(
      http.get('*/api/v2/alerts', ({ request }) => {
        sent.push(new URL(request.url).searchParams.get('mmsi'));
        return HttpResponse.json(pageOf([ALERT]));
      }),
    );
    const { router } = renderApp({ route: '/alerts' });
    const input = await screen.findByRole('textbox', { name: 'MMSI kapal' }, APP);
    await user.type(input, '52500');
    // Past the debounce: a partial MMSI changes neither the URL nor the request.
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(router.state.location.search).not.toContain('mmsi');
    expect(sent.every((mmsi) => mmsi === null)).toBe(true);
    await user.type(input, '5223');
    await waitFor(() => expect(sent).toContain('525005223'));
    expect(router.state.location.search).toContain('mmsi=525005223');
  });

  it('explains an empty inbox', async () => {
    mockInbox([]);
    renderApp({ route: '/alerts' });
    expect(await screen.findByText('Tidak ada alert terbuka', {}, APP)).toBeInTheDocument();
  });

  it('suggests resetting filters when nothing matches them', async () => {
    mockInbox([]);
    renderApp({ route: '/alerts?severity=critical' });
    expect(await screen.findByText('Tidak ada alert yang cocok', {}, APP)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Atur ulang filter/ }).length).toBeGreaterThan(0);
  });

  it('shows the problem of a failed list with a retry', async () => {
    mockInbox();
    server.use(
      http.get('*/api/v2/alerts', () =>
        HttpResponse.json(
          { status: 503, code: 'SERVICE_UNAVAILABLE', title: 'Unavailable' },
          { status: 503 },
        ),
      ),
    );
    renderApp({ route: '/alerts' });
    expect(await screen.findByRole('button', { name: 'Coba lagi' }, APP)).toBeInTheDocument();
  });

  it('hides acknowledge and resolve from roles without alert:ack', async () => {
    mockInbox();
    renderApp({ route: '/alerts', session: { roles: ['viewer'] } });
    await screen.findByText('Bahaya EWS: KM Bahari Nusantara', {}, APP);
    expect(screen.queryByRole('button', { name: /Terima:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Selesaikan:/ })).not.toBeInTheDocument();
  });

  it('acknowledges optimistically and opens the detail drawer from the row', async () => {
    const user = userEvent.setup();
    const { acknowledged } = mockInbox();
    renderApp({ route: '/alerts?status=all', session: { roles: ['fleet_manager'] } });
    await user.click(
      await screen.findByRole('button', { name: 'Terima: Bahaya EWS: KM Bahari Nusantara' }, APP),
    );
    await waitFor(() => expect(acknowledged).toEqual([ALERT.id]));
    expect(await screen.findByText('Alert diterima')).toBeInTheDocument();

    await user.click(screen.getByText('Risiko tubrukan: TB Pelita 5 ↔ Lion City Spirit'));
    const drawer = await screen.findByTestId('alert-detail');
    expect(within(drawer).getByRole('heading', { name: WARNING_ALERT.title })).toBeInTheDocument();
    expect(within(drawer).getByText('Linimasa kejadian')).toBeInTheDocument();
    expect(within(drawer).getByText('CPA')).toBeInTheDocument();
    expect(within(drawer).getByTestId('alert-mini-map')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Terima' })).toBeInTheDocument();
  });

  it('shows a detector resolution pushed by alert:updated in the row and the open detail', async () => {
    const alerts = [ALERT, WARNING_ALERT];
    mockInbox(alerts);
    renderApp({ route: `/alerts?alert=${ALERT.id}` });
    const drawer = await screen.findByTestId('alert-detail', {}, APP);
    expect(await within(drawer).findByText('Linimasa kejadian')).toBeInTheDocument();
    expect(within(drawer).queryByTestId('alert-resolution')).not.toBeInTheDocument();
    // Behind the modal drawer the inbox is aria-hidden.
    const table = await screen.findByRole('table', { name: 'Kotak masuk alert', hidden: true });
    await within(table).findByText(ALERT.title);

    // notification resolved the alert (alert.resolved.v1) and pushes alert:updated; the push
    // carries no resolver or reason: the detail is fetched again.
    alerts[0] = RESOLVED_BY_DETECTOR;
    pushAlert(realtimeOf(RESOLVED_BY_DETECTOR), 'updated');

    expect(await within(drawer).findByText('Selesai otomatis oleh detektor')).toBeInTheDocument();
    expect(within(drawer).getByTestId('alert-resolution-reason')).toHaveTextContent(
      'aman: tidak lagi diprediksi berlabuh jangkar dalam jarak peringatan',
    );
    expect(within(drawer).getByTestId('alert-resolution')).toHaveAttribute(
      'data-resolved-by',
      'detector',
    );
    // The row stays in the open inbox, marked as just resolved and resolved by its detector.
    expect(within(table).getByText(ALERT.title)).toBeInTheDocument();
    expect(within(table).getByTestId('alert-just-resolved')).toHaveTextContent('Baru selesai');
    expect(await within(table).findByTestId('alert-resolved-by-detector')).toHaveAccessibleName(
      'Diselesaikan detektor: aman: tidak lagi diprediksi berlabuh jangkar dalam jarak peringatan',
    );
    expect(screen.getByTestId('alerts-announcement')).toHaveTextContent(
      `Alert selesai: ${ALERT.title}`,
    );
  });

  it('shows a user resolution with the resolver and without a detector reason', async () => {
    mockInbox([{ ...ALERT, status: 'resolved', resolvedBy: 'u-2', resolvedAt: ALERT.updatedAt }]);
    renderApp({ route: `/alerts?status=all&alert=${ALERT.id}` });
    const drawer = await screen.findByTestId('alert-detail', {}, APP);
    const resolution = await within(drawer).findByTestId('alert-resolution');
    expect(resolution).toHaveAttribute('data-resolved-by', 'user');
    expect(within(resolution).queryByTestId('alert-resolution-reason')).not.toBeInTheDocument();
    expect(screen.queryByTestId('alert-resolved-by-detector')).not.toBeInTheDocument();
  });
});
