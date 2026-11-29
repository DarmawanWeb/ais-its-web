import type * as React from 'react';
import { useTranslation } from 'react-i18next';

import { useScrollRegion } from '@/shared/hooks/use-scroll-region';
import { cn } from '@/shared/lib/utils';

export function Table({
  className,
  regionLabel,
  ...props
}: React.ComponentProps<'table'> & {
  /** Name of the scroll box while the table is wider than it (default "Table, scroll sideways"). */
  regionLabel?: string;
}) {
  const { t } = useTranslation('common');
  const region = useScrollRegion(regionLabel ?? t('table.scrollRegion'));
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto" {...region}>
      <table
        data-slot="table"
        className={cn('w-full caption-bottom text-sm', className)}
        {...props}
      />
    </div>
  );
}

export function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return (
    <thead
      data-slot="table-header"
      className={cn('bg-muted/50 [&_tr]:border-b', className)}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  );
}

export function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn('border-t bg-muted/50 font-medium [&>tr]:last:border-b-0', className)}
      {...props}
    />
  );
}

export function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        // Selected: a light tint (badges and semantic text keep AA on it) plus an inset bar.
        'border-b transition-colors hover:bg-muted/40 data-[state=selected]:bg-primary/5 data-[state=selected]:shadow-[inset_3px_0_0_var(--primary)]',
        className,
      )}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'h-10 px-3 text-left align-middle text-xs font-semibold tracking-wide whitespace-nowrap text-muted-foreground uppercase [&:has([role=checkbox])]:pr-0',
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'px-3 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0',
        className,
      )}
      {...props}
    />
  );
}

export function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('mt-4 text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}
