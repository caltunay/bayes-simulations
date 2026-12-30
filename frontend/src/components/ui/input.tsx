import * as React from "react"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "measured h-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none w-full pointer-coarse:h-11 min-w-0 rounded-md border border-input bg-background px-3 py-1 text-base transition-colors hover:border-muted-foreground active:border-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:-outline-offset-1 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Input }
