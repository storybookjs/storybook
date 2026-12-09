import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFile, lucideFolder, lucideHelpCircle, lucideSave, lucideSettings, lucideTrash } from '@ng-icons/lucide';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmMenubar, HlmMenubarImports } from '@spartan-ng/helm/menubar';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A visually persistent menu common in desktop applications that provides quick access to a
 * consistent set of commands.
 */
const meta = preview.meta({
	title: 'Components/Menubar',
	component: HlmMenubar,
	decorators: [
		moduleMetadata({
			imports: [HlmMenubarImports, HlmDropdownMenuImports, NgIcon],
			providers: [
				provideIcons({ lucideFile,
				lucideFolder,
				lucideHelpCircle,
				lucideSave,
				lucideSettings,
				lucideTrash }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-menubar>
				<button [hlmMenubarTrigger]="file">File</button>
				<button [hlmMenubarTrigger]="edit">Edit</button>
				<button [hlmMenubarTrigger]="view">View</button>
				<button [hlmMenubarTrigger]="profiles">Profiles</button>
			</hlm-menubar>

			<ng-template #file>
				<hlm-dropdown-menu sideOffset="2">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							New Tab
							<hlm-dropdown-menu-shortcut>⌘T</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							New Window
							<hlm-dropdown-menu-shortcut>⌘N</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem disabled>New Incognito Window</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem [hlmDropdownMenuSubTrigger]="share" align="start" side="right">
							Share
							<hlm-dropdown-menu-item-sub-indicator />
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							Print
							<hlm-dropdown-menu-shortcut>⌘P</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
			<ng-template #share>
				<hlm-dropdown-menu-sub>
					<button hlmDropdownMenuItem>Email link</button>
					<button hlmDropdownMenuItem>Messages</button>
					<button hlmDropdownMenuItem>Notes</button>
				</hlm-dropdown-menu-sub>
			</ng-template>

			<ng-template #edit>
				<hlm-dropdown-menu sideOffset="2" class="w-48">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							Undo
							<hlm-dropdown-menu-shortcut>⌘Z</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							Redo
							<hlm-dropdown-menu-shortcut>⇧⌘Z</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem [hlmDropdownMenuSubTrigger]="find" align="start" side="right">
							Find
							<hlm-dropdown-menu-item-sub-indicator />
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Cut</button>
					<button hlmDropdownMenuItem>Copy</button>
					<button hlmDropdownMenuItem>Paste</button>
				</hlm-dropdown-menu>
			</ng-template>
			<ng-template #find>
				<hlm-dropdown-menu-sub>
					<button hlmDropdownMenuItem>Search the web</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Find...</button>
					<button hlmDropdownMenuItem>Find Next</button>
					<button hlmDropdownMenuItem>Find Previous</button>
				</hlm-dropdown-menu-sub>
			</ng-template>

			<ng-template #view>
				<hlm-dropdown-menu sideOffset="2">
					<button hlmDropdownMenuCheckbox>
						Bookmarks Bar
						<hlm-dropdown-menu-checkbox-indicator />
					</button>
					<button hlmDropdownMenuCheckbox checked>
						Full URLs
						<hlm-dropdown-menu-checkbox-indicator />
					</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>
						Reload
						<hlm-dropdown-menu-shortcut>⌘R</hlm-dropdown-menu-shortcut>
					</button>
					<button hlmDropdownMenuItem disabled>
						Force Reload
						<hlm-dropdown-menu-shortcut>⇧⌘R</hlm-dropdown-menu-shortcut>
					</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Toggle Fullscreen</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Hide Sidebar</button>
				</hlm-dropdown-menu>
			</ng-template>

			<ng-template #profiles>
				<hlm-dropdown-menu sideOffset="2" class="w-48">
					<button hlmDropdownMenuRadio>
						Andy
						<hlm-dropdown-menu-radio-indicator />
					</button>
					<button hlmDropdownMenuRadio checked>
						Benoit
						<hlm-dropdown-menu-radio-indicator />
					</button>
					<button hlmDropdownMenuRadio>
						Lewis
						<hlm-dropdown-menu-radio-indicator />
					</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Edit...</button>
					<hlm-dropdown-menu-separator />
					<button hlmDropdownMenuItem>Add Profile...</button>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});

export const Icons = meta.story({
	render: () => ({
		template: `
			<hlm-menubar>
				<button [hlmMenubarTrigger]="file">File</button>
				<button [hlmMenubarTrigger]="more">More</button>
			</hlm-menubar>

			<ng-template #file>
				<hlm-dropdown-menu sideOffset="2" class="w-48">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideFile" />
							New File
							<hlm-dropdown-menu-shortcut>⌘N</hlm-dropdown-menu-shortcut>
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideFolder" />
							Open Folder
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideSave" />
							Save
							<hlm-dropdown-menu-shortcut>⌘S</hlm-dropdown-menu-shortcut>
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>

			<ng-template #more>
				<hlm-dropdown-menu sideOffset="2">
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideSettings" />
							Settings
						</button>
						<button hlmDropdownMenuItem>
							<ng-icon name="lucideHelpCircle" />
							Help
						</button>
					</hlm-dropdown-menu-group>
					<hlm-dropdown-menu-separator />
					<hlm-dropdown-menu-group>
						<button hlmDropdownMenuItem variant="destructive">
							<ng-icon name="lucideTrash" />
							Delete
						</button>
					</hlm-dropdown-menu-group>
				</hlm-dropdown-menu>
			</ng-template>
		`,
	}),
});
