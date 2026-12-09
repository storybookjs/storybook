import { signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideArrowUpRight,
	lucideBrain,
	lucideChevronRight,
	lucideCircle,
	lucideCircleAlert,
	lucideCircleCheck,
	lucideFilePen,
	lucideFilePlus,
	lucideFileText,
	lucideFolderSearch,
	lucideGitBranch,
	lucideGitCommitHorizontal,
	lucideGlobe,
	lucideLoaderCircle,
	lucideSearch,
	lucideTerminal,
} from '@ng-icons/lucide';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmBubbleImports } from '@spartan-ng/helm/bubble';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCodeBlockImports } from '@spartan-ng/helm/code-block';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmMessageImports } from '@spartan-ng/helm/message';
import { HlmSheetImports } from '@spartan-ng/helm/sheet';
import { HlmTrace, HlmTraceImports } from '@spartan-ng/helm/trace';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** The building block for reasoning, tool calls, sources and more. */
const meta = preview.meta({
	title: 'Components/Trace',
	component: HlmTrace,
	decorators: [
		moduleMetadata({
			imports: [
				HlmTraceImports,
				HlmCodeBlockImports,
				NgIcon,
				HlmMessageImports,
				HlmBubbleImports,
				HlmButton,
				RouterLink,
				HlmDialogImports,
				HlmSheetImports,
				HlmBadge,
			],
			providers: [
				provideIcons({ lucideArrowUpRight,
				lucideBrain,
				lucideChevronRight,
				lucideCircle,
				lucideCircleAlert,
				lucideCircleCheck,
				lucideFilePen,
				lucideFilePlus,
				lucideFileText,
				lucideFolderSearch,
				lucideGitBranch,
				lucideGitCommitHorizontal,
				lucideGlobe,
				lucideLoaderCircle,
				lucideSearch,
				lucideTerminal }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
				<hlm-message align="end">
					<hlm-message-content>
						<hlm-bubble align="end" variant="muted">
							<hlm-bubble-content>Why does pnpm install fail in CI?</hlm-bubble-content>
						</hlm-bubble>
					</hlm-message-content>
				</hlm-message>

				<hlm-message>
					<hlm-message-content>
						<hlm-trace class="max-w-sm">
							<hlm-trace-collapsible>
								<button hlmTraceCollapsibleTrigger>
									<hlm-trace-line>
										<hlm-trace-icon>
											<ng-icon name="lucideCircleCheck" />
										</hlm-trace-icon>
										<hlm-trace-title>Thought for 5s</hlm-trace-title>
									</hlm-trace-line>
								</button>
								<hlm-trace-collapsible-content>
									The frozen install fails because package.json was bumped without the lockfile. I'll check the last
									commit.
								</hlm-trace-collapsible-content>
							</hlm-trace-collapsible>

							<hlm-trace-line>
								<hlm-trace-icon>
									<ng-icon name="lucideCircleCheck" />
								</hlm-trace-icon>
								<hlm-trace-title>Ran pnpm --version</hlm-trace-title>
							</hlm-trace-line>

							<hlm-trace-collapsible [expanded]="true">
								<button hlmTraceCollapsibleTrigger>
									<hlm-trace-line>
										<hlm-trace-icon>
											<ng-icon name="lucideCircleCheck" />
										</hlm-trace-icon>
										<hlm-trace-title>Ran git diff --stat HEAD~1 -- package.json pnpm-lock.yaml</hlm-trace-title>
									</hlm-trace-line>
								</button>
								<hlm-trace-collapsible-content>
									<hlm-code-block size="sm">
										<pre hlmCodeBlockContent code=" package.json | 2 +-
			 1 file changed, 1 insertion(+), 1 deletion(-)"></pre>
									</hlm-code-block>
								</hlm-trace-collapsible-content>
							</hlm-trace-collapsible>

							<hlm-trace-line status="error">
								<hlm-trace-icon>
									<ng-icon name="lucideCircleAlert" />
								</hlm-trace-icon>
								<hlm-trace-title>Failed to run pnpm install --frozen-lockfile</hlm-trace-title>
							</hlm-trace-line>

							<hlm-trace-collapsible>
								<button hlmTraceCollapsibleTrigger>
									<hlm-trace-line>
										<hlm-trace-icon>
											<ng-icon name="lucideGlobe" />
										</hlm-trace-icon>
										<hlm-trace-title>Used 2 sources</hlm-trace-title>
									</hlm-trace-line>
								</button>
								<hlm-trace-collapsible-content>
									<hlm-trace>
										<a hlmTraceLine href="https://pnpm.io/settings#minimumreleaseage" target="_blank" rel="noreferrer">
											<hlm-trace-icon>
												<ng-icon name="lucideGlobe" />
											</hlm-trace-icon>
											<hlm-trace-title>
												Settings: minimumReleaseAge | pnpm.io
												<span class="sr-only">(opens in a new tab)</span>
											</hlm-trace-title>
											<hlm-trace-icon>
												<ng-icon name="lucideArrowUpRight" />
											</hlm-trace-icon>
										</a>
										<a hlmTraceLine href="https://angular.dev/guide/signals" target="_blank" rel="noreferrer">
											<hlm-trace-icon>
												<ng-icon name="lucideGlobe" />
											</hlm-trace-icon>
											<hlm-trace-title>
												Angular signals | angular.dev
												<span class="sr-only">(opens in a new tab)</span>
											</hlm-trace-title>
											<hlm-trace-icon>
												<ng-icon name="lucideArrowUpRight" />
											</hlm-trace-icon>
										</a>
									</hlm-trace>
								</hlm-trace-collapsible-content>
							</hlm-trace-collapsible>
						</hlm-trace>
						<p>
							The last commit bumped a version in package.json without updating pnpm-lock.yaml, so the frozen install
							fails. Run pnpm install locally and commit the lockfile.
						</p>
					</hlm-message-content>
				</hlm-message>
			</div>
		`,
	}),
});

export const TraceLine = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideGitBranch" />
					</hlm-trace-icon>
					<hlm-trace-title>Created branch fix/frozen-lockfile</hlm-trace-title>
				</hlm-trace-line>
			</hlm-trace>
		`,
	}),
});

export const Status = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideCircleCheck" />
					</hlm-trace-icon>
					<hlm-trace-title>Ran pnpm install</hlm-trace-title>
				</hlm-trace-line>
				<hlm-trace-line status="error">
					<hlm-trace-icon>
						<ng-icon name="lucideCircleAlert" />
					</hlm-trace-icon>
					<hlm-trace-title>Failed to run pnpm lint</hlm-trace-title>
				</hlm-trace-line>
				<hlm-trace-line status="running">
					<hlm-trace-icon>
						<ng-icon name="lucideLoaderCircle" class="motion-safe:animate-spin" />
					</hlm-trace-icon>
					<hlm-trace-title>Running pnpm build</hlm-trace-title>
				</hlm-trace-line>
				<hlm-trace-line status="pending">
					<hlm-trace-icon>
						<ng-icon name="lucideCircle" />
					</hlm-trace-icon>
					<hlm-trace-title>Run pnpm test</hlm-trace-title>
				</hlm-trace-line>
			</hlm-trace>
		`,
	}),
});

export const Description = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideFilePen" />
					</hlm-trace-icon>
					<hlm-trace-title>Edited components/settings/notification-preferences-form.tsx</hlm-trace-title>
					<hlm-trace-description class="font-mono">+48 -12</hlm-trace-description>
				</hlm-trace-line>
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideTerminal" />
					</hlm-trace-icon>
					<hlm-trace-title>Ran pnpm test</hlm-trace-title>
					<hlm-trace-description>14s</hlm-trace-description>
				</hlm-trace-line>
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideSearch" />
					</hlm-trace-icon>
					<hlm-trace-title>Searched for useChat</hlm-trace-title>
					<hlm-trace-description>8 results</hlm-trace-description>
				</hlm-trace-line>
			</hlm-trace>
		`,
	}),
});

