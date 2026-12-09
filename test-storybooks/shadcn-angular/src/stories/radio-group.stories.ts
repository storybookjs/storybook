import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCreditCard } from '@ng-icons/lucide';
import { remixAppleFill, remixPaypalFill } from '@ng-icons/remixicon';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmRadioGroup, HlmRadioGroupImports } from '@spartan-ng/helm/radio-group';
import { hlm } from '@spartan-ng/helm/utils';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A set of checkable buttons—known as radio buttons—where no more than one of the buttons can be
 * checked at a time.
 */
const meta = preview.meta({
	title: 'Components/Radio Group',
	component: HlmRadioGroup,
	decorators: [
		moduleMetadata({
			imports: [FormsModule, HlmRadioGroupImports, HlmLabelImports, NgIcon],
			providers: [provideIcons({ lucideCreditCard, remixAppleFill, remixPaypalFill })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			spacing: 'comfortable',
		},
		template: `
			<hlm-radio-group [(ngModel)]="spacing">
				<div class="flex items-center gap-3">
					<hlm-radio value="default" inputId="r1" disabled>
						<hlm-radio-indicator indicator />
					</hlm-radio>
					<label hlmLabel for="r1">Default</label>
				</div>
				<div class="flex items-center gap-3">
					<hlm-radio value="comfortable" inputId="r2">
						<hlm-radio-indicator indicator />
					</hlm-radio>
					<label hlmLabel for="r2">Comfortable</label>
				</div>
				<div class="flex items-center gap-3">
					<hlm-radio value="compact" inputId="r3">
						<hlm-radio-indicator indicator />
					</hlm-radio>
					<label hlmLabel for="r3">Compact</label>
				</div>
			</hlm-radio-group>
		`,
	}),
});

export const CardLayout = meta.story({
	render: () => ({
		props: {
			payment: 'card',
			cardClass: hlm(
				'relative block space-x-0',
				// base card styles
				'border-border flex flex-col items-center justify-center rounded-lg border-2 px-4 py-8',
				// hover and background styles
				'bg-background hover:bg-accent/10 cursor-pointer transition-colors',
				// spacing for the icon and text
				'[&>span]:mt-4',
				// target the checked state properly
				'[&:has([data-checked=true])]:border-primary [&:has([data-checked=true])]:border-2',
			),
		},
		template: `
			<hlm-radio-group class="grid grid-cols-3 gap-4" [(ngModel)]="payment">
				<label class="flex items-center" hlmLabel [class]="cardClass">
					<hlm-radio value="card">
						<ng-icon name="lucideCreditCard" class="mb-3" />
					</hlm-radio>
					Card
				</label>
				<label class="flex items-center" hlmLabel [class]="cardClass">
					<hlm-radio value="paypal">
						<ng-icon name="remixPaypalFill" class="mb-3" />
					</hlm-radio>
					PayPal
				</label>
				<label class="flex items-center" hlmLabel [class]="cardClass">
					<hlm-radio value="apple">
						<ng-icon name="remixAppleFill" class="mb-3" />
					</hlm-radio>
					Apple
				</label>
			</hlm-radio-group>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-radio-group-form',
	imports: [HlmRadioGroupImports, HlmLabelImports, HlmButtonImports, FormRoot, FormField],
	template: `
		<form class="space-y-6" [formRoot]="form">
			<div class="flex flex-col gap-3">
				<label hlmLabel>Subscription Plan</label>
				<hlm-radio-group [formField]="form.plan">
					<div class="flex items-center gap-3">
						<hlm-radio value="monthly" inputId="monthly">
							<hlm-radio-indicator indicator />
						</hlm-radio>
						<label hlmLabel for="monthly">Monthly ($9.99/month)</label>
					</div>
					<div class="flex items-center gap-3">
						<hlm-radio value="yearly" inputId="yearly">
							<hlm-radio-indicator indicator />
						</hlm-radio>
						<label hlmLabel for="yearly">Yearly ($99.99/year)</label>
					</div>
					<div class="flex items-center gap-3">
						<hlm-radio value="lifetime" inputId="lifetime">
							<hlm-radio-indicator indicator />
						</hlm-radio>
						<label hlmLabel for="lifetime">Lifetime ($299.99)</label>
					</div>
				</hlm-radio-group>
			</div>
			<button hlmBtn type="submit">Submit</button>
		</form>
	`,
})
class RadioGroupFormPreview {
	protected readonly _model = signal({
		plan: 'monthly',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.plan, { message: 'Please select a plan' });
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
	decorators: [moduleMetadata({ imports: [RadioGroupFormPreview] })],
	render: () => ({
		template: `
			<spartan-radio-group-form />
		`,
	}),
});
