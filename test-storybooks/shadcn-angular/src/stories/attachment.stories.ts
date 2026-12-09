import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideCheck,
	lucideClock,
	lucideCopy,
	lucideFileCode,
	lucideFileSearch,
	lucideFileText,
	lucideFileWarning,
	lucideRefreshCw,
	lucideTable,
	lucideX,
} from '@ng-icons/lucide';
import { HlmAttachmentGroup, HlmAttachmentImports } from '@spartan-ng/helm/attachment';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays file and image attachments with media, metadata, upload state, and actions. */
const meta = preview.meta({
	title: 'Components/Attachment',
	component: HlmAttachmentGroup,
	decorators: [
		moduleMetadata({
			imports: [HlmAttachmentImports, HlmSpinner, NgIcon, HlmDialogImports],
			providers: [
				provideIcons({ lucideCheck,
				lucideClock,
				lucideCopy,
				lucideFileCode,
				lucideFileSearch,
				lucideFileText,
				lucideFileWarning,
				lucideRefreshCw,
				lucideTable,
				lucideX }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-3 py-12">
				<div hlmAttachmentGroup>
					<div hlmAttachment orientation="vertical">
						<div hlmAttachmentMedia variant="image">
							<img src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&amp;auto=format&amp;fit=crop&amp;q=80" alt="Workspace" />
						</div>
						<div hlmAttachmentContent>
							<span hlmAttachmentTitle>workspace.png</span>
							<span hlmAttachmentDescription>PNG · 820 KB</span>
						</div>
					</div>
					<div hlmAttachment orientation="vertical">
						<div hlmAttachmentMedia variant="image">
							<img src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&amp;auto=format&amp;fit=crop&amp;q=80" alt="Desk" />
						</div>
						<div hlmAttachmentContent>
							<span hlmAttachmentTitle>desk-reference.jpg</span>
							<span hlmAttachmentDescription>JPG · 1.1 MB</span>
						</div>
					</div>
					<div hlmAttachment orientation="vertical">
						<div hlmAttachmentMedia variant="image">
							<img src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&amp;auto=format&amp;fit=crop&amp;q=80" alt="Office" />
						</div>
						<div hlmAttachmentContent>
							<span hlmAttachmentTitle>office-reference.jpg</span>
							<span hlmAttachmentDescription>JPG · 940 KB</span>
						</div>
					</div>
				</div>

				<div hlmAttachment state="uploading" class="w-full">
					<div hlmAttachmentMedia>
						<hlm-spinner />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>sales-dashboard.pdf</span>
						<span hlmAttachmentDescription>Uploading · 64%</span>
					</div>
					<div hlmAttachmentActions>
						<button hlmAttachmentAction aria-label="Cancel upload">
							<ng-icon name="lucideX" />
						</button>
					</div>
				</div>

				<div hlmAttachment class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideFileCode" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>message-renderer.tsx</span>
						<span hlmAttachmentDescription>TypeScript · 12 KB</span>
					</div>
					<div hlmAttachmentActions>
						<button hlmAttachmentAction aria-label="Remove message-renderer.tsx">
							<ng-icon name="lucideX" />
						</button>
					</div>
				</div>
			</div>
		`,
	}),
});

export const Image = meta.story({
	render: () => ({
		template: `
			<div class="block w-full min-w-0">
				<div class="mx-auto w-full max-w-sm py-12">
					<div hlmAttachmentGroup class="w-full">
						<div hlmAttachment orientation="vertical">
							<div hlmAttachmentMedia variant="image">
								<img src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&amp;auto=format&amp;fit=crop&amp;q=80" alt="Workspace" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>workspace.png</span>
								<span hlmAttachmentDescription>PNG · 820 KB</span>
							</div>
							<div hlmAttachmentActions>
								<button hlmAttachmentAction [attr.aria-label]="'Remove workspace.png'">
									<ng-icon name="lucideX" />
								</button>
							</div>
							<a
								hlmAttachmentTrigger
								[type]="null"
								href="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&amp;auto=format&amp;fit=crop&amp;q=80"
								target="_blank"
								rel="noreferrer"
								[attr.aria-label]="'Open workspace.png'"
							></a>
						</div>
						<div hlmAttachment orientation="vertical">
							<div hlmAttachmentMedia variant="image">
								<img src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&amp;auto=format&amp;fit=crop&amp;q=80" alt="Desk" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>desk-reference.jpg</span>
								<span hlmAttachmentDescription>JPG · 1.1 MB</span>
							</div>
							<div hlmAttachmentActions>
								<button hlmAttachmentAction [attr.aria-label]="'Remove desk-reference.jpg'">
									<ng-icon name="lucideX" />
								</button>
							</div>
							<a
								hlmAttachmentTrigger
								[type]="null"
								href="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&amp;auto=format&amp;fit=crop&amp;q=80"
								target="_blank"
								rel="noreferrer"
								[attr.aria-label]="'Open desk-reference.jpg'"
							></a>
						</div>
						<div hlmAttachment orientation="vertical">
							<div hlmAttachmentMedia variant="image">
								<img src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&amp;auto=format&amp;fit=crop&amp;q=80" alt="Office" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>office-reference.jpg</span>
								<span hlmAttachmentDescription>JPG · 940 KB</span>
							</div>
							<div hlmAttachmentActions>
								<button hlmAttachmentAction [attr.aria-label]="'Remove office-reference.jpg'">
									<ng-icon name="lucideX" />
								</button>
							</div>
							<a
								hlmAttachmentTrigger
								[type]="null"
								href="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&amp;auto=format&amp;fit=crop&amp;q=80"
								target="_blank"
								rel="noreferrer"
								[attr.aria-label]="'Open office-reference.jpg'"
							></a>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

export const States = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-2 py-12">
				<div hlmAttachment state="idle" class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideClock" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>selected-file.pdf</span>
						<span hlmAttachmentDescription>Ready to upload</span>
					</div>
					<div hlmAttachmentActions>
						<button hlmAttachmentAction aria-label="Remove selected-file.pdf">
							<ng-icon name="lucideX" />
						</button>
					</div>
				</div>

				<div hlmAttachment state="uploading" class="w-full">
					<div hlmAttachmentMedia>
						<hlm-spinner />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>design-system.zip</span>
						<span hlmAttachmentDescription>Uploading · 64%</span>
					</div>
					<div hlmAttachmentActions>
						<button hlmAttachmentAction aria-label="Cancel upload">
							<ng-icon name="lucideX" />
						</button>
					</div>
				</div>

				<div hlmAttachment state="processing" class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideFileText" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>market-research.pdf</span>
						<span hlmAttachmentDescription>Processing document</span>
					</div>
					<div hlmAttachmentActions>
						<button hlmAttachmentAction aria-label="Remove market-research.pdf">
							<ng-icon name="lucideX" />
						</button>
					</div>
				</div>

				<div hlmAttachment state="error" class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideFileWarning" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>financial-model.xlsx</span>
						<span hlmAttachmentDescription>Upload failed. Try again.</span>
					</div>
					<div hlmAttachmentActions>
						<button hlmAttachmentAction aria-label="Retry upload">
							<ng-icon name="lucideRefreshCw" />
						</button>
						<button hlmAttachmentAction aria-label="Remove financial-model.xlsx">
							<ng-icon name="lucideX" />
						</button>
					</div>
				</div>

				<div hlmAttachment state="done" class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideCheck" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>uploaded-report.pdf</span>
						<span hlmAttachmentDescription>Uploaded · 1.8 MB</span>
					</div>
					<div hlmAttachmentActions>
						<button hlmAttachmentAction aria-label="Remove uploaded-report.pdf">
							<ng-icon name="lucideX" />
						</button>
					</div>
				</div>
			</div>
		`,
	}),
});

export const Sizes = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-3 py-12">
				<div hlmAttachment size="default" class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideFileText" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>Default attachment</span>
						<span hlmAttachmentDescription>PDF · 2.4 MB</span>
					</div>
				</div>
				<div hlmAttachment size="sm" class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideFileText" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>Small attachment</span>
						<span hlmAttachmentDescription>PDF · 2.4 MB</span>
					</div>
				</div>
				<div hlmAttachment size="xs" class="w-full">
					<div hlmAttachmentMedia>
						<ng-icon name="lucideFileText" />
					</div>
					<div hlmAttachmentContent>
						<span hlmAttachmentTitle>Extra small attachment</span>
					</div>
				</div>
			</div>
		`,
	}),
});

export const Group = meta.story({
	render: () => ({
		template: `
			<div class="block w-full min-w-0">
				<div class="mx-auto w-full max-w-sm py-12">
					<div hlmAttachmentGroup class="w-full">
						<div hlmAttachment class="w-64">
							<div hlmAttachmentMedia>
								<ng-icon name="lucideFileText" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>briefing-notes.pdf</span>
								<span hlmAttachmentDescription>PDF · 1.4 MB</span>
							</div>
							<div hlmAttachmentActions>
								<button hlmAttachmentAction [attr.aria-label]="'Remove briefing-notes.pdf'">
									<ng-icon name="lucideX" />
								</button>
							</div>
						</div>
						<div hlmAttachment class="w-64">
							<div hlmAttachmentMedia variant="image">
								<img src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&amp;auto=format&amp;fit=crop&amp;q=80" alt="workspace.png" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>workspace.png</span>
								<span hlmAttachmentDescription>PNG · 820 KB</span>
							</div>
							<div hlmAttachmentActions>
								<button hlmAttachmentAction [attr.aria-label]="'Remove workspace.png'">
									<ng-icon name="lucideX" />
								</button>
							</div>
						</div>
						<div hlmAttachment class="w-64">
							<div hlmAttachmentMedia>
								<ng-icon name="lucideTable" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>customers.csv</span>
								<span hlmAttachmentDescription>CSV · 18 KB</span>
							</div>
							<div hlmAttachmentActions>
								<button hlmAttachmentAction [attr.aria-label]="'Remove customers.csv'">
									<ng-icon name="lucideX" />
								</button>
							</div>
						</div>
						<div hlmAttachment class="w-64">
							<div hlmAttachmentMedia>
								<ng-icon name="lucideFileCode" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>renderer.tsx</span>
								<span hlmAttachmentDescription>TSX · 12 KB</span>
							</div>
							<div hlmAttachmentActions>
								<button hlmAttachmentAction [attr.aria-label]="'Remove renderer.tsx'">
									<ng-icon name="lucideX" />
								</button>
							</div>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlmAttachmentTrigger` to make the whole card open a dialog or link while keeping actions
 * independently clickable.
 */
export const Trigger = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-sm py-12">
				<hlm-dialog>
					<div hlmAttachment class="w-full">
						<div hlmAttachmentMedia>
							<ng-icon name="lucideFileSearch" />
						</div>
						<div hlmAttachmentContent>
							<span hlmAttachmentTitle>research-summary.pdf</span>
							<span hlmAttachmentDescription>Open preview dialog</span>
						</div>
						<div hlmAttachmentActions>
							<button hlmAttachmentAction aria-label="Copy link">
								<ng-icon name="lucideCopy" />
							</button>
							<button hlmAttachmentAction aria-label="Remove research-summary.pdf">
								<ng-icon name="lucideX" />
							</button>
						</div>
						<button hlmAttachmentTrigger hlmDialogTrigger aria-label="Preview research-summary.pdf"></button>
					</div>
					<hlm-dialog-content *hlmDialogPortal="let ctx" class="sm:max-w-md">
						<hlm-dialog-header>
							<h3 hlmDialogTitle>research-summary.pdf</h3>
							<p hlmDialogDescription>
								The attachment trigger fills the card and opens the dialog, while the actions stay independently clickable
								above it.
							</p>
						</hlm-dialog-header>
					</hlm-dialog-content>
				</hlm-dialog>
			</div>
		`,
	}),
});
