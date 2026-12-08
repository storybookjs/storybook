import type * as React from "react"

/** Stands in for `next/image`, which shadcn's demos import: this project has no Next.js. */
export default function Image({
  fill,
  ...props
}: React.ComponentProps<"img"> & { fill?: boolean }) {
  return (
    <img
      {...props}
      style={
        fill
          ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...props.style }
          : props.style
      }
    />
  )
}
