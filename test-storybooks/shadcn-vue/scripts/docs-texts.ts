/**
 * The texts of shadcn-vue's component docs that the stories carry as JSDoc, read from the docs'
 * Markdown (`apps/v4/content/docs/components/*.md` of shadcn-vue).
 *
 * - A page's meta: the `description` of its front matter, then what stands above its first heading.
 * - An example: what stands under the heading that the example is under, up to the next heading.
 *   The example that opens a page has no heading, and so no text of its own.
 *
 * Everything is kept as written, Markdown and all, except what the page comments out (outside its
 * code samples) and the docs site's own components:
 * a `::component-preview` (the example itself) and a `::vue-school-link` (a video advert) are left
 * out, and of any other (`::callout`, `::step`, ...) only the lines that open and close it go.
 */
import fs from 'node:fs'
import path from 'node:path'

/** What the docs show that a text leaves out: the docs site's own components. */
export type Left = string[]
export type Example = { name: string; heading?: string; text?: string; left: Left }
export type Page = {
  file: string
  title: string
  meta: string
  metaLeft: Left
  examples: Example[]
}

export function docsPages(docsDir: string): Page[] {
  return fs
    .readdirSync(docsDir)
    .filter((file) => file.endsWith('.md'))
    .sort()
    .map((file) => docsPage(file, fs.readFileSync(path.join(docsDir, file), 'utf8')))
}

function docsPage(file: string, source: string): Page {
  const [, frontMatter, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)!
  const field = (name: string) =>
    frontMatter.match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1].replace(/^'(.*)'$/, '$1')
  const lines = withoutComments(body).split('\n')

  const sections: { heading?: string; lines: string[] }[] = [{ lines: [] }]
  for (const line of lines) {
    const heading = line.match(/^#{2,4} (.*)$/)
    if (heading) {
      sections.push({ heading: heading[1], lines: [] })
    } else {
      sections.at(-1)!.lines.push(line)
    }
  }

  const examples: Example[] = []
  for (const section of sections) {
    const { text, left } = clean(section.lines)
    for (const name of previews(section.lines)) {
      examples.push(
        section.heading
          ? { name, heading: section.heading, text: text || undefined, left }
          : { name, left: [] }
      )
    }
  }
  const intro = clean(sections[0].lines)
  return {
    file,
    title: field('title')!,
    meta: [field('description'), intro.text].filter(Boolean).join('\n\n'),
    metaLeft: intro.left,
    examples,
  }
}

/**
 * The page without what it comments out, such as an example it does not show. A comment in a code
 * sample is part of the sample.
 */
function withoutComments(body: string) {
  const out: string[] = []
  let inFence = false
  let inComment = false
  for (let line of body.split('\n')) {
    if (inComment) {
      const close = line.indexOf('-->')
      if (close < 0) continue
      inComment = false
      line = line.slice(close + 3)
      if (!line.trim()) continue
    } else if (/^[ \t]*```/.test(line)) {
      inFence = !inFence
    }
    if (!inFence) {
      line = line.replace(/<!--[\s\S]*?-->/g, '')
      const open = line.indexOf('<!--')
      if (open >= 0) {
        inComment = true
        line = line.slice(0, open)
        if (!line.trim()) continue
      }
    }
    out.push(line)
  }
  return out.join('\n')
}

/** The names of the examples a section shows. */
function previews(lines: string[]) {
  const names: string[] = []
  lines.forEach((line, index) => {
    if (/^\s*::component-preview\s*$/.test(line)) {
      for (let i = index + 1; !/^\s*::\s*$/.test(lines[i]); i++) {
        const name = lines[i].match(/^\s*name:\s*"?([^"]*)"?\s*$/)
        if (name) names.push(name[1])
      }
    }
  })
  return names
}

/** The Markdown of a section without the docs site's own components. */
function clean(lines: string[]) {
  const out: string[] = []
  const left: Left = []
  let skipping: number | undefined
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const open = line.match(/^\s*(:{2,})([a-z-]+)/)
    if (skipping !== undefined) {
      if (new RegExp(`^\\s*:{${skipping}}\\s*$`).test(line)) skipping = undefined
      continue
    }
    if (open) {
      if (open[2] === 'component-preview' || open[2] === 'vue-school-link') {
        if (open[2] === 'vue-school-link') left.push('a ::vue-school-link (a video advert)')
        skipping = open[1].length
        continue
      }
      left.push(`the lines that open and close a ::${open[2]}`)
      // The props of a component, between `---` lines right under the line that opens it.
      if (/^\s*---\s*$/.test(lines[i + 1] ?? '')) {
        i++
        while (!/^\s*---\s*$/.test(lines[++i])) {}
      }
      continue
    }
    if (/^\s*:{2,}\s*$/.test(line)) continue
    out.push(line)
  }
  const text = out
    .join('\n')
    .replace(/\n(?:[ \t]*\n){2,}/g, '\n\n')
    .trim()
  return { text, left: [...new Set(left)] }
}
