import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '@/test/render';

import { Button } from './button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './sheet';

function ControlledDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Impor GeoJSON</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Impor</DialogTitle>
          <DialogDescription>Unggah berkas</DialogDescription>
          <Button onClick={() => setOpen(false)}>Batal</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RowSheet() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <table>
        <tbody>
          <tr tabIndex={0} onKeyDown={(event) => event.key === 'Enter' && setOpen(true)}>
            <td>KM Bahari</td>
          </tr>
        </tbody>
      </table>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetTitle>Detail</SheetTitle>
          <SheetDescription>Kejadian</SheetDescription>
        </SheetContent>
      </Sheet>
    </>
  );
}

function MenuDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>Aksi</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpen(true)}>Ubah</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Ubah</DialogTitle>
          <DialogDescription>Form</DialogDescription>
        </DialogContent>
      </Dialog>
    </>
  );
}

describe('overlay focus return', () => {
  it('returns focus to the button that opened a controlled dialog (no DialogTrigger)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ControlledDialog />);
    const opener = await screen.findByRole('button', { name: 'Impor GeoJSON' });
    await user.click(opener);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());

    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('names the close button in the UI language by default', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ControlledDialog />);
    await user.click(await screen.findByRole('button', { name: 'Impor GeoJSON' }));
    expect(await screen.findByRole('button', { name: 'Tutup' })).toBeInTheDocument();
  });

  it('returns focus to the table row that opened a sheet', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RowSheet />);
    const row = (await screen.findByText('KM Bahari')).closest('tr')!;
    row.focus();
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('falls back to the menu trigger when the opening menu item is gone', async () => {
    const user = userEvent.setup();
    renderWithProviders(<MenuDialog />);
    const trigger = await screen.findByRole('button', { name: 'Aksi' });
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Ubah' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
