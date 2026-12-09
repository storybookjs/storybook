import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormField, FormRoot, email, form, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmButtonGroupImports } from '@spartan-ng/helm/button-group';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInput, HlmInputImports } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Gives an input field or a component a distinct look that indicates its input capabilities */
const meta = preview.meta({
	title: 'Components/Input',
	component: HlmInput,
	decorators: [
		moduleMetadata({
			imports: [
				HlmInputImports,
				HlmFieldImports,
				HlmButtonImports,
				HlmBadgeImports,
				HlmInputGroupImports,
				NgIcon,
				HlmButtonGroupImports,
			],
			providers: [provideIcons({ lucideInfo })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="input-demo-api-key">API Key</label>
					<input hlmInput id="input-demo-api-key" type="password" placeholder="sk-..." />
					<hlm-field-description>Your API key is encrypted and stored securely.</hlm-field-description>
				</hlm-field>
			</div>
		`,
	}),
});

export const Basic = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<input hlmInput placeholder="Enter text" />
			</div>
		`,
	}),
});

/**
 * Use `hlm-field` , `hlmFieldLabel` , and `hlm-field-description` to create an input with a label
 * and description.
 */
export const Field = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="input-field-username">Username</label>
					<input hlmInput id="input-field-username" type="text" placeholder="Enter your username" />
					<hlm-field-description>Choose a unique username for your account.</hlm-field-description>
				</hlm-field>
			</div>
		`,
	}),
});

export const FieldGroup = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field-group>
					<hlm-field>
						<label hlmFieldLabel for="fieldgroup-name">Name</label>
						<input hlmInput id="fieldgroup-name" placeholder="Leonidas" />
					</hlm-field>
					<hlm-field>
						<label hlmFieldLabel for="fieldgroup-email">Email</label>
						<input hlmInput id="fieldgroup-email" type="email" placeholder="name@example.com" />
						<hlm-field-description>We'll send updates to this address.</hlm-field-description>
					</hlm-field>
					<hlm-field orientation="horizontal">
						<button hlmBtn variant="outline" type="reset">Reset</button>
						<button hlmBtn type="submit">Submit</button>
					</hlm-field>
				</hlm-field-group>
			</div>
		`,
	}),
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field data-disabled="true">
					<label hlmFieldLabel for="input-disabled">Email</label>
					<input hlmInput id="input-demo-disabled" type="email" placeholder="Email" disabled />
					<hlm-field-description>This field is currently disabled.</hlm-field-description>
				</hlm-field>
			</div>
		`,
	}),
});

export const Invalid = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field forceInvalid>
					<label hlmFieldLabel for="input-invalid">Invalid Input</label>
					<input hlmInput forceInvalid id="input-invalid" placeholder="Error" />
					<hlm-field-description>This field contains validation errors.</hlm-field-description>
				</hlm-field>
			</div>
		`,
	}),
});

export const File = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="picture">Picture</label>
					<input hlmInput id="picture" type="file" />
					<hlm-field-description>Select a picture to upload.</hlm-field-description>
				</hlm-field>
			</div>
		`,
	}),
});

export const Inline = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field orientation="horizontal">
					<input hlmInput type="search" placeholder="Search..." />
					<button hlmBtn>Search</button>
				</hlm-field>
			</div>
		`,
	}),
});

export const Grid = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field-group class="grid max-w-sm grid-cols-2">
					<hlm-field>
						<label hlmFieldLabel for="first-name">First Name</label>
						<input hlmInput id="first-name" placeholder="King" />
					</hlm-field>
					<hlm-field>
						<label hlmFieldLabel for="last-name">Last Name</label>
						<input hlmInput id="last-name" placeholder="Leonidas" />
					</hlm-field>
				</hlm-field-group>
			</div>
		`,
	}),
});

export const Required = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="input-required">
						Required Field
						<span class="text-destructive">*</span>
					</label>
					<input hlmInput id="input-required" required placeholder="This field is required" />
					<hlm-field-description>This field must be filled out.</hlm-field-description>
				</hlm-field>
			</div>
		`,
	}),
});

export const Badge = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="input-badge">
						Webhook URL
						<span hlmBadge variant="secondary" class="ml-auto">Beta</span>
					</label>
					<input hlmInput id="input-badge" type="url" placeholder="https://api.example.com/webhook" />
				</hlm-field>
			</div>
		`,
	}),
});

export const InputGroup = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="input-group-url">Website URL</label>
					<hlm-input-group>
						<input hlmInputGroupInput id="input-group-url" placeholder="example.com" />
						<hlm-input-group-addon>
							<hlm-input-group-text>https://</hlm-input-group-text>
						</hlm-input-group-addon>
						<hlm-input-group-addon align="inline-end">
							<ng-icon name="lucideInfo" />
						</hlm-input-group-addon>
					</hlm-input-group>
				</hlm-field>
			</div>
		`,
	}),
});

export const ButtonGroup = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="input-button-group">Search</label>
					<hlm-button-group>
						<input hlmInput id="input-button-group" placeholder="Type to search..." />
						<button hlmBtn variant="outline">Search</button>
					</hlm-button-group>
				</hlm-field>
			</div>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-input-form',
	imports: [HlmInputImports, HlmButtonImports, HlmFieldImports, FormRoot, FormField],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'min-w-xs sm:min-w-sm' },
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="form-name">Name</label>
					<input hlmInput type="text" id="form-name" placeholder="Leonidas" [formField]="form.name" />
				</hlm-field>
				<hlm-field>
					<label hlmFieldLabel for="form-email">Email</label>
					<input hlmInput type="email" id="form-email" placeholder="leonidas@example.com" [formField]="form.email" />
					<hlm-field-description>We'll never share your email with anyone.</hlm-field-description>
				</hlm-field>
				<hlm-field>
					<label hlmFieldLabel for="form-address">Address</label>
					<input hlmInput type="text" id="form-address" placeholder="123 Main St" [formField]="form.address" />
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button hlmBtn variant="outline" type="button" (click)="reset()">Cancel</button>
					<button hlmBtn type="submit">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class InputFormPreview {
	protected readonly _model = signal({
		name: '',
		email: '',
		address: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.name, { message: 'Name is required' });
			required(schemaPath.email, { message: 'Email is required' });
			email(schemaPath.email, { message: 'Enter a valid email address' });
		},
		{
			submission: {
				action: async () => {
					const model = this._model();
					console.log(model);
				},
			},
		},
	);

	public reset() {
		this.form().reset({
			name: '',
			email: '',
			address: '',
		});
	}
}

export const Form = meta.story({
	decorators: [moduleMetadata({ imports: [InputFormPreview] })],
	render: () => ({
		template: `
			<spartan-input-form />
		`,
	}),
});
