import { create } from 'zustand';

/** An organization the "view as" dialog opens with (e.g. a row of the admin organization list). */
export interface ViewAsOrganization {
  readonly id: string;
  readonly name: string;
  /** Organization kind (`authority` also offers the Authority role). */
  readonly kind: string | null;
}

interface ViewAsDialogState {
  open: boolean;
  /** Organization chosen when the dialog opened (null: the super admin picks one). */
  organization: ViewAsOrganization | null;
  openDialog: (organization?: ViewAsOrganization | null) => void;
  close: () => void;
}

/**
 * Open state of the shell's "view as" dialog (POST /auth/view-as, super admins). The app shell
 * renders the dialog; features open it with `openViewAsDialog(...)`.
 */
export const useViewAsDialog = create<ViewAsDialogState>((set) => ({
  open: false,
  organization: null,
  openDialog: (organization = null) => set({ open: true, organization }),
  close: () => set({ open: false }),
}));

/** Opens the "view as" dialog, optionally with an organization chosen. */
export function openViewAsDialog(organization?: ViewAsOrganization | null): void {
  useViewAsDialog.getState().openDialog(organization);
}
