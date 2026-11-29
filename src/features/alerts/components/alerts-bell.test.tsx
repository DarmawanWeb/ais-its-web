import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import type { AlertDto, UnreadCountDto } from '@/shared/api/generated/notification/model';
import { renderWithProviders } from '@/test/render';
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
import { AlertsBell } from './alerts-bell';

describe('AlertsBell', () => {
  it('shows the unread count, marks the open alerts it shows as read and links to the inbox', async () => {
    const user = userEvent.setup();
    const marks: unknown[] = [];
    const statuses: (string | null)[] = [];
    let unread = 2;
    const newer = { ...WARNING_ALERT, updatedAt: '2026-11-22T10:20:00.000Z' } satisfies AlertDto;
    server.use(
      http.get('*/api/v2/alerts/summary', () => HttpResponse.json(SUMMARY)),
      http.get('*/api/v2/alerts/unread-count', () =>
        HttpResponse.json({ unread, readUpTo: null } satisfies UnreadCountDto),
      ),
      http.post('*/api/v2/alerts/read', async ({ request }) => {
        marks.push(await request.json());
        unread = 0;
        return HttpResponse.json({
          unread,
          readUpTo: newer.updatedAt,
        } satisfies UnreadCountDto);
      }),
      http.get('*/api/v2/alerts', ({ request }) => {
        statuses.push(new URL(request.url).searchParams.get('status'));
        return HttpResponse.json(pageOf([ALERT, newer]));
      }),
    );
    renderWithProviders(<AlertsBell />);
    const bell = await screen.findByRole('button', { name: 'Alert, 2 belum dibaca' });
    expect(within(bell).getByTestId('alerts-bell-count')).toHaveTextContent('2');

    await user.click(bell);
    // Both unread alerts are shown: read up to the newest change shown (server time, next
    // millisecond), then the badge is gone.
    await waitFor(() => expect(marks).toEqual([{ upTo: '2026-11-22T10:20:00.001Z' }]));
    await waitFor(() => expect(screen.queryByTestId('alerts-bell-count')).not.toBeInTheDocument());
    expect(statuses).toEqual(['open']);
    expect(bell).toHaveAccessibleName('Alert');
    const list = await screen.findByRole('list', { name: 'Alert terbaru' });
    expect(
      within(list).getByRole('link', { name: /Bahaya EWS: KM Bahari Nusantara/ }),
    ).toHaveAttribute('href', `/alerts?alert=${ALERT.id}&status=all`);
    expect(screen.queryByTestId('alerts-bell-hidden')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lihat semua alert' })).toHaveAttribute(
      'href',
      '/alerts',
    );
  });

  it('never marks alerts it does not show: 12 unread, 6 shown', async () => {
    const user = userEvent.setup();
    const marks: unknown[] = [];
    let unread = 12;
    const shown = Array.from({ length: 6 }, (_, index) => ({
      ...ALERT,
      id: `0192f0c8-7d3a-7c2e-9a1b-00000000b0${index}0`,
      updatedAt: `2026-11-29T09:5${index}:00.000Z`,
    })) satisfies AlertDto[];
    server.use(
      http.get('*/api/v2/alerts/summary', () => HttpResponse.json(SUMMARY)),
      http.get('*/api/v2/alerts/unread-count', () =>
        HttpResponse.json({ unread, readUpTo: null } satisfies UnreadCountDto),
      ),
      http.post('*/api/v2/alerts/read', async ({ request }) => {
        marks.push(await request.json());
        unread = 0;
        return HttpResponse.json({
          unread,
          readUpTo: '2026-11-29T10:00:00.000Z',
        } satisfies UnreadCountDto);
      }),
      http.get('*/api/v2/alerts', () => HttpResponse.json(pageOf(shown))),
    );
    renderWithProviders(<AlertsBell />);
    await user.click(await screen.findByRole('button', { name: 'Alert, 12 belum dibaca' }));
    expect(
      await screen.findByText('6 alert belum dibaca lainnya tidak tampil di sini'),
    ).toBeInTheDocument();
    // The watermark would also cover the six alerts the popover does not show.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(marks).toEqual([]);
    expect(screen.getByTestId('alerts-bell-count')).toHaveTextContent('12');
    // An explicit "mark all as read" moves the mark to now (bodiless upTo).
    await user.click(screen.getByRole('button', { name: 'Tandai semua dibaca' }));
    await waitFor(() => expect(marks).toEqual([{}]));
    await waitFor(() => expect(screen.queryByTestId('alerts-bell-count')).not.toBeInTheDocument());
  });

  it('falls back to the open count when the service has no read marks', async () => {
    server.use(http.get('*/api/v2/alerts/summary', () => HttpResponse.json(SUMMARY)));
    renderWithProviders(<AlertsBell />);
    const bell = await screen.findByRole('button', { name: 'Alert, 2 terbuka' });
    expect(within(bell).getByTestId('alerts-bell-count')).toHaveTextContent('2');
  });

  it('stays usable when the notification service is unavailable', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AlertsBell />);
    const bell = await screen.findByRole('button', { name: 'Alert' });
    await user.click(bell);
    expect(await screen.findByText('Daftar alert belum dapat dimuat.')).toBeInTheDocument();
    expect(await screen.findByText('Jumlah alert belum tersedia')).toBeInTheDocument();
  });

  it('explains an empty inbox', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/api/v2/alerts/summary', () =>
        HttpResponse.json({
          ...SUMMARY,
          total: 0,
          bySeverity: { info: 0, warning: 0, critical: 0 },
        }),
      ),
      http.get('*/api/v2/alerts', () => HttpResponse.json(pageOf([]))),
    );
    renderWithProviders(<AlertsBell />);
    await user.click(await screen.findByRole('button', { name: 'Alert' }));
    expect(await screen.findByText('Belum ada alert')).toBeInTheDocument();
  });

  it('replaces the toast of a critical alert by its resolution (alert:updated)', async () => {
    const details: string[] = [];
    server.use(
      http.get('*/api/v2/alerts/summary', () => HttpResponse.json(SUMMARY)),
      http.get('*/api/v2/alerts/unread-count', () =>
        HttpResponse.json({ unread: 1, readUpTo: null } satisfies UnreadCountDto),
      ),
      http.get('*/api/v2/alerts', () => HttpResponse.json(pageOf([ALERT]))),
      http.get('*/api/v2/alerts/:id', ({ params }) => {
        details.push(String(params.id));
        return HttpResponse.json(RESOLVED_BY_DETECTOR);
      }),
    );
    renderWithProviders(<AlertsBell />);
    await screen.findByRole('button', { name: 'Alert, 1 belum dibaca' });

    pushAlert(realtimeOf(ALERT), 'raised');
    expect(await screen.findByText(ALERT.title)).toBeInTheDocument();
    pushAlert(realtimeOf(RESOLVED_BY_DETECTOR), 'updated');
    expect(await screen.findByText(`Alert selesai: ${ALERT.title}`)).toBeInTheDocument();
    // The resolver and reason are not in the push: the detail is fetched once.
    await waitFor(() => expect(details).toEqual([ALERT.id]));
  });
});
