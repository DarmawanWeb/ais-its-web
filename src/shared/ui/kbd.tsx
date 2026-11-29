import type * as React from 'react';

import { cn } from '@/shared/lib/utils';

export function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'pointer-events-none inline-flex h-5 min-w-5 items-center justify-center gap-1 rounded-sm border border-border bg-muted px-1 font-mono text-[10px] font-medium text-muted-foreground select-none',
        className,
      )}
      {...props}
    />
  );
}