export const Collapsible = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-sm">
				<hlm-trace-collapsible>
					<button hlmTraceCollapsibleTrigger>
						<hlm-trace-line>
							<hlm-trace-icon>
								<ng-icon name="lucideTerminal" />
							</hlm-trace-icon>
							<hlm-trace-title>Ran node --version</hlm-trace-title>
						</hlm-trace-line>
					</button>
					<hlm-trace-collapsible-content>
						<hlm-code-block size="sm">
							<pre hlmCodeBlockContent wrap code="$ node --version
			v24.18.0" class="max-h-64"></pre>
						</hlm-code-block>
					</hlm-trace-collapsible-content>
				</hlm-trace-collapsible>
			</div>
		`,
	}),
});

export const OpenStatus = meta.story({
	render: () => ({
		props: {
			_open: signal(false),
		},
		template: `
			<div class="flex w-full max-w-sm flex-col items-start gap-4">
				<hlm-trace-collapsible [expanded]="true">
					<button hlmTraceCollapsibleTrigger>
						<hlm-trace-line>
							<hlm-trace-icon>
								<ng-icon name="lucideTerminal" />
							</hlm-trace-icon>
							<hlm-trace-title>Ran node --version</hlm-trace-title>
						</hlm-trace-line>
					</button>
					<hlm-trace-collapsible-content>
						<hlm-code-block size="sm">
							<pre hlmCodeBlockContent wrap code="$ node --version
			v24.18.0" class="max-h-64"></pre>
						</hlm-code-block>
					</hlm-trace-collapsible-content>
				</hlm-trace-collapsible>
				<hlm-trace-collapsible [(expanded)]="_open">
					<button hlmTraceCollapsibleTrigger>
						<hlm-trace-line>
							<hlm-trace-icon>
								<ng-icon name="lucideTerminal" />
							</hlm-trace-icon>
							<hlm-trace-title>Ran pnpm --version</hlm-trace-title>
						</hlm-trace-line>
					</button>
					<hlm-trace-collapsible-content>
						<hlm-code-block size="sm">
							<pre hlmCodeBlockContent wrap code="$ pnpm --version
			10.33.4" class="max-h-64"></pre>
						</hlm-code-block>
					</hlm-trace-collapsible-content>
				</hlm-trace-collapsible>
				<button hlmBtn variant="outline" size="sm" (click)="_open.set(!_open())">
					{{ _open() ? 'Hide' : 'Show' }} the pnpm output
				</button>
			</div>
		`,
	}),
});

export const Link = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<a hlmTraceLine routerLink=".">
					<hlm-trace-icon>
						<ng-icon name="lucideFileText" />
					</hlm-trace-icon>
					<hlm-trace-title>Read apps/v4/lib/docs.ts</hlm-trace-title>
					<hlm-trace-icon>
						<ng-icon name="lucideChevronRight" />
					</hlm-trace-icon>
				</a>
				<a hlmTraceLine href="https://spartan.ng/documentation/installation" target="_blank" rel="noreferrer">
					<hlm-trace-icon>
						<ng-icon name="lucideGlobe" />
					</hlm-trace-icon>
					<hlm-trace-title>
						Install spartan/ui | spartan.ng
						<span class="sr-only">(opens in a new tab)</span>
					</hlm-trace-title>
					<hlm-trace-icon>
						<ng-icon name="lucideArrowUpRight" />
					</hlm-trace-icon>
				</a>
			</hlm-trace>
		`,
	}),
});

