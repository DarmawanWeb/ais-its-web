import { useEffect, useState } from 'react';

/**
 * True while the element scrolls (content wider, or taller, than the box: `overflow-x: auto`
 * makes the other axis scrollable too, and tall glyphs can exceed the line box). Re-measured on
 * resize, when web fonts finish loading and when `content` changes.
 */
export function useScrollOverflow(element: HTMLElement | null, content?: unknown): boolean {
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    if (!element) return;
    const update = () =>
      setOverflowing(
        element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight,
      );
    update();
    // Web fonts (KaTeX, JetBrains Mono) load after the first render and widen the content
    // without resizing the box.
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    let active = true;
    void fonts?.ready.then(() => active && update());
    fonts?.addEventListener('loadingdone', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(element);
    if (element.firstElementChild) observer?.observe(element.firstElementChild);
    return () => {
      active = false;
      fonts?.removeEventListener('loadingdone', update);
      observer?.disconnect();
    };
  }, [element, content]);
  return overflowing;
}

export interface ScrollRegionProps {
  ref: (element: HTMLElement | null) => void;
  tabIndex?: number;
  role?: 'region';
  'aria-label'?: string;
}

/**
 * Props for a box that scrolls horizontally (`overflow-x-auto`): while its content overflows it
 * becomes a keyboard-focusable, named region, so keyboard users can scroll it with the arrow
 * keys (WCAG 2.1.1, axe `scrollable-region-focusable`). Spread them on the scrolling element:
 *
 *   const region = useScrollRegion(t('formula.main'), formula);
 *   <code className="block overflow-x-auto" {...region}>{formula}</code>
 */
export function useScrollRegion(label: string, content?: unknown): ScrollRegionProps {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const overflowing = useScrollOverflow(element, content);
  return overflowing
    ? { ref: setElement, tabIndex: 0, role: 'region', 'aria-label': label }
    : { ref: setElement };
}
