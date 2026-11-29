import * as React from 'react';

/**
 * Focus return for overlays (dialog, sheet, drawer, alert dialog).
 *
 * Radix returns focus on close only to a registered `DialogTrigger`; most overlays here are
 * opened through controlled `open` state (a button, a table row, a menu item, a shortcut), so
 * focus would land on `<body>` (WCAG 2.4.3). The overlay content therefore remembers, when it
 * opens, the element that had focus plus the recent focus history (a menu item that opened the
 * dialog disappears with its menu: the menu's trigger is next in line) and focuses the first of
 * them that is still in the document when it closes. A caller's `onCloseAutoFocus` that calls
 * `preventDefault()` keeps full control (e.g. the command palette after a navigation).
 */

const HISTORY_SIZE = 8;
const history: HTMLElement[] = [];

if (typeof document !== 'undefined') {
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target === document.body) return;
      const index = history.indexOf(target);
      if (index !== -1) history.splice(index, 1);
      history.push(target);
      if (history.length > HISTORY_SIZE) history.shift();
    },
    true,
  );
}

/**
 * The triggers of the menus/popovers an element sits in (`aria-controls` = the content's id, or
 * a menu's `aria-labelledby`): a dialog opened from a menu item returns focus to the menu button.
 */
function ownerTriggers(element: HTMLElement): HTMLElement[] {
  const triggers: HTMLElement[] = [];
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node.id) {
      for (const control of document.querySelectorAll<HTMLElement>('[aria-controls]')) {
        if (control.getAttribute('aria-controls') === node.id && !node.contains(control))
          triggers.push(control);
      }
    }
    const labelledBy = node.getAttribute('role') === 'menu' && node.getAttribute('aria-labelledby');
    const label = labelledBy ? document.getElementById(labelledBy) : null;
    if (label && !node.contains(label)) triggers.push(label);
  }
  return triggers;
}

function focusCandidates(): HTMLElement[] {
  const active = document.activeElement;
  const recent: HTMLElement[] =
    active instanceof HTMLElement && active !== document.body ? [active] : [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const element = history[index];
    if (element) recent.push(element);
  }
  const candidates: HTMLElement[] = [];
  for (const element of recent) {
    for (const candidate of [element, ...ownerTriggers(element)]) {
      if (!candidates.includes(candidate)) candidates.push(candidate);
    }
  }
  return candidates;
}

function tryFocus(element: HTMLElement): boolean {
  if (!element.isConnected || element.closest('[inert]')) return false;
  if ((element as HTMLButtonElement).disabled) return false;
  element.focus();
  return document.activeElement === element;
}

type AutoFocusHandler = (event: Event) => void;

/** `onOpenAutoFocus` / `onCloseAutoFocus` for a Radix (or vaul) overlay content. */
export function useFocusReturn(
  onOpenAutoFocus: AutoFocusHandler | undefined,
  onCloseAutoFocus: AutoFocusHandler | undefined,
): { onOpenAutoFocus: AutoFocusHandler; onCloseAutoFocus: AutoFocusHandler } {
  const candidates = React.useRef<HTMLElement[]>([]);
  return {
    onOpenAutoFocus: (event) => {
      // Runs before focus moves into the content: the opener still has focus.
      candidates.current = focusCandidates();
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event) => {
      onCloseAutoFocus?.(event);
      const targets = candidates.current;
      candidates.current = [];
      if (event.defaultPrevented) return;
      if (targets.some(tryFocus)) event.preventDefault();
      // Otherwise Radix's default applies (its trigger, if one is registered).
    },
  };
}
