import { Component, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideDownload, lucideTerminal, lucideWrapText } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCodeBlock, HlmCodeBlockImports } from '@spartan-ng/helm/code-block';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * Displays code, terminal output and diffs with an optional header, line numbers and a copy
 * button.
 */
const meta = preview.meta({
	title: 'Components/Code Block',
	component: HlmCodeBlock,
	decorators: [
		moduleMetadata({
			imports: [HlmCodeBlockImports, HlmButton, NgIcon],
			providers: [provideIcons({ lucideDownload, lucideTerminal, lucideWrapText })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			_wrap: signal(false),
			_code: `import { Component, input } from '@angular/core';

			@Component({
			  selector: 'app-hello',
			  template: \`<p>Hello, {{ name() }}!</p>\`,
			})
			export class HelloComponent {
			  readonly name = input('Angular');
			}`,
			_download(value: string, filename: string): void {
				const url = URL.createObjectURL(new Blob([value], { type: 'text/plain' }));
				const link = document.createElement('a');
				link.href = url;
				link.download = filename;
				link.click();
				URL.revokeObjectURL(url);
			},
		},
		template: `
			<div class="w-full max-w-lg">
				<hlm-code-block>
					<hlm-code-block-header>
						<hlm-code-block-title>app/hello.component.ts</hlm-code-block-title>
						<hlm-code-block-actions>
							<button
								hlmBtn
								variant="ghost"
								size="icon-xs"
								aria-label="Wrap lines"
								[attr.aria-pressed]="_wrap()"
								(click)="_wrap.set(!_wrap())"
							>
								<ng-icon name="lucideWrapText" />
							</button>
							<button
								hlmBtn
								variant="ghost"
								size="icon-xs"
								aria-label="Download"
								(click)="_download(_code, 'hello.component.ts')"
							>
								<ng-icon name="lucideDownload" />
							</button>
							<button hlmCodeBlockCopyButton [value]="_code"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent [code]="_code" [wrap]="_wrap()"></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const Basic = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<pre hlmCodeBlockContent>{{ '$ pnpm build\\n> ng build\\n\\n✔ Browser application bundle generation complete.\\n\\nInitial chunk files | Names     |  Raw size\\npolyfills.js        | polyfills |  34.52 kB\\nmain.js             | main      | 210.45 kB\\n\\nOutput location: dist/app' }}</pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const Header = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<hlm-code-block-header>
						<hlm-code-block-title>
							<ng-icon name="lucideTerminal" />
							Terminal
						</hlm-code-block-title>
						<hlm-code-block-actions>
							<button hlmCodeBlockCopyButton value="pnpm add -D @spartan-ng/cli"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent>{{ '$ undefined\\nPackages: +14\\nProgress: resolved 412, reused 398, downloaded 14, added 14, done\\nDone in 2.8s using pnpm v10.18.0' }}</pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const Actions = meta.story({
	render: () => ({
		props: {
			_wrap: signal(false),
			_download(value: string, filename: string): void {
				const url = URL.createObjectURL(new Blob([value], { type: 'text/plain' }));
				const link = document.createElement('a');
				link.href = url;
				link.download = filename;
				link.click();
				URL.revokeObjectURL(url);
			},
		},
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<hlm-code-block-header>
						<hlm-code-block-title>
							<ng-icon name="lucideTerminal" />
							Terminal
						</hlm-code-block-title>
						<hlm-code-block-actions>
							<button
								hlmBtn
								variant="ghost"
								size="icon-xs"
								aria-label="Wrap lines"
								[attr.aria-pressed]="_wrap()"
								(click)="_wrap.set(!_wrap())"
							>
								<ng-icon name="lucideWrapText" />
							</button>
							<button
								hlmBtn
								variant="ghost"
								size="icon-xs"
								aria-label="Download"
								(click)="_download('$ pnpm lint\\napps/web/src/app/message-list.component.ts\\n  18:22  error    Unsafe call of an \`any\` typed value  @typescript-eslint/no-unsafe-call\\n  42:7   warning  \\'scrollToBottom\\' is assigned a value but never used  @typescript-eslint/no-unused-vars\\n\\n✖ 2 problems (1 error, 1 warning)', 'lint.log')"
							>
								<ng-icon name="lucideDownload" />
							</button>
							<button hlmCodeBlockCopyButton value="$ pnpm lint
			apps/web/src/app/message-list.component.ts
			  18:22  error    Unsafe call of an \`any\` typed value  @typescript-eslint/no-unsafe-call
			  42:7   warning  'scrollToBottom' is assigned a value but never used  @typescript-eslint/no-unused-vars

			✖ 2 problems (1 error, 1 warning)"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent code="$ pnpm lint
			apps/web/src/app/message-list.component.ts
			  18:22  error    Unsafe call of an \`any\` typed value  @typescript-eslint/no-unsafe-call
			  42:7   warning  'scrollToBottom' is assigned a value but never used  @typescript-eslint/no-unused-vars

			✖ 2 problems (1 error, 1 warning)" [wrap]="_wrap()"></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const FloatingActions = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<hlm-code-block-actions>
						<button hlmCodeBlockCopyButton value="$ pnpm add @spartan-ng/brain
			Progress: resolved 412, reused 398, downloaded 14, added 14, done
			dependencies:
			+ @angular/cdk 20.2.0
			+ @spartan-ng/brain 1.0.0
			+ @spartan-ng/helm 1.0.0
			Done in 2.8s using pnpm v10.18.0"></button>
					</hlm-code-block-actions>
					<pre hlmCodeBlockContent code="$ pnpm add @spartan-ng/brain
			Progress: resolved 412, reused 398, downloaded 14, added 14, done
			dependencies:
			+ @angular/cdk 20.2.0
			+ @spartan-ng/brain 1.0.0
			+ @spartan-ng/helm 1.0.0
			Done in 2.8s using pnpm v10.18.0"></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const LineNumbers = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<pre hlmCodeBlockContent code="{
			  &quot;name&quot;: &quot;chat&quot;,
			  &quot;private&quot;: true,
			  &quot;scripts&quot;: {
			    &quot;start&quot;: &quot;ng serve&quot;,
			    &quot;build&quot;: &quot;ng build&quot;
			  }
			}" lineNumbers></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const StartLine = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<hlm-code-block-header>
						<hlm-code-block-title>app/dashboard/dashboard.component.ts</hlm-code-block-title>
						<hlm-code-block-actions>
							<button hlmCodeBlockCopyButton value="  if (!this._session) {
			    this._router.navigate(['/login']);
			  }

			  return this._db.project.findMany({
			    where: { ownerId: this._session.userId },
			    orderBy: { updatedAt: 'desc' },
			  });
			}"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent code="  if (!this._session) {
			    this._router.navigate(['/login']);
			  }

			  return this._db.project.findMany({
			    where: { ownerId: this._session.userId },
			    orderBy: { updatedAt: 'desc' },
			  });
			}" lineNumbers [startLine]="10"></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const Wrap = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-md gap-4">
				<hlm-code-block>
					<pre hlmCodeBlockContent code="Error: NG0100: ExpressionChangedAfterItHasBeenCheckedError: Expression has changed after it was checked. Previous value: 'Angular'. Current value: 'Angular 20'. Find more at https://angular.dev/errors/NG0100"></pre>
				</hlm-code-block>
				<hlm-code-block>
					<pre hlmCodeBlockContent code="Error: NG0100: ExpressionChangedAfterItHasBeenCheckedError: Expression has changed after it was checked. Previous value: 'Angular'. Current value: 'Angular 20'. Find more at https://angular.dev/errors/NG0100" wrap></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const HighlightedLines = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<pre hlmCodeBlockContent lineNumbers>
						<span hlmCodeBlockLine variant="default">{{ '{' {{ '}' }}{{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">  "projects": {{ '{' {{ '}' }}{{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">    "app": {{ '{' {{ '}' }}{{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">      "architect": {{ '{' {{ '}' }}{{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">        "build": {{ '{' {{ '}' }}{{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">          "options": {{ '{' {{ '}' }}{{ '}' }}</span>
						<span hlmCodeBlockLine variant="highlighted">            "outputPath": "dist/app",</span>
						<span hlmCodeBlockLine variant="default">            "index": "src/index.html",</span>
						<span hlmCodeBlockLine variant="highlighted">            "browser": "src/main.ts"</span>
						<span hlmCodeBlockLine variant="default">          {{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">        {{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">      {{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">    {{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">  {{ '}' }}</span>
						<span hlmCodeBlockLine variant="default">{{ '}' }}</span>
					</pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const Diff = meta.story({
	render: () => {
		const _lines = [
				{ text: 'export class GreetingComponent {', variant: 'default' },
				{ text: '  protected readonly greeting = "Hello, " + name;', variant: 'removed' },
				{
					text: '  protected readonly greeting = computed(() => `Hello, ${name()}! Welcome back.`);',
					variant: 'added',
				},
				{ text: "  readonly name = input('Angular');", variant: 'default' },
				{ text: '}', variant: 'default' },
			];
		const _code = _lines.map((line) => line.text).join('\n');
		return {
			props: {
				_lines,
				_code,
			},
			template: `
				<div class="w-full max-w-md">
					<hlm-code-block>
						<hlm-code-block-header>
							<hlm-code-block-title>app/greeting.component.ts</hlm-code-block-title>
							<hlm-code-block-actions>
								<button hlmCodeBlockCopyButton [value]="_code"></button>
							</hlm-code-block-actions>
						</hlm-code-block-header>
						<pre hlmCodeBlockContent>
							@for (line of _lines; track $index) {
								<span hlmCodeBlockLine [variant]="line.variant">{{ line.text }}</span>
							}
						</pre>
					</hlm-code-block>
				</div>
			`,
		};
	},
});

export const Height = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<hlm-code-block-header>
						<hlm-code-block-title>Logs</hlm-code-block-title>
						<hlm-code-block-actions>
							<button hlmCodeBlockCopyButton value="[01] GET /api/health 200 in 12ms
			[02] GET /api/health 200 in 19ms
			[03] GET /api/health 200 in 26ms
			[04] GET /api/health 200 in 33ms
			[05] GET /api/health 200 in 40ms
			[06] GET /api/health 200 in 47ms
			[07] GET /api/health 200 in 14ms
			[08] GET /api/health 200 in 21ms
			[09] GET /api/health 200 in 28ms
			[10] GET /api/health 200 in 35ms
			[11] GET /api/health 200 in 42ms
			[12] GET /api/health 200 in 49ms
			[13] GET /api/health 200 in 16ms
			[14] GET /api/health 200 in 23ms
			[15] GET /api/health 200 in 30ms
			[16] GET /api/health 200 in 37ms
			[17] GET /api/health 200 in 44ms
			[18] GET /api/health 200 in 51ms
			[19] GET /api/health 200 in 18ms
			[20] GET /api/health 200 in 25ms
			[21] GET /api/health 200 in 32ms
			[22] GET /api/health 200 in 39ms
			[23] GET /api/health 200 in 46ms
			[24] GET /api/health 200 in 53ms
			[25] GET /api/health 200 in 20ms
			[26] GET /api/health 200 in 27ms
			[27] GET /api/health 200 in 34ms
			[28] GET /api/health 200 in 41ms
			[29] GET /api/health 200 in 48ms
			[30] GET /api/health 200 in 55ms
			[31] GET /api/health 200 in 22ms
			[32] GET /api/health 200 in 29ms
			[33] GET /api/health 200 in 36ms
			[34] GET /api/health 200 in 43ms
			[35] GET /api/health 200 in 50ms
			[36] GET /api/health 200 in 57ms
			[37] GET /api/health 200 in 24ms
			[38] GET /api/health 200 in 31ms
			[39] GET /api/health 200 in 38ms
			[40] GET /api/health 200 in 45ms"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent code="[01] GET /api/health 200 in 12ms
			[02] GET /api/health 200 in 19ms
			[03] GET /api/health 200 in 26ms
			[04] GET /api/health 200 in 33ms
			[05] GET /api/health 200 in 40ms
			[06] GET /api/health 200 in 47ms
			[07] GET /api/health 200 in 14ms
			[08] GET /api/health 200 in 21ms
			[09] GET /api/health 200 in 28ms
			[10] GET /api/health 200 in 35ms
			[11] GET /api/health 200 in 42ms
			[12] GET /api/health 200 in 49ms
			[13] GET /api/health 200 in 16ms
			[14] GET /api/health 200 in 23ms
			[15] GET /api/health 200 in 30ms
			[16] GET /api/health 200 in 37ms
			[17] GET /api/health 200 in 44ms
			[18] GET /api/health 200 in 51ms
			[19] GET /api/health 200 in 18ms
			[20] GET /api/health 200 in 25ms
			[21] GET /api/health 200 in 32ms
			[22] GET /api/health 200 in 39ms
			[23] GET /api/health 200 in 46ms
			[24] GET /api/health 200 in 53ms
			[25] GET /api/health 200 in 20ms
			[26] GET /api/health 200 in 27ms
			[27] GET /api/health 200 in 34ms
			[28] GET /api/health 200 in 41ms
			[29] GET /api/health 200 in 48ms
			[30] GET /api/health 200 in 55ms
			[31] GET /api/health 200 in 22ms
			[32] GET /api/health 200 in 29ms
			[33] GET /api/health 200 in 36ms
			[34] GET /api/health 200 in 43ms
			[35] GET /api/health 200 in 50ms
			[36] GET /api/health 200 in 57ms
			[37] GET /api/health 200 in 24ms
			[38] GET /api/health 200 in 31ms
			[39] GET /api/health 200 in 38ms
			[40] GET /api/health 200 in 45ms" class="scroll-fade-y max-h-64"></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const Size = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-md gap-4">
				<hlm-code-block>
					<hlm-code-block-header>
						<hlm-code-block-title>
							<ng-icon name="lucideTerminal" />
							Terminal
						</hlm-code-block-title>
						<hlm-code-block-actions>
							<button hlmCodeBlockCopyButton value="$ pnpm add @spartan-ng/brain
			Progress: resolved 412, reused 398, downloaded 14, added 14, done
			Done in 2.8s using pnpm v10.18.0"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent code="$ pnpm add @spartan-ng/brain
			Progress: resolved 412, reused 398, downloaded 14, added 14, done
			Done in 2.8s using pnpm v10.18.0"></pre>
				</hlm-code-block>
				<hlm-code-block size="sm">
					<hlm-code-block-header>
						<hlm-code-block-title>
							<ng-icon name="lucideTerminal" />
							Terminal
						</hlm-code-block-title>
						<hlm-code-block-actions>
							<button hlmCodeBlockCopyButton value="$ pnpm add @spartan-ng/brain
			Progress: resolved 412, reused 398, downloaded 14, added 14, done
			Done in 2.8s using pnpm v10.18.0"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent code="$ pnpm add @spartan-ng/brain
			Progress: resolved 412, reused 398, downloaded 14, added 14, done
			Done in 2.8s using pnpm v10.18.0" wrap></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});

export const Destructive = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block variant="destructive">
					<hlm-code-block-header>
						<hlm-code-block-title>Error</hlm-code-block-title>
						<hlm-code-block-actions>
							<button hlmCodeBlockCopyButton value="TypeError: Cannot read properties of undefined (reading 'pipe')
			    at MessageListComponent.ngOnInit (app/message-list.component.ts:18:22)
			    at callHook (core.mjs:16305:18)"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent code="TypeError: Cannot read properties of undefined (reading 'pipe')
			    at MessageListComponent.ngOnInit (app/message-list.component.ts:18:22)
			    at callHook (core.mjs:16305:18)" wrap></pre>
				</hlm-code-block>
			</div>
		`,
	}),
});
