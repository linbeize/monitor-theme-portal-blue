import * as React from "react"

import { cn } from "@/lib/utils"

// The portal's box: white, square, in a dashed rule that turns orange under the
// pointer, with CardTitle as the bar across its top.
//
// The shell only. shadcn's card ships a header, title, description, action,
// content and footer alongside it; this theme lays out its cards itself, so all
// six were unused from the moment they were vendored. Restore one from upstream
// if a card ever needs it.
function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col border border-dashed bg-card text-card-foreground transition-colors hover:border-hover",
        className
      )}
      {...props}
    />
  )
}

/** The bar across a box's top. The caller supplies the heading inside it. */
function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn(
        "flex min-h-9 items-center gap-1.5 border-b bg-linear-to-b from-bar-from to-bar-to px-3 py-1.5 text-sm font-bold text-brand-ink",
        className
      )}
      {...props}
    />
  )
}

export { Card, CardTitle }
