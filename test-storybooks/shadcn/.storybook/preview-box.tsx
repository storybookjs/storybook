import type { ReactNode } from "react"

// The preview box of shadcn's docs, which every story is rendered in. Many demos are written for
// it: `w-full max-w-sm` only has a width inside a box that has one.
export function PreviewBox({ children }: { children: ReactNode }) {
  return (
    <div className="preview relative flex min-h-72 w-full items-center justify-center p-10">
      {children}
    </div>
  )
}