export const Dialog = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-dialog>
					<button hlmDialogTrigger hlmTraceLine>
						<hlm-trace-icon>
							<ng-icon name="lucideGlobe" />
						</hlm-trace-icon>
						<hlm-trace-title>Searched the web for cache keys</hlm-trace-title>
						<hlm-trace-icon>
							<ng-icon name="lucideChevronRight" />
						</hlm-trace-icon>
					</button>

					<hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:w-7xl">
						<hlm-dialog-header>
							<h3 hlmDialogTitle>Searched the web for cache keys</h3>
							<p hlmDialogDescription>Three results were used in the response.</p>
						</hlm-dialog-header>
						<hlm-trace>
							<a hlmTraceLine href="https://angular.dev/guide/components" target="_blank" rel="noreferrer">
								<hlm-trace-icon>
									<ng-icon name="lucideGlobe" />
								</hlm-trace-icon>
								<hlm-trace-title>
									Angular components
									<span class="sr-only">(opens in a new tab)</span>
								</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideArrowUpRight" />
								</hlm-trace-icon>
							</a>
							<a hlmTraceLine href="https://angular.dev/guide/signals" target="_blank" rel="noreferrer">
								<hlm-trace-icon>
									<ng-icon name="lucideGlobe" />
								</hlm-trace-icon>
								<hlm-trace-title>
									Angular signals
									<span class="sr-only">(opens in a new tab)</span>
								</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideArrowUpRight" />
								</hlm-trace-icon>
							</a>
							<a hlmTraceLine href="https://analogjs.org/docs/features/routing/content" target="_blank" rel="noreferrer">
								<hlm-trace-icon>
									<ng-icon name="lucideGlobe" />
								</hlm-trace-icon>
								<hlm-trace-title>
									Analog content
									<span class="sr-only">(opens in a new tab)</span>
								</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideArrowUpRight" />
								</hlm-trace-icon>
							</a>
						</hlm-trace>
					</hlm-dialog-content>
				</hlm-dialog>
			</hlm-trace>
		`,
	}),
});

export const Sheet = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-sheet>
					<button hlmSheetTrigger side="right" hlmTraceLine>
						<hlm-trace-icon>
							<ng-icon name="lucideFolderSearch" />
						</hlm-trace-icon>
						<hlm-trace-title>Explored 4 files</hlm-trace-title>
						<hlm-trace-icon>
							<ng-icon name="lucideChevronRight" />
						</hlm-trace-icon>
					</button>

					<hlm-sheet-content *hlmSheetPortal="let ctx" class="sm:w-7xl">
						<hlm-sheet-header>
							<h3 hlmSheetTitle>Explored 4 files</h3>
							<p hlmSheetDescription>Files read while preparing the response.</p>
						</hlm-sheet-header>
						<ul class="flex flex-col gap-2 px-6 font-mono text-xs">
							<li>apps/v4/lib/docs.ts</li>
							<li>apps/v4/lib/components.ts</li>
							<li>apps/v4/angular.json</li>
							<li>apps/v4/package.json</li>
						</ul>
					</hlm-sheet-content>
				</hlm-sheet>
			</hlm-trace>
		`,
	}),
});

