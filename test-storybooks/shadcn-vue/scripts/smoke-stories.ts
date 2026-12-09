/**
 * Renders every story of the built Storybook once and reports the ones that fail.
 *
 * Usage: yarn smoke   (after `yarn build-storybook`, or with STORYBOOK_URL of a running one)
 */
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'

import { chromium } from 'playwright'
import sirv from 'sirv'

// A running Storybook at STORYBOOK_URL, or else the static build, served here.
const server = process.env.STORYBOOK_URL
  ? undefined
  : http.createServer(sirv(path.join(import.meta.dirname, '../storybook-static'))).listen(0)
const url =
  process.env.STORYBOOK_URL ?? `http://localhost:${(server!.address() as AddressInfo).port}`
const index = (await (await fetch(`${url}/index.json`)).json()) as {
  entries: Record<string, { id: string; type: string }>
}
const storyIds = Object.values(index.entries)
  .filter((entry) => entry.type === 'story')
  .map((entry) => entry.id)

const browser = await chromium.launch()

const failures: { id: string; error: string }[] = []
const queue = [...storyIds]
await Promise.all(
  Array.from({ length: 6 }, async () => {
    const page = await browser.newPage()
    let pageError: string | undefined
    page.on('pageerror', (error) => (pageError ??= error.message))
    for (let id = queue.shift(); id; id = queue.shift()) {
      pageError = undefined
      await page.goto(`${url}/iframe.html?id=${id}&viewMode=story`)
      const outcome = await page
        .waitForFunction(
          () =>
            document.body.classList.contains('sb-show-errordisplay')
              ? 'error'
              : // Something the story draws has a size; the toaster's region has none.
                [...document.querySelectorAll('#storybook-root *')].some((element) => {
                    const { width, height } = element.getBoundingClientRect()
                    return width > 1 && height > 1
                  })
                ? 'rendered'
                : false,
          undefined,
          { timeout: 15_000 }
        )
        .then((handle) => handle.jsonValue())
        .catch(() => 'timeout')
      // A tag that no component answers is drawn as an element the browser does not know.
      const unknown =
        outcome === 'rendered' && !pageError
          ? await page.evaluate(() => [
              ...new Set(
                [...document.querySelectorAll('#storybook-root *')]
                  .filter((element) => element instanceof HTMLUnknownElement)
                  .map((element) => element.localName)
              ),
            ])
          : []
      if (unknown.length) {
        failures.push({ id, error: `no component draws <${unknown.join('>, <')}>` })
      } else if (outcome !== 'rendered' || pageError) {
        const shown = await page
          .locator('#error-message')
          .innerText()
          .catch(() => '')
        failures.push({
          id,
          error:
            pageError ?? (shown || (outcome === 'timeout' ? 'nothing visible' : String(outcome))),
        })
      }
    }
    await page.close()
  })
)

await browser.close()
server?.close()

console.log(`${storyIds.length - failures.length}/${storyIds.length} stories render`)
for (const { id, error } of failures) {
  console.log(`✗ ${id}: ${error.split('\n')[0]}`)
}
process.exitCode = failures.length > 0 ? 1 : 0
