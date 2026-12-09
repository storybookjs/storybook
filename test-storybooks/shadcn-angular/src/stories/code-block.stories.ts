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

export const Demo = meta.story(() => ({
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
}));

export const Basic = meta.story(() => ({
	props: {
		_output: `$ pnpm build
> ng build

✔ Browser application bundle generation complete.

Initial chunk files | Names     |  Raw size
polyfills.js        | polyfills |  34.52 kB
main.js             | main      | 210.45 kB

Output location: dist/app`,
	},
	template: `
		<div class="w-full max-w-md">
			<hlm-code-block>
				<pre hlmCodeBlockContent>{{ _output }}</pre>
			</hlm-code-block>
		</div>
	`,
}));

export const Header = meta.story(() => {
	const _command = 'pnpm add -D @spartan-ng/cli';
	const _output = `$ ${_command}
Packages: +14
Progress: resolved 412, reused 398, downloaded 14, added 14, done
Done in 2.8s using pnpm v10.18.0`;
	return {
		props: {
			_command,
			_output,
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
							<button hlmCodeBlockCopyButton [value]="_command"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent>{{ _output }}</pre>
				</hlm-code-block>
			</div>
		`,
	};
});

export const Actions = meta.story(() => ({
	props: {
		_output: `$ pnpm lint
apps/web/src/app/message-list.component.ts
  18:22  error    Unsafe call of an \`any\` typed value  @typescript-eslint/no-unsafe-call
  42:7   warning  'scrollToBottom' is assigned a value but never used  @typescript-eslint/no-unused-vars

✖ 2 problems (1 error, 1 warning)`,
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
							(click)="_download(_output, 'lint.log')"
						>
							<ng-icon name="lucideDownload" />
						</button>
						<button hlmCodeBlockCopyButton [value]="_output"></button>
					</hlm-code-block-actions>
				</hlm-code-block-header>
				<pre hlmCodeBlockContent [code]="_output" [wrap]="_wrap()"></pre>
			</hlm-code-block>
		</div>
	`,
}));

export const FloatingActions = meta.story(() => ({
	props: {
		_output: `$ pnpm add @spartan-ng/brain
Progress: resolved 412, reused 398, downloaded 14, added 14, done
dependencies:
+ @angular/cdk 20.2.0
+ @spartan-ng/brain 1.0.0
+ @spartan-ng/helm 1.0.0
Done in 2.8s using pnpm v10.18.0`,
	},
	template: `
		<div class="w-full max-w-md">
			<hlm-code-block>
				<hlm-code-block-actions>
					<button hlmCodeBlockCopyButton [value]="_output"></button>
				</hlm-code-block-actions>
				<pre hlmCodeBlockContent [code]="_output"></pre>
			</hlm-code-block>
		</div>
	`,
}));

export const LineNumbers = meta.story(() => ({
	props: {
		_code: `{
  "name": "chat",
  "private": true,
  "scripts": {
    "start": "ng serve",
    "build": "ng build"
  }
}`,
	},
	template: `
		<div class="w-full max-w-md">
			<hlm-code-block>
				<pre hlmCodeBlockContent [code]="_code" lineNumbers></pre>
			</hlm-code-block>
		</div>
	`,
}));

export const StartLine = meta.story(() => {
	const _code = `  if (!_session) {
    _router.navigate(['/login']);
  }

  return _db.project.findMany({
    where: { ownerId: _session.userId },
    orderBy: { updatedAt: 'desc' },
  });
}`;
	return {
		props: {
			_code,
		},
		template: `
			<div class="w-full max-w-md">
				<hlm-code-block>
					<hlm-code-block-header>
						<hlm-code-block-title>app/dashboard/dashboard.component.ts</hlm-code-block-title>
						<hlm-code-block-actions>
							<button hlmCodeBlockCopyButton [value]="_code"></button>
						</hlm-code-block-actions>
					</hlm-code-block-header>
					<pre hlmCodeBlockContent [code]="_code" lineNumbers [startLine]="10"></pre>
				</hlm-code-block>
			</div>
		`,
	};
});

export const Wrap = meta.story(() => ({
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
}));

export const HighlightedLines = meta.story(() => ({
	template: `
		<div class="w-full max-w-md">
			<hlm-code-block>
				<pre hlmCodeBlockContent lineNumbers>
					<span hlmCodeBlockLine variant="default">&#123;</span>
					<span hlmCodeBlockLine variant="default">  "projects": &#123;</span>
					<span hlmCodeBlockLine variant="default">    "app": &#123;</span>
					<span hlmCodeBlockLine variant="default">      "architect": &#123;</span>
					<span hlmCodeBlockLine variant="default">        "build": &#123;</span>
					<span hlmCodeBlockLine variant="default">          "options": &#123;</span>
					<span hlmCodeBlockLine variant="highlighted">            "outputPath": "dist/app",</span>
					<span hlmCodeBlockLine variant="default">            "index": "src/index.html",</span>
					<span hlmCodeBlockLine variant="highlighted">            "browser": "src/main.ts"</span>
					<span hlmCodeBlockLine variant="default">          &#125;</span>
					<span hlmCodeBlockLine variant="default">        &#125;</span>
					<span hlmCodeBlockLine variant="default">      &#125;</span>
					<span hlmCodeBlockLine variant="default">    &#125;</span>
					<span hlmCodeBlockLine variant="default">  &#125;</span>
					<span hlmCodeBlockLine variant="default">&#125;</span>
				</pre>
			</hlm-code-block>
		</div>
	`,
}));

export const Diff = meta.story(() => {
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
});

export const Height = meta.story(() => ({
	props: {
		_logs: Array.from(
				{ length: 40 },
				(_, index) =>
					`[${String(index + 1).padStart(2, '0')}] GET /api/health 200 in ${12 + Math.floor(index / 6) * 2 + (index % 6) * 7}ms`,
			).join('\n'),
	},
	template: `
		<div class="w-full max-w-md">
			<hlm-code-block>
				<hlm-code-block-header>
					<hlm-code-block-title>Logs</hlm-code-block-title>
					<hlm-code-block-actions>
						<button hlmCodeBlockCopyButton [value]="_logs"></button>
					</hlm-code-block-actions>
				</hlm-code-block-header>
				<pre hlmCodeBlockContent [code]="_logs" class="scroll-fade-y max-h-64"></pre>
			</hlm-code-block>
		</div>
	`,
}));

export const Size = meta.story(() => ({
	props: {
		_output: `$ pnpm add @spartan-ng/brain
Progress: resolved 412, reused 398, downloaded 14, added 14, done
Done in 2.8s using pnpm v10.18.0`,
	},
	template: `
		<div class="grid w-full max-w-md gap-4">
			<hlm-code-block>
				<hlm-code-block-header>
					<hlm-code-block-title>
						<ng-icon name="lucideTerminal" />
						Terminal
					</hlm-code-block-title>
					<hlm-code-block-actions>
						<button hlmCodeBlockCopyButton [value]="_output"></button>
					</hlm-code-block-actions>
				</hlm-code-block-header>
				<pre hlmCodeBlockContent [code]="_output"></pre>
			</hlm-code-block>
			<hlm-code-block size="sm">
				<hlm-code-block-header>
					<hlm-code-block-title>
						<ng-icon name="lucideTerminal" />
						Terminal
					</hlm-code-block-title>
					<hlm-code-block-actions>
						<button hlmCodeBlockCopyButton [value]="_output"></button>
					</hlm-code-block-actions>
				</hlm-code-block-header>
				<pre hlmCodeBlockContent [code]="_output" wrap></pre>
			</hlm-code-block>
		</div>
	`,
}));

export const Destructive = meta.story(() => ({
	props: {
		_error: `TypeError: Cannot read properties of undefined (reading 'pipe')
    at MessageListComponent.ngOnInit (app/message-list.component.ts:18:22)
    at callHook (core.mjs:16305:18)`,
	},
	template: `
		<div class="w-full max-w-md">
			<hlm-code-block variant="destructive">
				<hlm-code-block-header>
					<hlm-code-block-title>Error</hlm-code-block-title>
					<hlm-code-block-actions>
						<button hlmCodeBlockCopyButton [value]="_error"></button>
					</hlm-code-block-actions>
				</hlm-code-block-header>
				<pre hlmCodeBlockContent [code]="_error" wrap></pre>
			</hlm-code-block>
		</div>
	`,
}));
