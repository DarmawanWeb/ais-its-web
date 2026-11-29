import type * as ReactTable from '@tanstack/react-table';
import type { ColumnDef, TableOptions } from '@tanstack/react-table';
import { fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/render';

import { DataTable } from './data-table';

interface Row {
  id: string;
  name: string;
}

/** The options DataTable passes to TanStack Table, render by render. */
const seen = vi.hoisted(() => [] as TableOptions<unknown>[]);

vi.mock('@tanstack/react-table', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactTable>();
  return {
    ...actual,
    useReactTable: (options: TableOptions<unknown>) => {
      seen.push(options);
      // The table itself never resets its page here, so a regression fails the assertions
      // below instead of freezing the test in TanStack's microtask queue.
      return actual.useReactTable({ ...options, autoResetPageIndex: false });
    },
  };
});

const columns: ColumnDef<Row>[] = [{ accessorKey: 'name', header: 'Name' }];

/** A list page while its query is pending: re-rendered by its parent (another query, a push). */
function Pending({ mode }: { mode: 'page' | 'client' }) {
  const [tick, setTick] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setTick(tick + 1)}>
        re-render
      </button>
      <DataTable
        ariaLabel="Rows"
        columns={columns}
        data={undefined}
        loading
        pagination={
          mode === 'client'
            ? { mode: 'client', pageSize: 20 }
            : {
                mode: 'page',
                page: 1,
                pageSize: 20,
                total: 0,
                onPageChange: () => undefined,
                onPageSizeChange: () => undefined,
              }
        }
      />
    </>
  );
}

afterEach(() => {
  seen.length = 0;
});

describe('DataTable while its data is loading', () => {
  it.each(['page', 'client'] as const)(
    'keeps one empty row array across re-renders (%s pagination)',
    async (mode) => {
      renderWithProviders(<Pending mode={mode} />);
      expect(await screen.findByRole('table', { name: 'Rows' })).toBeInTheDocument();
      const before = seen.length;
      const button = screen.getByRole('button', { name: 're-render' });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(seen.length).toBeGreaterThan(before);
      // A new `[]` per render is new data: TanStack Table would reset the page index, update
      // the state and render again, endlessly (the organizations page froze this way).
      const arrays = new Set(seen.map((options) => options.data));
      expect(arrays.size).toBe(1);
      expect(seen.at(-1)?.data).toEqual([]);
    },
  );

  it('resets the page index automatically only for client-side paging', () => {
    renderWithProviders(<Pending mode="page" />);
    expect(seen.at(-1)?.autoResetPageIndex).toBe(false);
    seen.length = 0;
    renderWithProviders(<Pending mode="client" />);
    expect(seen.at(-1)?.autoResetPageIndex).toBe(true);
  });
});
