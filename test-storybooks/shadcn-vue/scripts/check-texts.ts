/**
 * Checks that the stories carry the texts of shadcn-vue's docs as they are written: the JSDoc of
 * each meta and story against the docs' Markdown (see docs-texts.ts for what a text is), and each
 * story's name against its example's heading. Reports the count that match and every exception.
 *
 * Usage: yarn check-texts <shadcn-vue>/apps/v4/content/docs/components
 */
import fs from 'node:fs'
import path from 'node:path'

import { storyNameFromExport } from 'storybook/internal/csf'

import { docsPages } from './docs-texts.ts'

const docsDir = process.argv[2]
if (!docsDir) {
  console.error('Usage: yarn check-texts <shadcn-vue>/apps/v4/content/docs/components')
  process.exit(2)
}
const storiesDir = path.join(import.meta.dirname, '../src/stories')

/** A docblock's text, as Storybook reads it. */
const docText = (block: string | undefined) =>
  block
    ?.split('\n')
    .map((line) => line.replace(/^(\s+)?(\*+)?(\s)?/, ''))
    .join('\n')
    .trim()

/** The meta's docblock, then each story's export name, name and docblock, in file order. */
function readStories(source: string) {
  const meta = source.match(/\/\*\*([\s\S]*?)\*\/\nconst meta = /)?.[1]
  const stories = [
    ...source.matchAll(
      /(?:\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\n)?export const (\w+): Story = \{\n(?:  name: (['"])((?:(?!\3)[^\\]|\\.)*)\3,\n)?/g
    ),
  ].map(([, block, exportName, , name]) => ({
    exportName,
    name: name?.replace(/\\(.)/g, '$1') ?? storyNameFromExport(exportName),
    text: docText(block),
  }))
  return { meta: docText(meta), stories }
}

let compared = 0
let matching = 0
// Stories that are not named as their example's heading, or pages with another number of stories.
let misplaced = 0
const exceptions: string[] = []

/** Compares a JSDoc with the docs' text; a JSDoc writes `*\/` for the `*` `/` that would end it. */
function compare(
  where: string,
  jsdoc: string | undefined,
  docs: string | undefined,
  left: string[]
) {
  compared++
  if ((jsdoc ?? '') === (docs ?? '')) {
    matching++
  } else if (jsdoc?.replaceAll('*\\/', '*/') === docs) {
    matching++
    exceptions.push(`${where}: matches, with \`*/\` written as \`*\\/\`, which would end the JSDoc`)
  } else {
    exceptions.push(
      `${where}: DIFFERS\n  docs:  ${JSON.stringify(docs)}\n  jsdoc: ${JSON.stringify(jsdoc)}`
    )
  }
  for (const what of left) exceptions.push(`${where}: leaves out ${what}`)
}

for (const page of docsPages(docsDir)) {
  const slug = page.file.replace(/\.md$/, '')
  const file = path.join(storiesDir, `${slug}.stories.ts`)
  if (!page.examples.length) {
    exceptions.push(`${slug}: no story file, as the page shows no example (a deprecated component)`)
    continue
  }
  const { meta, stories } = readStories(fs.readFileSync(file, 'utf8'))
  compare(`${slug} (meta)`, meta, page.meta, page.metaLeft)
  if (stories.length !== page.examples.length) {
    misplaced++
    exceptions.push(`${slug}: ${stories.length} stories for ${page.examples.length} examples`)
  }
  page.examples.forEach((example, index) => {
    const story = stories[index]
    if (!story) return
    const where = `${slug}/${story.exportName}`
    if (example.heading === undefined) {
      if (story.name !== 'Demo') {
        misplaced++
        exceptions.push(`${where}: named ${story.name}, not Demo`)
      }
    } else if (story.name !== example.heading) {
      misplaced++
      exceptions.push(
        `${where}: named ${JSON.stringify(story.name)}, the heading is ${JSON.stringify(example.heading)}`
      )
    }
    compare(where, story.text, example.text, example.left)
  })
}

console.log(`${matching}/${compared} texts match the docs (the meta of each page and every story)`)
if (misplaced) console.log(`${misplaced} stories are not where the docs have them`)
for (const exception of exceptions) console.log(`- ${exception}`)
process.exitCode = matching === compared && misplaced === 0 ? 0 : 1
