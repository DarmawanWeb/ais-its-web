import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

export interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  /** Render inside a bordered surface (default) or flat. */
  variant?: 'card' | 'plain';
  id?: string;
}

/** A titled block of a page (renders an <h2>). */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  contentClassName,
  variant = 'card',
  id,
}: SectionProps) {
  return (
    <section
      id={id}
      className={cn(
        'flex flex-col gap-4',
        variant === 'card' && 'rounded-xl border bg-surface p-5 shadow-xs',
        className,
      )}
    >
      {(title || actions) && (
        // Two fixed layouts by the card's own width (container query), never by content: wide
        // cards keep the actions at the top right of the title row; narrow cards (< 28rem) put
        // them on their own line under the description, left-aligned with the title (a ghost
        // button's padding is offset so its text lines up).
        <div className="@container">
          <div className="flex flex-col items-start gap-2 @md:flex-row @md:justify-between @md:gap-3">
            <div className="min-w-0 space-y-1 @md:flex-1">
              {title && <h2 className="text-base font-semibold tracking-tight">{title}</h2>}
              {description && <p className="text-sm text-muted-foreground">{description}</p>}
            </div>
            {actions && (
              <div className="flex max-w-full flex-wrap items-center gap-2 @md:shrink-0 @md:justify-end @max-md:[&>[data-variant=ghost]:first-child]:-ml-2.5">
                {actions}
              </div>
            )}
          </div>
        </div>
      )}
      <div className={contentClassName}>{children}</div>
    </section>
  );
}
