import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmNativeSelect, HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A styled native HTML select element with consistent design system integration. */
const meta = preview.meta({
	title: 'Components/Native Select',
	component: HlmNativeSelect,
	decorators: [
		moduleMetadata({ imports: [HlmNativeSelectImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-native-select>
				<option hlmNativeSelectOption value="">Select status</option>
				<option hlmNativeSelectOption value="todo">Todo</option>
				<option hlmNativeSelectOption value="in-progress">In Progress</option>
				<option hlmNativeSelectOption value="done">Done</option>
				<option hlmNativeSelectOption value="cancelled">Cancelled</option>
			</hlm-native-select>
		`,
	}),
});

export const Groups = meta.story({
	render: () => ({
		template: `
			<hlm-native-select>
				<option hlmNativeSelectOption value="">Select department</option>
				<optgroup hlmNativeSelectOptGroup label="Engineering">
					<option hlmNativeSelectOption value="frontend">Frontend</option>
					<option hlmNativeSelectOption value="backend">Backend</option>
					<option hlmNativeSelectOption value="devops">DevOps</option>
				</optgroup>
				<optgroup hlmNativeSelectOptGroup label="Sales">
					<option hlmNativeSelectOption value="sales-rep">Sales Rep</option>
					<option hlmNativeSelectOption value="account-manager">Account Manager</option>
					<option hlmNativeSelectOption value="sales-director">Sales Director</option>
				</optgroup>
				<optgroup hlmNativeSelectOptGroup label="Operations">
					<option hlmNativeSelectOption value="support">Support</option>
					<option hlmNativeSelectOption value="product-manager">Product Manager</option>
					<option hlmNativeSelectOption value="ops-manager">Ops Manager</option>
				</optgroup>
			</hlm-native-select>
		`,
	}),
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<hlm-native-select disabled>
				<option hlmNativeSelectOption value="">Disabled</option>
				<option hlmNativeSelectOption value="apple">Apple</option>
				<option hlmNativeSelectOption value="banana">Banana</option>
				<option hlmNativeSelectOption value="blueberry">Blueberry</option>
			</hlm-native-select>
		`,
	}),
});

export const Invalid = meta.story({
	render: () => ({
		template: `
			<hlm-native-select forceInvalid="true">
				<option hlmNativeSelectOption value="">Error state</option>
				<option hlmNativeSelectOption value="apple">Apple</option>
				<option hlmNativeSelectOption value="banana">Banana</option>
				<option hlmNativeSelectOption value="blueberry">Blueberry</option>
			</hlm-native-select>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-native-select-form-example',
	imports: [FormRoot, FormField, HlmNativeSelectImports, HlmFieldImports, HlmButtonImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'w-full max-w-xs',
	},
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="fruit">Favorite Fruit</label>
					<hlm-native-select selectId="fruit" [formField]="form.fruit">
						<option hlmNativeSelectOption value="">Select a fruit</option>
						<option hlmNativeSelectOption value="apple">Apple</option>
						<option hlmNativeSelectOption value="banana">Banana</option>
						<option hlmNativeSelectOption value="blueberry">Blueberry</option>
					</hlm-native-select>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button hlmBtn type="submit" [disabled]="form().submitting()">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class NativeSelectFormExample {
	protected readonly _model = signal<{ fruit: string | null }>({ fruit: null });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.fruit, { message: 'Please select a fruit' });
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
	decorators: [moduleMetadata({ imports: [NativeSelectFormExample] })],
	render: () => ({
		template: `
			<spartan-native-select-form-example />
		`,
	}),
});
