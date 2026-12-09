import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmTextarea, HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays a form textarea or a component that looks like a textarea. */
const meta = preview.meta({
	title: 'Components/Textarea',
	component: HlmTextarea,
	decorators: [
		moduleMetadata({ imports: [HlmTextareaImports, HlmFieldImports, HlmButtonImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<textarea hlmTextarea placeholder="Type your message here."></textarea>
			</div>
		`,
	}),
});

/**
 * Use `hlm-field` , `hlmFieldLabel` , and `hlm-field-description` to create a textarea with a
 * label and description.
 */
export const Field = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field>
					<label hlmFieldLabel for="textarea-message">Message</label>
					<hlm-field-description>Enter your message below.</hlm-field-description>
					<textarea hlmTextarea id="textarea-message" placeholder="Type your message here."></textarea>
				</hlm-field>
			</div>
		`,
	}),
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field data-disabled="true">
					<label hlmFieldLabel for="textarea-disabled">Message</label>
					<textarea hlmTextarea id="textarea-disabled" placeholder="Type your message here." disabled></textarea>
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
					<label hlmFieldLabel for="textarea-invalid">Message</label>
					<textarea hlmTextarea forceInvalid id="textarea-invalid" placeholder="Type your message here."></textarea>
					<hlm-field-description>Please enter a valid message.</hlm-field-description>
				</hlm-field>
			</div>
		`,
	}),
});

export const Button = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<div class="grid w-full gap-2">
					<textarea hlmTextarea placeholder="Type your message here."></textarea>
					<button hlmBtn>Send message</button>
				</div>
			</div>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-textarea-form',
	imports: [HlmTextareaImports, HlmLabelImports, HlmButtonImports, HlmFieldImports, FormRoot, FormField],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'min-w-xs sm:min-w-sm' },
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="username">Bio</label>
					<textarea
						hlmTextarea
						class="w-80"
						id="username"
						placeholder="Tell us a little bit about yourself"
						[formField]="form.bio"
					></textarea>
					<p hlmFieldDescription>
						You can
						<span>&#64;mention</span>
						other users and organizations.
					</p>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button hlmBtn type="submit">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class TextareaFormPreview {
	protected readonly _model = signal({
		bio: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.bio, { message: 'Bio is required' });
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
}

export const Form = meta.story({
	decorators: [moduleMetadata({ imports: [TextareaFormPreview] })],
	render: () => ({
		template: `
			<spartan-textarea-form />
		`,
	}),
});
