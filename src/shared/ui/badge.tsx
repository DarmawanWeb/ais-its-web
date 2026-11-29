import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type * as React from 'react';

import { cn } from '@/shared/lib/utils';

export const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      // Semantic tints are opaque (mixed with the surface colour), so a badge keeps its AA
      // contrast on any row tint (selected, hover) or overlay behind it.
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'border-border text-foreground',
        muted: 'border-transparent bg-muted text-muted-foreground',
        success:
          'border-success/30 bg-[color-mix(in_oklab,var(--success)_15%,var(--surface))] text-success',
        warning:
          'border-warning/35 bg-[color-mix(in_oklab,var(--warning)_15%,var(--surface))] text-warning',
        danger:
          'border-danger/35 bg-[color-mix(in_oklab,var(--danger)_15%,var(--surface))] text-danger',
        info: 'border-info/30 bg-[color-mix(in_oklab,var(--info)_15%,var(--surface))] text-info',
        primary: 'border-primary/30 bg-primary/12 text-primary',
        // Collision risk bands, matching the map rings (magenta solid / pink dashed).
        collisionHigh:
          'border-collision-high/40 bg-[color-mix(in_oklab,var(--collision-high)_15%,var(--surface))] text-collision-high',
        collisionMedium:
          'border-dashed border-collision-medium/60 bg-[color-mix(in_oklab,var(--collision-medium)_12%,var(--surface))] text-collision-medium',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps
  extends React.ComponentProps<'span'>, VariantProps<typeof badgeVariants> {
  asChild?: boolean;
}

export function Badge({ className, variant, asChild = false, ...props }: BadgeProps) {
  const Comp = asChild ? Slot.Root : 'span';
  return (
    <Comp data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