export const Group = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideSearch" />
					</hlm-trace-icon>
					<hlm-trace-title>Searched for minimumReleaseAge</hlm-trace-title>
				</hlm-trace-line>
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideFileText" />
					</hlm-trace-icon>
					<hlm-trace-title>Read pnpm-workspace.yaml</hlm-trace-title>
				</hlm-trace-line>
				<hlm-trace-line>
					<hlm-trace-icon>
						<ng-icon name="lucideTerminal" />
					</hlm-trace-icon>
					<hlm-trace-title>Ran pnpm install</hlm-trace-title>
				</hlm-trace-line>
			</hlm-trace>
		`,
	}),
});

export const Sources = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-sm">
				<hlm-trace-collapsible [expanded]="true">
					<button hlmTraceCollapsibleTrigger>
						<hlm-trace-line>
							<hlm-trace-icon>
								<ng-icon name="lucideGlobe" />
							</hlm-trace-icon>
							<hlm-trace-title>Used 3 sources</hlm-trace-title>
						</hlm-trace-line>
					</button>
					<hlm-trace-collapsible-content>
						<hlm-trace>
							<a hlmTraceLine href="https://angular.dev/guide/components" target="_blank" rel="noreferrer">
								<hlm-trace-icon>
									<ng-icon name="lucideGlobe" />
								</hlm-trace-icon>
								<hlm-trace-title>
									Angular components | angular.dev
									<span class="sr-only">(opens in a new tab)</span>
								</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideArrowUpRight" />
								</hlm-trace-icon>
							</a>
							<a hlmTraceLine href="https://angular.dev/guide/signals" target="_blank" rel="noreferrer">
								<hlm-trace-icon>
									<ng-icon name="lucideGlobe" />
								</hlm-trace-icon>
								<hlm-trace-title>
									Angular signals | angular.dev
									<span class="sr-only">(opens in a new tab)</span>
								</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideArrowUpRight" />
								</hlm-trace-icon>
							</a>
							<a hlmTraceLine href="https://pnpm.io/settings#minimumreleaseage" target="_blank" rel="noreferrer">
								<hlm-trace-icon>
									<ng-icon name="lucideGlobe" />
								</hlm-trace-icon>
								<hlm-trace-title>
									Settings: minimumReleaseAge | pnpm.io
									<span class="sr-only">(opens in a new tab)</span>
								</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideArrowUpRight" />
								</hlm-trace-icon>
							</a>
						</hlm-trace>
					</hlm-trace-collapsible-content>
				</hlm-trace-collapsible>
			</div>
		`,
	}),
});

