import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border px-4 text-sm font-semibold whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:border-border disabled:bg-surface-2 disabled:text-muted disabled:opacity-100 aria-disabled:pointer-events-none aria-disabled:border-border aria-disabled:bg-surface-2 aria-disabled:text-muted aria-disabled:opacity-100 motion-safe:active:scale-[0.98] motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:size-5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border-primary bg-primary text-primary-fg hover:bg-primary/90',
        outline: 'border-border bg-surface text-text hover:border-primary hover:bg-accent',
        ghost: 'border-transparent text-text hover:bg-accent',
      },
      size: {
        default: 'px-4',
        sm: 'px-3',
        icon: 'size-11 px-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant,
  size,
  type = 'button',
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
