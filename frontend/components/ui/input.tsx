import * as React from 'react'

import { cn } from '@/lib/utils'

type InputProps = React.ComponentProps<'input'> & {
  /** Automatically add extra left padding when an icon sits inside the input */
  withLeftIcon?: boolean
  /** Custom left padding when using an icon; defaults to 3rem (Tailwind pl-12) */
  iconPadding?: string
}

function Input({ className, type, withLeftIcon = false, iconPadding = '3rem', style, ...props }: InputProps) {
  const paddedStyle = withLeftIcon ? { paddingLeft: iconPadding, ...style } : style

  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-9 w-full min-w-0 rounded-md border bg-transparent pl-3 pr-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
        'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
        className,
      )}
      style={paddedStyle}
      {...props}
    />
  )
}

export { Input }