export const ChainOfThought = meta.story({
	name: 'Chain of Thought',
	render: () => ({
		template: `
			<div class="w-full max-w-sm">
				<hlm-trace-collapsible [expanded]="true">
					<button hlmTraceCollapsibleTrigger>
						<hlm-trace-line status="running">
							<hlm-trace-title>Looking into the slow deploy</hlm-trace-title>
						</hlm-trace-line>
					</button>
					<hlm-trace-collapsible-content>
						<hlm-trace>
							<hlm-trace-collapsible>
								<button hlmTraceCollapsibleTrigger>
									<hlm-trace-line>
										<hlm-trace-icon>
											<ng-icon name="lucideSearch" />
										</hlm-trace-icon>
										<hlm-trace-title>Searched for the checkout build log</hlm-trace-title>
									</hlm-trace-line>
								</button>
								<hlm-trace-collapsible-content contentInnerClasses="flex flex-wrap gap-1.5">
									<span hlmBadge variant="secondary">analogjs.org</span>
									<span hlmBadge variant="secondary">github.com</span>
								</hlm-trace-collapsible-content>
							</hlm-trace-collapsible>
							<a routerLink="." fragment="chain-of-thought" hlmTraceLine>
								<hlm-trace-icon>
									<ng-icon name="lucideFileText" />
								</hlm-trace-icon>
								<hlm-trace-title>Read the last twelve deploys</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideChevronRight" />
								</hlm-trace-icon>
							</a>
							<hlm-trace-collapsible>
								<button hlmTraceCollapsibleTrigger>
									<hlm-trace-line status="running">
										<hlm-trace-icon>
											<ng-icon name="lucideSearch" />
										</hlm-trace-icon>
										<hlm-trace-title>Searching for the cache key</hlm-trace-title>
									</hlm-trace-line>
								</button>
								<hlm-trace-collapsible-content>
									<hlm-code-block size="sm">
										<pre hlmCodeBlockContent wrap code="cache key image optimization"></pre>
									</hlm-code-block>
								</hlm-trace-collapsible-content>
							</hlm-trace-collapsible>
						</hlm-trace>
					</hlm-trace-collapsible-content>
				</hlm-trace-collapsible>
			</div>
		`,
	}),
});

