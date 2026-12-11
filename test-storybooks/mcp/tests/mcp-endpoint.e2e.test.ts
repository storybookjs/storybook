import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFile, writeFile } from 'node:fs/promises';
import { x } from 'tinyexec';
import {
	createMCPRequestBody,
	parseMCPResponse,
	waitForMcpEndpoint,
	killPort,
	startStorybook,
	stopStorybook,
} from './helpers';

const PORT = 6006;
const MCP_ENDPOINT = `http://localhost:${PORT}/mcp`;
const STARTUP_TIMEOUT = 30_000;

let storybookProcess: ReturnType<typeof x> | null = null;

async function mcpRequest(method: string, params: any = {}, id: number = 1) {
	const response = await fetch(MCP_ENDPOINT, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(createMCPRequestBody(method, params, id)),
	});

	if (!response.ok) {
		throw new Error(`HTTP error! status: ${response.status}`);
	}

	return parseMCPResponse(response);
}

/** The story ids that a test-run report lists as passing, sorted. */
function passingStories(report: string) {
	const [, list = ''] = /## Passing Stories\n\n((?:- .+\n)+)/.exec(report) ?? [];
	return list
		.trim()
		.split('\n')
		.map((line) => line.slice(2))
		.sort();
}

describe('MCP Endpoint E2E Tests', () => {
	beforeAll(async () => {
		await killPort(PORT);
		({ storybookProcess } = await startStorybook('.storybook', PORT));

		await waitForMcpEndpoint(MCP_ENDPOINT);
	}, STARTUP_TIMEOUT);

	afterAll(async () => {
		await stopStorybook(storybookProcess);
		storybookProcess = null;
	});

	describe('Session Initialization', () => {
		it('should successfully initialize an MCP session', async () => {
			const response = await mcpRequest('initialize', {
				protocolVersion: '2025-06-18',
				capabilities: {},
				clientInfo: {
					name: 'e2e-test-client',
					version: '1.0.0',
				},
			});

			expect(response).toMatchObject({
				jsonrpc: '2.0',
				id: 1,
				result: {
					protocolVersion: '2025-06-18',
					capabilities: {
						tools: { listChanged: false },
						resources: { listChanged: false },
					},
					serverInfo: {
						name: '@storybook/addon-mcp',
						description: expect.stringContaining('agents'),
					},
				},
			});

			expect(response.result.serverInfo.version).toBeDefined();
		});

		it('should return error for invalid protocol version', async () => {
			const response = await mcpRequest('initialize', {
				protocolVersion: '1.0.0', // Invalid version
				capabilities: {},
				clientInfo: {
					name: 'test',
					version: '1.0.0',
				},
			});

			expect(response.error).toMatchInlineSnapshot(`
				{
				  "code": -32602,
				  "message": "MCP error -32602: Invalid protocol version format",
				}
			`);
		});
	});

	describe('Tools Discovery', () => {
		it('should list available tools', async () => {
			const response = await mcpRequest('tools/list');

			expect(response.result).toHaveProperty('tools');
			// Dev, docs, and test tools should be present
			expect(response.result.tools).toHaveLength(8);

			expect(response.result.tools).toMatchInlineSnapshot(`
				[
				  {
				    "_meta": {
				      "ui": {
				        "resourceUri": "ui://stories-preview/preview.html",
				      },
				    },
				    "description": "Use this tool to get Storybook preview URLs while iterating on a specific story, or when the user asks for a direct link to one.
				Do not end browse requests or a review that was asked for with these links — create a curated review with review-create instead (passing changedFiles: [] when no code changed) and link that.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "stories": {
				          "description": "Stories to preview.
				Prefer { storyId } when you don't already have story file context, since this avoids filesystem discovery.
				Use { storyId } when IDs were discovered from documentation tools.
				Use { absoluteStoryPath + exportName } only when you're already working in a specific .stories.* file and already have that context.",
				          "items": {
				            "anyOf": [
				              {
				                "properties": {
				                  "absoluteStoryPath": {
				                    "description": "Absolute path to the story file. Use together with exportName only when story file context is already available.",
				                    "type": "string",
				                  },
				                  "explicitStoryName": {
				                    "description": "If the story has an explicit name set via the "name" property, that is different from the export name, provide it here.
				Otherwise don't set this.",
				                    "type": "string",
				                  },
				                  "exportName": {
				                    "description": "The export name of the story from the story file.
				Use this path-based shape only when you're already editing a .stories.* file and know the export names in that file. Never guess one such as "Primary": read the file first.
				If you do not already have story file context, prefer the storyId shape instead of searching files.",
				                    "type": "string",
				                  },
				                  "globals": {
				                    "additionalProperties": {},
				                    "description": "Optional Storybook globals to set for the story preview. Globals are used for things like theme, locale, viewport, and other cross-cutting concerns.
				Common globals include 'theme' (e.g., 'dark', 'light'), 'locale' (e.g., 'en', 'fr'), and 'backgrounds' (e.g., { value: '#000' }).",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                  "props": {
				                    "additionalProperties": {},
				                    "description": "Optional custom props to pass to the story for rendering. Use this when you don't want to render the default story,
				but you want to customize some args or other props.
				The component's documentation lists the props it takes.",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                },
				                "required": [
				                  "exportName",
				                  "absoluteStoryPath",
				                ],
				                "type": "object",
				              },
				              {
				                "properties": {
				                  "globals": {
				                    "additionalProperties": {},
				                    "description": "Optional Storybook globals to set for the story preview. Globals are used for things like theme, locale, viewport, and other cross-cutting concerns.
				Common globals include 'theme' (e.g., 'dark', 'light'), 'locale' (e.g., 'en', 'fr'), and 'backgrounds' (e.g., { value: '#000' }).",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                  "props": {
				                    "additionalProperties": {},
				                    "description": "Optional custom props to pass to the story for rendering. Use this when you don't want to render the default story,
				but you want to customize some args or other props.
				The component's documentation lists the props it takes.",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                  "storyId": {
				                    "description": "The full Storybook story ID (for example "button--primary").
				Prefer this shape whenever you are not already working in a specific story file.
				Use IDs discovered from docs-list (withStoryIds=true) or docs-show.",
				                    "type": "string",
				                  },
				                },
				                "required": [
				                  "storyId",
				                ],
				                "type": "object",
				              },
				            ],
				          },
				          "type": "array",
				        },
				      },
				      "required": [
				        "stories",
				      ],
				      "type": "object",
				    },
				    "name": "stories-preview",
				    "outputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "properties": {
				        "instructions": {
				          "description": "What to do with these preview URLs next. Follow it.",
				          "type": "string",
				        },
				        "stories": {
				          "items": {
				            "anyOf": [
				              {
				                "properties": {
				                  "name": {
				                    "type": "string",
				                  },
				                  "previewUrl": {
				                    "description": "Direct URL to open the story preview.",
				                    "type": "string",
				                  },
				                  "title": {
				                    "type": "string",
				                  },
				                },
				                "required": [
				                  "title",
				                  "name",
				                  "previewUrl",
				                ],
				                "type": "object",
				              },
				              {
				                "properties": {
				                  "error": {
				                    "type": "string",
				                  },
				                  "input": {
				                    "anyOf": [
				                      {
				                        "properties": {
				                          "absoluteStoryPath": {
				                            "description": "Absolute path to the story file. Use together with exportName only when story file context is already available.",
				                            "type": "string",
				                          },
				                          "explicitStoryName": {
				                            "description": "If the story has an explicit name set via the "name" property, that is different from the export name, provide it here.
				Otherwise don't set this.",
				                            "type": "string",
				                          },
				                          "exportName": {
				                            "description": "The export name of the story from the story file.
				Use this path-based shape only when you're already editing a .stories.* file and know the export names in that file. Never guess one such as "Primary": read the file first.
				If you do not already have story file context, prefer the storyId shape instead of searching files.",
				                            "type": "string",
				                          },
				                          "globals": {
				                            "additionalProperties": {},
				                            "description": "Optional Storybook globals to set for the story preview. Globals are used for things like theme, locale, viewport, and other cross-cutting concerns.
				Common globals include 'theme' (e.g., 'dark', 'light'), 'locale' (e.g., 'en', 'fr'), and 'backgrounds' (e.g., { value: '#000' }).",
				                            "propertyNames": {
				                              "type": "string",
				                            },
				                            "type": "object",
				                          },
				                          "props": {
				                            "additionalProperties": {},
				                            "description": "Optional custom props to pass to the story for rendering. Use this when you don't want to render the default story,
				but you want to customize some args or other props.
				The component's documentation lists the props it takes.",
				                            "propertyNames": {
				                              "type": "string",
				                            },
				                            "type": "object",
				                          },
				                        },
				                        "required": [
				                          "exportName",
				                          "absoluteStoryPath",
				                        ],
				                        "type": "object",
				                      },
				                      {
				                        "properties": {
				                          "globals": {
				                            "additionalProperties": {},
				                            "description": "Optional Storybook globals to set for the story preview. Globals are used for things like theme, locale, viewport, and other cross-cutting concerns.
				Common globals include 'theme' (e.g., 'dark', 'light'), 'locale' (e.g., 'en', 'fr'), and 'backgrounds' (e.g., { value: '#000' }).",
				                            "propertyNames": {
				                              "type": "string",
				                            },
				                            "type": "object",
				                          },
				                          "props": {
				                            "additionalProperties": {},
				                            "description": "Optional custom props to pass to the story for rendering. Use this when you don't want to render the default story,
				but you want to customize some args or other props.
				The component's documentation lists the props it takes.",
				                            "propertyNames": {
				                              "type": "string",
				                            },
				                            "type": "object",
				                          },
				                          "storyId": {
				                            "description": "The full Storybook story ID (for example "button--primary").
				Prefer this shape whenever you are not already working in a specific story file.
				Use IDs discovered from docs-list (withStoryIds=true) or docs-show.",
				                            "type": "string",
				                          },
				                        },
				                        "required": [
				                          "storyId",
				                        ],
				                        "type": "object",
				                      },
				                    ],
				                  },
				                },
				                "required": [
				                  "input",
				                  "error",
				                ],
				                "type": "object",
				              },
				            ],
				          },
				          "type": "array",
				        },
				      },
				      "required": [
				        "stories",
				      ],
				      "type": "object",
				    },
				    "title": "Get story preview URLs",
				  },
				  {
				    "description": "Get Storybook stories marked as new, modified, or related. Returns story metadata only (no URLs).

				By default the result covers the uncommitted changes. Pass since with a git ref, such as the branch this one forked from, to also cover what is committed since then.

				The result reflects the cumulative working-tree diff, not just your latest edit — after multiple edits in one session, a non-empty result may cover an earlier sub-change and miss your most recent one. Check that every file you touched is represented; for any that isn't, find its consumer components and pass their paths to stories-find-by-component instead. The response surfaces this gap with a "coverage sanity check" hint when it detects unreachable working-tree files.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "since": {
				          "description": "A git ref: a branch, tag or commit. Lists the stories for what this branch committed since it forked from that ref, plus the uncommitted changes. Leave it out for the uncommitted changes only.",
				          "minLength": 1,
				          "type": "string",
				        },
				      },
				      "required": [],
				      "type": "object",
				    },
				    "name": "stories-changed",
				    "title": "Get changed stories metadata",
				  },
				  {
				    "description": "Map component source files to the stories that render them, returning grounded storyId values from the live Storybook index; hand these to stories-preview or review-create instead of guessing. When the result says a component has no stories found, it has none yet: say so, never fabricate IDs.

				Use it whenever you need story IDs: files you just edited, a feature/domain/topic the user named, a query like "all consumers of X", or a review of a UI change. First resolve the input to absolute component file paths yourself (grep / Glob / find, code reading); this tool starts there. Shared infrastructure (theme or design token, util, hook, CSS module) is not a component: grep for its consumers and pass their paths. If the symbol is one of a related group (sibling tokens, neighboring exports), widen to the whole group; a too-narrow grep silently drops stories. For "I just edited X", try stories-changed first; for any touched file missing from its response, treat it as shared infrastructure and pass its consumers here.

				Results are sorted by distance (0 = the path is itself a story file, 1 = direct importer, 2+ = transitive; lower = stronger). Shared primitives are usually consumed through wrappers, so distance 1 is often empty; the default maxDistance: 3 keeps the cascade visible while capping noise from wide decorators. Raise it for recall, lower it for precision. For review-create, the distance buckets map onto the visual cascade (component → direct importers → page context), one collection per layer. Among a component's stories at one distance, prefer the variant whose name signals it renders the changed surface.

				Only IDs returned by discovery tools resolve: never derive them from file names, feature names, titles (authors can override them) or memory.

				Needs a dev server builder with change detection (e.g. Vite); otherwise returns a typed error.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "componentPaths": {
				          "description": "Absolute paths to component source files (e.g. "/repo/src/Button.tsx").
				Pass the components you actually want stories for — typically files you just read, edited, or that the user mentioned.
				Relative paths are also accepted and resolved against the Storybook working directory, but absolute paths are preferred for unambiguous results.
				Story files (\`*.stories.*\`) are accepted too: they appear at distance 0 as self-matches, plus any reverse-graph hits (other stories that import them).",
				          "items": {
				            "type": "string",
				          },
				          "minItems": 1,
				          "type": "array",
				        },
				        "maxDistance": {
				          "description": "Ceiling on the import depth to include in results. Must be a positive integer.
				- 1: only stories that directly import the component.
				- 2+: also include stories that reach the component through N hops.
				Defaults to 3; raise it to widen recall, lower it to tighten precision. Shared components (Button, Icon, …) accumulate noisy indirect matches at distance ≥ 3, so the default cap protects against runaway results.",
				          "minimum": 1,
				          "type": "integer",
				        },
				      },
				      "required": [
				        "componentPaths",
				      ],
				      "type": "object",
				    },
				    "name": "stories-find-by-component",
				    "outputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "properties": {
				        "maxDistance": {
				          "description": "The \`maxDistance\` ceiling this lookup applied, whether passed or defaulted.",
				          "type": "number",
				        },
				        "results": {
				          "items": {
				            "properties": {
				              "clipped": {
				                "description": "Present only when \`maxDistance\` filtered out one or more matches. \`count\` is how many were dropped; \`distances\` lists the (sorted, distinct) distances those dropped matches sat at — widen \`maxDistance\` to include them.",
				                "properties": {
				                  "count": {
				                    "type": "number",
				                  },
				                  "distances": {
				                    "items": {
				                      "type": "number",
				                    },
				                    "type": "array",
				                  },
				                },
				                "required": [
				                  "count",
				                  "distances",
				                ],
				                "type": "object",
				              },
				              "componentPath": {
				                "type": "string",
				              },
				              "matches": {
				                "items": {
				                  "properties": {
				                    "distance": {
				                      "description": "Import-graph depth from the story file to the component (lower = stronger). 0: the path you passed is itself a story file (self-match). 1: story file directly imports the component. 2+: reached through N hops.",
				                      "type": "number",
				                    },
				                    "importPath": {
				                      "type": "string",
				                    },
				                    "name": {
				                      "type": "string",
				                    },
				                    "storyId": {
				                      "type": "string",
				                    },
				                    "title": {
				                      "type": "string",
				                    },
				                  },
				                  "required": [
				                    "storyId",
				                    "title",
				                    "name",
				                    "importPath",
				                    "distance",
				                  ],
				                  "type": "object",
				                },
				                "type": "array",
				              },
				              "pathNotFound": {
				                "description": "\`true\` when no file exists at the resolved absolute path. Distinguishes a typo from "this component has no stories yet". The agent should re-check the path it sent.",
				                "type": "boolean",
				              },
				            },
				            "required": [
				              "componentPath",
				              "matches",
				            ],
				            "type": "object",
				          },
				          "type": "array",
				        },
				      },
				      "required": [
				        "results",
				        "maxDistance",
				      ],
				      "type": "object",
				    },
				    "title": "Get stories for component files",
				  },
				  {
				    "description": "Create a curated review on Storybook's review page for spot-checking visual impact. Each call replaces the active review; call again when the user iterates.
				First run npx storybook skills ui-review --mcp once and follow it.

				## When to call
				- The user or the project's agent instructions ask for a review of a visual change (components, CSS, themes, tokens, i18n). A shared file (token, style, util) has no stories; review its consumers'. Skip non-visual refactors unless side-effects are plausible. Start from stories-changed; use stories-find-by-component only for a file it leaves out, or when it is unavailable. Include changedFiles.
				- A review shows the stories as they are when it is created: an edit after it needs a new review. End your answer with the three lines it returns.
				- Browse request ("show me the Badge component"): resolve via stories-find-by-component / docs-list. Show exactly what was asked. Pass changedFiles: [].

				## Hard rules
				1. Every storyId MUST come from those tools, never from file paths, story names or memory.
				2. Every story you CREATED MUST appear, play-function stories too. Curate by grouping, never by omission.
				3. Prefer 2-5 collections when the change reaches that many layers (one for a new, unused component). Avoid one-story collections unless truly isolated; never add stories the change cannot reach.
				4. In follow-up reviews, keep collection and story order stable.
				5. Follow each field's formatting rules; no em-dashes in field values.
				6. Don't tell the user what to do unless they ask for guidance.
				7. Never say "collection" to the user unless they did; say "group of stories".

				## Curating a visual change
				Trace the visual cascade up the import graph to page-level surfaces, one collection per layer (changed component → direct importers → page context). Include control stories where the change should not be visible. Theme tokens, shared styles and layout primitives need page-level coverage even for a one-file edit. Larger features: central page → lower-level pieces → usage locations.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "changedFiles": {
				          "description": "Paths of the files you changed, most central first. Pass an empty array \`[]\` only when no code changed (e.g. browse requests).",
				          "items": {
				            "type": "string",
				          },
				          "type": "array",
				        },
				        "collections": {
				          "description": "Groups of stories to show in the review, most relevant first. Prefer 2-5 groups.",
				          "items": {
				            "properties": {
				              "rationale": {
				                "description": "Rationale explaining **why** this collection is relevant to the user. Shown alongside the title. One or two sentences. Plain text, no markdown.",
				                "type": "string",
				              },
				              "storyIds": {
				                "description": "Story IDs that represent this collection (e.g. "button--primary"). The page renders exactly these.",
				                "items": {
				                  "type": "string",
				                },
				                "type": "array",
				              },
				              "title": {
				                "description": "Title describing **what** this collection consists of, phrased the way a person would say it. Avoid typographic marks and CamelCase. Plain text, no markdown.",
				                "type": "string",
				              },
				            },
				            "required": [
				              "title",
				              "rationale",
				              "storyIds",
				            ],
				            "type": "object",
				          },
				          "type": "array",
				        },
				        "description": {
				          "description": "Description of the review scope, including what's there, why it's relevant, and what to look for. Preferably one or two sentences. At most 2 paragraphs for reviews spanning multiple topics. Markdown formatting restricted to **bold**, _italic_, and \`code\` (backticks). Use emphasis for the key **what** and _why_, and backticks for literal source code references like component or token names.",
				          "type": "string",
				        },
				        "title": {
				          "description": "Terse, human-readable title for the overall review. What is this review about? Avoid typographic marks and CamelCase. Plain text, no markdown.",
				          "type": "string",
				        },
				      },
				      "required": [
				        "title",
				        "description",
				        "collections",
				        "changedFiles",
				      ],
				      "type": "object",
				    },
				    "name": "review-create",
				    "title": "Create Storybook review",
				  },
				  {
				    "description": "Run story tests.
				Use changed for the stories your changes affect, or files for specific story files, and leave both out to run every story.
				Results will include the failing stories and accessibility violation reports. Passing stories are listed only with showPassing.
				For visual/design accessibility violations (for example color contrast), ask the user before changing styles.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "a11y": {
				          "default": true,
				          "description": "Whether to run accessibility tests. Defaults to true. Disable if you only need component test results.",
				          "type": "boolean",
				        },
				        "changed": {
				          "anyOf": [
				            {
				              "type": "boolean",
				            },
				            {
				              "minLength": 1,
				              "type": "string",
				            },
				          ],
				          "description": "Test the story files of the changed stories that the stories changed tool lists: new and modified stories, and the stories that depend on changed files. true for the uncommitted changes, or a git ref (a branch, tag or commit) for what this branch committed since it forked from that ref, plus the uncommitted changes. Combined with files or stories, only the stories that match both run.",
				        },
				        "files": {
				          "description": "Story files to test: each entry selects the story files whose path contains it (case-insensitive), or that an absolute path or directory points to. Only story files match; to test the stories that depend on a changed component, use \`changed\`.",
				          "items": {
				            "minLength": 1,
				            "pattern": "^(?!.*:\\d+(-\\d+)?$)",
				            "type": "string",
				          },
				          "type": "array",
				        },
				        "showPassing": {
				          "default": false,
				          "description": "Whether to list the passing stories by id. Defaults to false. Enable if you need to know which stories passed.",
				          "type": "boolean",
				        },
				        "stories": {
				          "description": "Stories to test for focused feedback. Omit this field, \`files\` and \`changed\` to run tests for all available stories.
				Prefer running tests for specific stories while developing to get faster feedback.
				Prefer { storyId } when you don't already have story file context, since this avoids filesystem discovery.
				Use { storyId } when IDs were discovered from documentation tools.
				Use { absoluteStoryPath + exportName } only when you're currently working in a story file and already know those values.",
				          "items": {
				            "anyOf": [
				              {
				                "properties": {
				                  "absoluteStoryPath": {
				                    "description": "Absolute path to the story file. Use together with exportName only when story file context is already available.",
				                    "type": "string",
				                  },
				                  "explicitStoryName": {
				                    "description": "If the story has an explicit name set via the "name" property, that is different from the export name, provide it here.
				Otherwise don't set this.",
				                    "type": "string",
				                  },
				                  "exportName": {
				                    "description": "The export name of the story from the story file.
				Use this path-based shape only when you're already editing a .stories.* file and know the export names in that file. Never guess one such as "Primary": read the file first.
				If you do not already have story file context, prefer the storyId shape instead of searching files.",
				                    "type": "string",
				                  },
				                  "globals": {
				                    "additionalProperties": {},
				                    "description": "Optional Storybook globals to set for the story preview. Globals are used for things like theme, locale, viewport, and other cross-cutting concerns.
				Common globals include 'theme' (e.g., 'dark', 'light'), 'locale' (e.g., 'en', 'fr'), and 'backgrounds' (e.g., { value: '#000' }).",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                  "props": {
				                    "additionalProperties": {},
				                    "description": "Optional custom props to pass to the story for rendering. Use this when you don't want to render the default story,
				but you want to customize some args or other props.
				The component's documentation lists the props it takes.",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                },
				                "required": [
				                  "exportName",
				                  "absoluteStoryPath",
				                ],
				                "type": "object",
				              },
				              {
				                "properties": {
				                  "globals": {
				                    "additionalProperties": {},
				                    "description": "Optional Storybook globals to set for the story preview. Globals are used for things like theme, locale, viewport, and other cross-cutting concerns.
				Common globals include 'theme' (e.g., 'dark', 'light'), 'locale' (e.g., 'en', 'fr'), and 'backgrounds' (e.g., { value: '#000' }).",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                  "props": {
				                    "additionalProperties": {},
				                    "description": "Optional custom props to pass to the story for rendering. Use this when you don't want to render the default story,
				but you want to customize some args or other props.
				The component's documentation lists the props it takes.",
				                    "propertyNames": {
				                      "type": "string",
				                    },
				                    "type": "object",
				                  },
				                  "storyId": {
				                    "description": "The full Storybook story ID (for example "button--primary").
				Prefer this shape whenever you are not already working in a specific story file.
				Use IDs discovered from docs-list (withStoryIds=true) or docs-show.",
				                    "type": "string",
				                  },
				                },
				                "required": [
				                  "storyId",
				                ],
				                "type": "object",
				              },
				            ],
				          },
				          "type": "array",
				        },
				      },
				      "required": [],
				      "type": "object",
				    },
				    "name": "test-run",
				    "title": "Run Storybook tests",
				  },
				  {
				    "description": "List all available UI components and documentation entries from the Storybook, returning the IDs the other documentation tools take as input. Call this first for any UI task — before writing a new component, check what the design system already provides and build on it instead of hand-rolling a duplicate; before answering any question about props, API, or usage, discover the relevant IDs here rather than reading component source. Then fetch the entries with docs-show, referencing only IDs returned here — never guess IDs. When multiple Storybook sources are configured, entries from every source are included; scope follow-up calls to one source via their storybookId input. Pass withStoryIds: true only when you need the story IDs of many components; the show tool already lists the story IDs of one component.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "withStoryIds": {
				          "default": false,
				          "description": "When true, includes story sub-bullets under each component with story name and story ID. This makes the list much longer: leave it off to look up components, and use it only to discover story IDs for downstream story-focused workflows without filesystem lookup.",
				          "type": "boolean",
				        },
				      },
				      "required": [],
				      "type": "object",
				    },
				    "name": "docs-list",
				    "title": "List All Documentation",
				  },
				  {
				    "description": "Get documentation for a UI component or docs entry.

				Returns the first 3 stories (including story IDs) with code snippets showing how props are used, plus TypeScript prop definitions. Call this before using a component to avoid hallucinating prop names, types, or valid combinations, and to answer any question about a component's props, API, or usage — reading or grepping the component source is not a substitute. Stories reveal real prop usage patterns, interactions, and edge cases that type definitions alone don't show. If the example stories don't show the prop you need, use the docs-show-story tool to fetch the story documentation for the specific story variant you need — its story ID can be passed directly as storyId.

				Example: id="button" returns Primary, Secondary, Large stories with code like <Button variant="primary" size="large"> showing actual prop combinations.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "id": {
				          "description": "The component or docs entry ID (e.g., "button")",
				          "type": "string",
				        },
				      },
				      "required": [
				        "id",
				      ],
				      "type": "object",
				    },
				    "name": "docs-show",
				    "title": "Get Documentation",
				  },
				  {
				    "description": "Get detailed documentation for a specific story variant of a UI component. Use this when you need to see more usage examples of a component, via the stories written for it. Identify the story by its story ID (preferred), or by componentId plus storyName.",
				    "inputSchema": {
				      "$schema": "http://json-schema.org/draft-07/schema#",
				      "additionalProperties": false,
				      "properties": {
				        "componentId": {
				          "description": "The component ID (e.g., "button"). Use together with storyName, and only when you have no story ID.",
				          "type": "string",
				        },
				        "storyId": {
				          "description": "The story ID, as listed by the docs list tool with withStoryIds: true and shown next to each story in the component documentation (e.g., "button--primary"). Prefer this over componentId + storyName whenever you have a story ID.",
				          "type": "string",
				        },
				        "storyName": {
				          "description": "The human-readable story name (e.g., "Primary"). Use together with componentId.",
				          "type": "string",
				        },
				      },
				      "required": [],
				      "type": "object",
				    },
				    "name": "docs-show-story",
				    "title": "Get Documentation for Story",
				  },
				]
			`);
		});
	});

	describe('Tool: stories-preview', () => {
		it('should return story URLs for valid stories', async () => {
			const cwd = process.cwd().replaceAll('\\', '/');
			const storyPath = cwd.endsWith('/test-storybooks/mcp')
				? `${cwd}/stories/components/Button.stories.ts`
				: `${cwd}/test-storybooks/mcp/stories/components/Button.stories.ts`;

			const response = await mcpRequest('tools/call', {
				name: 'stories-preview',
				arguments: {
					stories: [
						{
							exportName: 'Primary',
							absoluteStoryPath: storyPath,
						},
					],
				},
			});

			expect(response.result).toMatchInlineSnapshot(`
				{
				  "content": [
				    {
				      "text": "http://localhost:6006/?path=/story/example-button--primary",
				      "type": "text",
				    },
				    {
				      "text": "These preview links are for iterating or sharing a specific story — they are not how a browse request or a requested review ends. The review-create tool is available in this session: when the user (or the agent instructions of the project) asked for a review, or the user asked to see a set of stories, create the review with **review-create** and link that instead.",
				      "type": "text",
				    },
				  ],
				  "structuredContent": {
				    "instructions": "These preview links are for iterating or sharing a specific story — they are not how a browse request or a requested review ends. The review-create tool is available in this session: when the user (or the agent instructions of the project) asked for a review, or the user asked to see a set of stories, create the review with **review-create** and link that instead.",
				    "stories": [
				      {
				        "name": "Primary",
				        "previewUrl": "http://localhost:6006/?path=/story/example-button--primary",
				        "title": "Example/Button",
				      },
				    ],
				  },
				}
			`);
		});

		it('should return error message for non-existent story', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'stories-preview',
				arguments: {
					stories: [
						{
							exportName: 'NonExistent',
							absoluteStoryPath: `${process.cwd()}/stories/components/NonExistent.stories.ts`,
						},
					],
				},
			});

			// All-error preview results are one text block each; the review nudge is omitted
			// when no URL resolved.
			expect(response.result).toHaveProperty('content');
			expect(response.result.content).toHaveLength(1);
			expect(response.result.content[0].text).toContain('No story found');
			expect(response.result.content[0].text).toContain('NonExistent');
		});
	});

	describe('Tool: docs-list', () => {
		it('should list all documentation from manifest', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'docs-list',
				arguments: {},
			});

			expect(response.result).toMatchInlineSnapshot(`
				{
				  "content": [
				    {
				      "text": "# Components

				- Button (example-button): A customizable button component for user interactions.
				- Header (header)
				- Page (page)
				- Card (other-ui-card): Card component with title, image, content, and action button

				# Docs

				- getting-started (getting-started--docs): # Getting Started This is the getting started documentation of this design system. ## Usag...",
				      "type": "text",
				    },
				  ],
				}
			`);
		});
	});

	describe('Tool: docs-show', () => {
		it('should return documentation for a specific component', async () => {
			// First, get the list to find a valid component ID
			const listResponse = await mcpRequest('tools/call', {
				name: 'docs-list',
				arguments: {},
			});

			const listText = listResponse.result.content[0].text;
			// Match markdown format: - ComponentName (component-id)
			const idMatch = listText.match(/- \w+ \(([^)]+)\)/);
			expect(idMatch).toBeTruthy();
			const componentId = idMatch![1];

			// Now get documentation for that component
			const response = await mcpRequest('tools/call', {
				name: 'docs-show',
				arguments: {
					id: componentId,
				},
			});

			expect(response.result).toHaveProperty('content');
			expect(response.result.content[0]).toHaveProperty('type', 'text');

			const text = response.result.content[0].text as string;
			expect(text).toContain('# Button');
			expect(text).toContain('## Stories');
			expect(text).toContain('### Primary');
			expect(text).toContain('### Secondary');
			expect(text).toContain('## Props');
			expect(text).toContain('export type Props =');
			expect(text).toContain('## Docs');
			expect(text).toContain('### Additional Information');
			expect(text).toContain(
				'that the string passed to the `label` prop uses the 🍌-emoji instead of spaces.',
			);
			expect(text).toContain('<Canvas of={ButtonStories.Primary} />');
		});

		it('should return error for non-existent component', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'docs-show',
				arguments: {
					id: 'non-existent-component-id',
				},
			});

			expect(response.result).toMatchInlineSnapshot(`
				{
				  "content": [
				    {
				      "text": "Component or Docs Entry not found: "non-existent-component-id". Use the docs-list tool to see available components and documentation entries.",
				      "type": "text",
				    },
				  ],
				  "isError": true,
				}
			`);
		});
	});

	describe('Tool: test-run', () => {
		it('should run all tests when stories are omitted', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'test-run',
				arguments: { showPassing: true },
			});

			const text = response.result.content[0].text;
			expect(text).toContain('## Passing Stories');
			expect(text).toContain('example-button--primary');
			expect(text).toContain('page--logged-out');
		});

		it('should run tests for a story and report accessibility violations', async () => {
			const cwd = process.cwd().replaceAll('\\', '/');
			const storyPath = cwd.endsWith('/test-storybooks/mcp')
				? `${cwd}/stories/components/Button.stories.ts`
				: `${cwd}/test-storybooks/mcp/stories/components/Button.stories.ts`;

			const response = await mcpRequest('tools/call', {
				name: 'test-run',
				arguments: {
					stories: [
						{
							exportName: 'WithA11yViolation',
							absoluteStoryPath: storyPath,
						},
					],
					showPassing: true,
				},
			});

			const text = response.result.content[0].text;
			expect(text).toContain('## Passing Stories');
			expect(text).toContain('example-button--with-a-11-y-violation');
			expect(text).toContain('## Accessibility Violations');
			expect(text).toContain('example-button--with-a-11-y-violation - color-contrast');
			expect(text).toContain('Expected contrast ratio of 4.5:1');
		});

		it('should run tests for multiple stories', async () => {
			const cwd = process.cwd().replaceAll('\\', '/');
			const storyPath = cwd.endsWith('/test-storybooks/mcp')
				? `${cwd}/stories/components/Button.stories.ts`
				: `${cwd}/test-storybooks/mcp/stories/components/Button.stories.ts`;

			const response = await mcpRequest('tools/call', {
				name: 'test-run',
				arguments: {
					stories: [
						{
							exportName: 'Primary',
							absoluteStoryPath: storyPath,
						},
						{
							exportName: 'Secondary',
							absoluteStoryPath: storyPath,
						},
					],
					showPassing: true,
				},
			});

			const text = response.result.content[0].text;
			expect(text).toContain('## Passing Stories');
			expect(text).toContain('example-button--primary');
			expect(text).toContain('example-button--secondary');
			expect(text).toContain('## Accessibility Violations');
			expect(text).toContain('example-button--primary - color-contrast');
		});

		it('should count the passing stories without listing them by default', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'test-run',
				arguments: { files: ['components/Button.stories'] },
			});

			const text = response.result.content[0].text;
			expect(response.result.isError).toBeFalsy();
			expect(text).not.toContain('## Passing Stories');
			expect(text).toContain(`## Result

1 story file matches \`components/Button.stories\`: selected 5 stories.
Passed: 5 component tests passed.`);
		});

		it('should run every story of the story files that the files filters match', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'test-run',
				arguments: { files: ['components/Button.stories'], showPassing: true },
			});

			const text = response.result.content[0].text;
			expect(response.result.isError).toBeFalsy();
			expect(text).toContain(
				'1 story file matches `components/Button.stories`: selected 5 stories.',
			);
			expect(passingStories(text)).toEqual([
				'example-button--large',
				'example-button--primary',
				'example-button--secondary',
				'example-button--small',
				'example-button--with-a-11-y-violation',
			]);
		});

		it('should fail when no story file matches the files filters', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'test-run',
				arguments: { files: ['stories/components/Button.tsx'] },
			});

			expect(response.result.isError).toBe(true);
			expect(response.result.content[0].text).toContain(
				'No story files found for `stories/components/Button.tsx`.',
			);
		});

		it('should run every story of the story files that a changed file affects', async () => {
			// Header.stories.ts and Page.stories.ts depend on this component, Button.stories.ts does not.
			const component = new URL('../stories/components/Header.tsx', import.meta.url);
			const original = await readFile(component, 'utf8');
			try {
				await writeFile(component, `${original}\n// test-run e2e\n`);

				// Change detection picks the edit up asynchronously, after the file watcher and a git diff.
				await vi.waitFor(
					async () => {
						const changed = await mcpRequest('tools/call', {
							name: 'stories-changed',
							arguments: {},
						});
						expect(changed.result.content[0].text).toContain('`page--logged-in`');
					},
					{ timeout: 20_000, interval: 500 },
				);

				const changed = await mcpRequest('tools/call', {
					name: 'test-run',
					arguments: { changed: true, showPassing: true },
				});
				expect(changed.result.isError).toBeFalsy();
				// Other uncommitted changes in the checkout add stories to this run.
				expect(passingStories(changed.result.content[0].text)).toEqual(
					expect.arrayContaining([
						'header--logged-in',
						'header--logged-out',
						'page--logged-in',
						'page--logged-out',
					]),
				);

				const changedPage = await mcpRequest('tools/call', {
					name: 'test-run',
					arguments: { changed: true, files: ['components/Page.stories'], showPassing: true },
				});
				expect(changedPage.result.isError).toBeFalsy();
				expect(passingStories(changedPage.result.content[0].text)).toEqual([
					'page--logged-in',
					'page--logged-out',
				]);
			} finally {
				await writeFile(component, original);
			}
		});

		it('should return error for non-existent story', async () => {
			const response = await mcpRequest('tools/call', {
				name: 'test-run',
				arguments: {
					stories: [
						{
							exportName: 'NonExistent',
							absoluteStoryPath: `${process.cwd()}/stories/components/NonExistent.stories.ts`,
						},
					],
				},
			});

			const text = response.result.content[0].text;
			expect(text).toContain('No stories found matching the provided input.');
			expect(text).toContain('No story found for export name "NonExistent"');
		});

		it('should sequentialize 4 concurrent calls to test-run', async () => {
			const cwd = process.cwd().replaceAll('\\', '/');
			const storyPath = cwd.endsWith('/test-storybooks/mcp')
				? `${cwd}/stories/components/Button.stories.ts`
				: `${cwd}/test-storybooks/mcp/stories/components/Button.stories.ts`;

			// Make 4 concurrent calls with different story exports
			const promise1 = mcpRequest('tools/call', {
				name: 'test-run',
				arguments: {
					stories: [{ exportName: 'Primary', absoluteStoryPath: storyPath }],
					showPassing: true,
				},
			});

			const promise2 = mcpRequest('tools/call', {
				name: 'test-run',
				arguments: {
					stories: [{ exportName: 'Secondary', absoluteStoryPath: storyPath }],
					showPassing: true,
				},
			});

			const promise3 = mcpRequest('tools/call', {
				name: 'test-run',
				arguments: {
					stories: [{ exportName: 'Large', absoluteStoryPath: storyPath }],
					showPassing: true,
				},
			});

			const promise4 = mcpRequest('tools/call', {
				name: 'test-run',
				arguments: {
					stories: [{ exportName: 'Small', absoluteStoryPath: storyPath }],
					showPassing: true,
				},
			});

			// All calls should complete successfully
			const [result1, result2, result3, result4] = await Promise.all([
				promise1,
				promise2,
				promise3,
				promise4,
			]);

			// Verify call 1 completed with Primary story
			expect(result1.result).toBeDefined();
			expect(result1.result.content).toBeDefined();
			expect(result1.result.content.length).toBeGreaterThan(0);

			expect(result1.result.content[0].text).toContain('example-button--primary');
			expect(result1.result.content[0].text).toContain('Passing Stories');

			// Verify call 2 completed with Secondary story
			expect(result2.result).toBeDefined();
			expect(result2.result.content).toBeDefined();
			expect(result2.result.content.length).toBeGreaterThan(0);
			expect(result2.result.content[0].text).toContain('example-button--secondary');
			expect(result2.result.content[0].text).toContain('Passing Stories');

			// Verify call 3 completed with Large story
			expect(result3.result).toBeDefined();
			expect(result3.result.content).toBeDefined();
			expect(result3.result.content.length).toBeGreaterThan(0);
			expect(result3.result.content[0].text).toContain('example-button--large');
			expect(result3.result.content[0].text).toContain('Passing Stories');

			// Verify call 4 completed with Small story
			expect(result4.result).toBeDefined();
			expect(result4.result.content).toBeDefined();
			expect(result4.result.content.length).toBeGreaterThan(0);
			expect(result4.result.content[0].text).toContain('example-button--small');
			expect(result4.result.content[0].text).toContain('Passing Stories');
		});
	});

	describe('HTTP Methods', () => {
		it('should return HTML when Accept header is text/html', async () => {
			const response = await fetch(MCP_ENDPOINT, {
				method: 'GET',
				headers: {
					Accept: 'text/html',
				},
			});

			expect(response.ok).toBe(true);
			expect(response.headers.get('content-type')).toContain('text/html');

			const html = await response.text();
			expect(html.toLowerCase()).toContain('<!doctype html>');
		});
	});
});
