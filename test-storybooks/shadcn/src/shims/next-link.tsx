import type * as React from "react"

/** Stands in for `next/link`, which shadcn's demos import: this project has no Next.js. */
export default function Link(props: React.ComponentProps<"a">) {
  return <a {...props} />
}
