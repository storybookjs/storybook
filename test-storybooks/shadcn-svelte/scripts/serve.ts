import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import sirv from "sirv";

/**
 * The Storybook the checks run against: a running one at STORYBOOK_URL, or else the static build,
 * served here until `close` is called.
 */
export function serveStorybook() {
	if (process.env.STORYBOOK_URL) {
		return { url: process.env.STORYBOOK_URL, close: () => {} };
	}
	const server = http
		.createServer(sirv(path.join(import.meta.dirname, "../storybook-static")))
		.listen(0);
	return {
		url: `http://localhost:${(server.address() as AddressInfo).port}`,
		close: () => server.close(),
	};
}

/** The ids of the stories of the Storybook at `url` whose id holds `filter`. */
export async function storyIds(url: string, filter = "") {
	const index = (await (await fetch(`${url}/index.json`)).json()) as {
		entries: Record<string, { id: string; type: string }>;
	};
	return Object.values(index.entries)
		.filter((entry) => entry.type === "story" && entry.id.includes(filter))
		.map((entry) => entry.id);
}