export const Commit = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-trace-collapsible [expanded]="true">
					<button hlmTraceCollapsibleTrigger>
						<hlm-trace-line>
							<hlm-trace-icon>
								<ng-icon name="lucideGitCommitHorizontal" />
							</hlm-trace-icon>
							<hlm-trace-title>Committed a1b2c3: Fix the login redirect</hlm-trace-title>
						</hlm-trace-line>
					</button>
					<hlm-trace-collapsible-content>
						<hlm-trace>
							<hlm-sheet>
								<button hlmSheetTrigger side="right" hlmTraceLine>
									<hlm-trace-icon>
										<ng-icon name="lucideFilePen" />
									</hlm-trace-icon>
									<hlm-trace-title>Edited app/login/page.tsx</hlm-trace-title>
									<hlm-trace-description class="font-mono">+2 -2</hlm-trace-description>
								</button>
								<hlm-sheet-content *hlmSheetPortal="let ctx" class="sm:w-7xl">
									<hlm-sheet-header>
										<h3 hlmSheetTitle>app/login/page.tsx</h3>
										<p hlmSheetDescription>Edited · +2 -2</p>
									</hlm-sheet-header>
									<pre
										class="bg-muted text-foreground mx-6 overflow-x-auto rounded-md p-3 font-mono text-xs"
									><code>{{ '- redirect(\\'/dashboard\\')\\n+ redirect(\\'/projects\\')' }}</code></pre>
								</hlm-sheet-content>
							</hlm-sheet>
							<hlm-sheet>
								<button hlmSheetTrigger side="right" hlmTraceLine>
									<hlm-trace-icon>
										<ng-icon name="lucideFilePlus" />
									</hlm-trace-icon>
									<hlm-trace-title>Added lib/auth/redirect.ts</hlm-trace-title>
									<hlm-trace-description class="font-mono">+7 -0</hlm-trace-description>
								</button>
								<hlm-sheet-content *hlmSheetPortal="let ctx" class="sm:w-7xl">
									<hlm-sheet-header>
										<h3 hlmSheetTitle>lib/auth/redirect.ts</h3>
										<p hlmSheetDescription>Added · +7 -0</p>
									</hlm-sheet-header>
									<pre
										class="bg-muted text-foreground mx-6 overflow-x-auto rounded-md p-3 font-mono text-xs"
									><code>{{ '+ export function redirect(to: string) {\\n+   return { to };\\n+ }' }}</code></pre>
								</hlm-sheet-content>
							</hlm-sheet>
						</hlm-trace>
					</hlm-trace-collapsible-content>
				</hlm-trace-collapsible>
			</hlm-trace>
		`,
	}),
});

export const WholeTurn = meta.story({
	render: () => ({
		template: `
			<hlm-trace class="max-w-sm">
				<hlm-trace-collapsible [expanded]="true">
					<button hlmTraceCollapsibleTrigger>
						<hlm-trace-line status="error">
							<hlm-trace-title>Worked for 2m 4s, 1 command failed</hlm-trace-title>
						</hlm-trace-line>
					</button>
					<hlm-trace-collapsible-content>
						<hlm-trace>
							<hlm-trace-collapsible>
								<button hlmTraceCollapsibleTrigger>
									<hlm-trace-line>
										<hlm-trace-icon>
											<ng-icon name="lucideBrain" />
										</hlm-trace-icon>
										<hlm-trace-title>Thought</hlm-trace-title>
										<hlm-trace-description>12s</hlm-trace-description>
									</hlm-trace-line>
								</button>
								<hlm-trace-collapsible-content>
									I'll check the installed Node and pnpm versions before touching the lockfile.
								</hlm-trace-collapsible-content>
							</hlm-trace-collapsible>

							<hlm-trace-collapsible [expanded]="true">
								<button hlmTraceCollapsibleTrigger>
									<hlm-trace-line status="error">
										<hlm-trace-icon>
											<ng-icon name="lucideTerminal" />
										</hlm-trace-icon>
										<hlm-trace-title>Ran 2 commands, 1 failed</hlm-trace-title>
									</hlm-trace-line>
								</button>
								<hlm-trace-collapsible-content>
									<hlm-trace>
										<hlm-trace-line>
											<hlm-trace-icon>
												<ng-icon name="lucideTerminal" />
											</hlm-trace-icon>
											<hlm-trace-title>Ran node --version</hlm-trace-title>
										</hlm-trace-line>
										<hlm-trace-collapsible>
											<button hlmTraceCollapsibleTrigger>
												<hlm-trace-line status="error">
													<hlm-trace-icon>
														<ng-icon name="lucideCircleAlert" />
													</hlm-trace-icon>
													<hlm-trace-title>Failed to run pnpm --version</hlm-trace-title>
												</hlm-trace-line>
											</button>
											<hlm-trace-collapsible-content>
												<hlm-code-block variant="destructive" size="sm">
													<pre hlmCodeBlockContent wrap code="command not found: pnpm" class="max-h-64"></pre>
												</hlm-code-block>
											</hlm-trace-collapsible-content>
										</hlm-trace-collapsible>
									</hlm-trace>
								</hlm-trace-collapsible-content>
							</hlm-trace-collapsible>

							<p class="text-muted-foreground text-sm">Node is installed and pnpm is not. Reading the docs config.</p>

							<a hlmTraceLine routerLink="." fragment="whole-turn">
								<hlm-trace-icon>
									<ng-icon name="lucideFileText" />
								</hlm-trace-icon>
								<hlm-trace-title>Read apps/v4/lib/docs.ts</hlm-trace-title>
								<hlm-trace-icon>
									<ng-icon name="lucideChevronRight" />
								</hlm-trace-icon>
							</a>
						</hlm-trace>
					</hlm-trace-collapsible-content>
				</hlm-trace-collapsible>
			</hlm-trace>
		`,
	}),
});
