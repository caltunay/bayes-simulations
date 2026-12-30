import { useId, type ReactNode } from "react"
import { cn } from "cn"

type Props = { title: string; description?: ReactNode; className?: string; children?: ReactNode }

/** One region of the instrument. The 1px seams between regions come from the parent grid. */
export function Panel({ title, description, className, children }: Props) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5 bg-card p-5 sm:p-6", className)}>
      <div className="grid gap-1.5">
        <h2 id={id} className="text-lg leading-snug">{title}</h2>
        {description && <p className="max-w-[65ch] text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  )
}
