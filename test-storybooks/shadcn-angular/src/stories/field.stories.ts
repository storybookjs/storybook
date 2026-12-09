import { signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { remixGithubFill } from '@ng-icons/remixicon';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmDatePickerImports } from '@spartan-ng/helm/date-picker';
import {
	HlmField,
	HlmFieldDescription,
	HlmFieldGroup,
	HlmFieldImports,
	HlmFieldLabel,
	HlmFieldSet,
} from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmRadioGroupImports } from '@spartan-ng/helm/radio-group';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmSliderImports } from '@spartan-ng/helm/slider';
import { HlmSwitchImports } from '@spartan-ng/helm/switch';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * Combine labels, controls, and help text to compose accessible form fields and grouped inputs.
 */
const meta = preview.meta({
	title: 'Components/Field',
	component: HlmFieldGroup,
	decorators: [
		moduleMetadata({
			imports: [
				HlmCheckboxImports,
				HlmTextareaImports,
				HlmButtonImports,
				HlmInputImports,
				HlmFieldImports,
				HlmSelectImports,
				HlmNativeSelectImports,
				HlmDatePickerImports,
				HlmFieldSet,
				HlmFieldGroup,
				HlmField,
				HlmFieldLabel,
				HlmFieldDescription,
				HlmSliderImports,
				HlmRadioGroupImports,
				HlmSwitchImports,
				NgIcon,
				RouterLink,
			],
			providers: [provideIcons({ remixGithubFill })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<form>
					<div hlmFieldGroup>
						<fieldset hlmFieldSet>
							<legend hlmFieldLegend>Payment Method</legend>
							<p hlmFieldDescription>All transactions are secure and encrypted</p>

							<div hlmFieldGroup>
								<div hlmField>
									<label hlmFieldLabel for="field-preview-name-on-card">Name on card</label>
									<input hlmInput placeholder="John Doe" id="field-preview-name-on-card" />
								</div>
								<div hlmField class="col-span-2">
									<label hlmFieldLabel for="field-preview-card-number">Card number</label>
									<input hlmInput placeholder="1234 1234 1234 1234" id="field-preview-card-number" />
									<p hlmFieldDescription>Enter your 16-digit card number</p>
								</div>
								<div class="grid grid-cols-3 gap-4">
									<div hlmField>
										<label hlmFieldLabel for="field-exp-month--trigger">Month</label>
										<hlm-select id="field-exp-month" class="inline-block">
											<hlm-select-trigger class="w-full">
												<hlm-select-value />
											</hlm-select-trigger>
											<hlm-select-content *hlmSelectPortal>
												<hlm-select-group>
													<hlm-select-item value="01">01</hlm-select-item>
													<hlm-select-item value="02">02</hlm-select-item>
													<hlm-select-item value="03">03</hlm-select-item>
													<hlm-select-item value="04">04</hlm-select-item>
													<hlm-select-item value="05">05</hlm-select-item>
													<hlm-select-item value="06">06</hlm-select-item>
													<hlm-select-item value="07">07</hlm-select-item>
													<hlm-select-item value="08">08</hlm-select-item>
													<hlm-select-item value="09">09</hlm-select-item>
													<hlm-select-item value="10">10</hlm-select-item>
													<hlm-select-item value="11">11</hlm-select-item>
													<hlm-select-item value="12">12</hlm-select-item>
												</hlm-select-group>
											</hlm-select-content>
										</hlm-select>
									</div>
									<div hlmField>
										<label hlmFieldLabel for="field-exp-year--trigger">Year</label>
										<hlm-select id="field-exp-year" class="inline-block">
											<hlm-select-trigger class="w-full">
												<hlm-select-value placeholder="YYYY" />
											</hlm-select-trigger>
											<hlm-select-content *hlmSelectPortal>
												<hlm-select-group>
													<hlm-select-item value="2024">2024</hlm-select-item>
													<hlm-select-item value="2025">2025</hlm-select-item>
													<hlm-select-item value="2026">2026</hlm-select-item>
													<hlm-select-item value="2027">2027</hlm-select-item>
													<hlm-select-item value="2028">2028</hlm-select-item>
													<hlm-select-item value="2029">2029</hlm-select-item>
												</hlm-select-group>
											</hlm-select-content>
										</hlm-select>
									</div>
									<div hlmField>
										<label hlmFieldLabel for="field-preview-cvv">CVV</label>
										<input hlmInput placeholder="123" id="field-preview-cvv" />
									</div>
								</div>
							</div>
						</fieldset>
						<hlm-field-separator />
						<fieldset hlmFieldSet>
							<legend hlmFieldLegend>Billing Address</legend>
							<p hlmFieldDescription>The billing address associated with your payment method</p>
							<div hlmFieldGroup>
								<div hlmField orientation="horizontal">
									<hlm-checkbox inputId="field-preview-billing-address" [checked]="true" />
									<label hlmFieldLabel for="field-preview-billing-address">Same as shipping address.</label>
								</div>
							</div>
						</fieldset>
						<fieldset hlmFieldSet>
							<div hlmFieldGroup>
								<div hlmField>
									<label hlmFieldLabel for="field-preview-comments">Comments</label>
									<textarea hlmTextarea class="resize-none" id="field-preview-comments"></textarea>
								</div>
							</div>
						</fieldset>
						<div hlmField orientation="horizontal">
							<button hlmBtn>Submit</button>
							<button hlmBtn variant="outline">Cancel</button>
						</div>
					</div>
				</form>
			</div>
		`,
	}),
});

export const Input = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<fieldset hlmFieldSet>
					<div hlmFieldGroup>
						<div hlmField>
							<label hlmFieldLabel for="field-input-preview-firstname">Username</label>
							<input hlmInput id="field-input-preview-firstname" type="text" placeholder="Alex Cooper" />
							<p hlmFieldDescription>Choose a unique username for your account.</p>
						</div>
						<div hlmField>
							<label hlmFieldLabel for="field-input-preview-password">Password</label>
							<p hlmFieldDescription>Must be at least 8 characters long.</p>
							<input hlmInput id="field-input-preview-password" type="password" placeholder="••••••••" />
						</div>
					</div>
				</fieldset>
			</div>
		`,
	}),
});

export const Textarea = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<fieldset hlmFieldSet>
					<div hlmFieldGroup>
						<div hlmField>
							<label hlmFieldLabel for="field-textarea-preview-firstname">Feedback</label>
							<textarea
								hlmTextarea
								id="field-textarea-preview-firstname"
								placeholder="Your feedback helps us improve..."
							></textarea>
							<p hlmFieldDescription>Share your thoughts about our service.</p>
						</div>
					</div>
				</fieldset>
			</div>
		`,
	}),
});

export const Select = meta.story({
	render: () => ({
		props: {
			itemToString: (value: string) => this.departments.find((d) => d.value === value)?.label ?? '',
		},
		template: `
			<div class="w-full max-w-md">
				<fieldset hlmFieldSet>
					<div hlmFieldGroup>
						<div hlmField>
							<label hlmFieldLabel for="field-select-department">Department</label>
							<hlm-select [itemToString]="itemToString">
								<hlm-select-trigger class="w-full" buttonId="field-select-department">
									<hlm-select-value placeholder="Choose a department" />
								</hlm-select-trigger>
								<hlm-select-content *hlmSelectPortal>
									<hlm-select-group>
										<hlm-select-item value="engineering">
											Engineering
										</hlm-select-item>
										<hlm-select-item value="design">
											Design
										</hlm-select-item>
										<hlm-select-item value="marketing">
											Marketing
										</hlm-select-item>
										<hlm-select-item value="sales">
											Sales
										</hlm-select-item>
										<hlm-select-item value="support">
											Customer Support
										</hlm-select-item>
										<hlm-select-item value="hr">
											Human Resources
										</hlm-select-item>
										<hlm-select-item value="finance">
											Finance
										</hlm-select-item>
										<hlm-select-item value="operations">
											Operations
										</hlm-select-item>
									</hlm-select-group>
								</hlm-select-content>
							</hlm-select>
							<p hlmFieldDescription>Select your department or area of work.</p>
						</div>
					</div>
				</fieldset>
			</div>
		`,
	}),
});

export const NativeSelect = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<fieldset hlmFieldSet>
					<hlm-field-group>
						<hlm-field>
							<label hlmFieldLabel for="field-native-select-department">Department</label>
							<hlm-native-select selectId="field-native-select-department">
								<option hlmNativeSelectOption value="">Choose department</option>
								<option hlmNativeSelectOption value="engineering">Engineering</option>
								<option hlmNativeSelectOption value="design">Design</option>
								<option hlmNativeSelectOption value="marketing">Marketing</option>
								<option hlmNativeSelectOption value="sales">Sales</option>
								<option hlmNativeSelectOption value="support">Customer Support</option>
								<option hlmNativeSelectOption value="hr">Human Resources</option>
								<option hlmNativeSelectOption value="finance">Finance</option>
								<option hlmNativeSelectOption value="operations">Operations</option>
							</hlm-native-select>
							<hlm-field-description>Select your department or area of work.</hlm-field-description>
						</hlm-field>
					</hlm-field-group>
				</fieldset>
			</div>
		`,
	}),
});

export const DatePicker = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-xs">
				<fieldset hlmFieldSet>
					<hlm-field-group>
						<hlm-field>
							<label hlmFieldLabel for="date-range">Date of birth</label>
							<hlm-date-picker buttonId="date-range" captionLayout="dropdown">
								<span>Enter your date of birth</span>
							</hlm-date-picker>
						</hlm-field>
					</hlm-field-group>
				</fieldset>
			</div>
		`,
	}),
});

export const Slider = meta.story({
	render: () => ({
		props: {
			value: signal([500]),
		},
		template: `
			<div class="w-full max-w-md">
				<fieldset hlmFieldSet>
					<div hlmFieldGroup>
						<div hlmField>
							<label hlmFieldLabel>Price Range</label>
							<p hlmFieldDescription>Set your budget range ($0 - {{ value() }}).</p>
							<hlm-slider [max]="1000" [step]="10" [(value)]="value" />
						</div>
					</div>
				</fieldset>
			</div>
		`,
	}),
});

export const Fieldset = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md space-y-6">
				<fieldset hlmFieldSet>
					<legend hlmFieldLegend>Address Information</legend>
					<p hlmFieldDescription>Choose a unique username for your account.</p>
					<div hlmFieldGroup>
						<div hlmField>
							<label hlmFieldLabel for="field-set-street-address">Street Address</label>
							<input hlmInput id="field-set-street-address" type="text" placeholder="123 Main St" />
						</div>
						<div class="grid grid-cols-2 gap-4">
							<div hlmField>
								<label hlmFieldLabel for="field-set-city">City</label>
								<input hlmInput id="field-set-city" type="text" placeholder="Los Angeles" />
							</div>
							<div hlmField>
								<label hlmFieldLabel for="field-set-postal-code">Postal Code</label>
								<input hlmInput id="field-set-postal-code" type="text" placeholder="90502" />
							</div>
						</div>
					</div>
				</fieldset>
			</div>
		`,
	}),
});

export const Checkbox = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<div hlmFieldGroup>
					<fieldset hlmFieldSet>
						<legend hlmFieldLegend variant="label">Show these items on the desktop</legend>
						<p hlmFieldDescription>Select the items you want to show on the desktop.</p>
						<div hlmFieldGroup class="gap-3">
							<div hlmField orientation="horizontal">
								<hlm-checkbox inputId="field-hard-disks" />
								<label hlmFieldLabel for="field-hard-disks" class="font-normal">Hard disks</label>
							</div>
							<div hlmField orientation="horizontal">
								<hlm-checkbox inputId="field-external-disks" />
								<label hlmFieldLabel for="field-external-disks" class="font-normal">External disks</label>
							</div>
							<div hlmField orientation="horizontal">
								<hlm-checkbox inputId="field-cds-dvds-ipods" />
								<label hlmFieldLabel for="field-cds-dvds-ipods" class="font-normal">CDs, DVDs, and IPods</label>
							</div>
							<div hlmField orientation="horizontal">
								<hlm-checkbox inputId="field-connected-servers" />
								<label hlmFieldLabel for="field-connected-servers" class="font-normal">Connected servers</label>
							</div>
						</div>
					</fieldset>
					<hlm-field-separator />
					<div hlmField orientation="horizontal">
						<hlm-checkbox inputId="field-sync-desktop-documents" [checked]="true" />
						<div hlmFieldContent>
							<label hlmFieldLabel for="field-sync-desktop-documents">Sync Desktop & Documents folders</label>
							<p hlmFieldDescription>
								Your Desktop & Documents folders are being synced with iCloud Drive. You can access them from other devices.
							</p>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

export const Radio = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<fieldset hlmFieldSet>
					<label hlmFieldLabel>Subscription Plan</label>
					<p hlmFieldDescription>Yearly and lifetime plans offer significant savings.</p>
					<hlm-radio-group value="monthly">
						<div hlmField orientation="horizontal">
							<hlm-radio value="monthly" inputId="plan-monthly">
								<hlm-radio-indicator indicator />
							</hlm-radio>
							<label hlmFieldLabel for="plan-monthly" class="font-normal">Monthly ($9.99/month)</label>
						</div>
						<div hlmField orientation="horizontal">
							<hlm-radio value="yearly" inputId="plan-yearly">
								<hlm-radio-indicator indicator />
							</hlm-radio>
							<label hlmFieldLabel for="plan-yearly" class="font-normal">Yearly ($99.99/year)</label>
						</div>
						<div hlmField orientation="horizontal">
							<hlm-radio value="lifetime" inputId="plan-lifetime">
								<hlm-radio-indicator indicator />
							</hlm-radio>
							<label hlmFieldLabel for="plan-lifetime" class="font-normal">Lifetime ($299.99/lifetime)</label>
						</div>
					</hlm-radio-group>
				</fieldset>
			</div>
		`,
	}),
});

export const Switch = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<div hlmField orientation="horizontal">
					<div hlmFieldContent>
						<label hlmFieldLabel for="field-2fa">Multi-factor authentication</label>
						<p hlmFieldDescription>
							Enable multi-factor authentication. If you do not have a two-factor device, you can use a one-time code sent
							to your email.
						</p>
					</div>
					<hlm-switch inputId="field-2fa" />
				</div>
			</div>
		`,
	}),
});

/**
 * Wrap `HlmField` directives inside `HlmFieldLabel` to create selectable field groups. This works
 * with `RadioItem` , `Checkbox` and `Switch` components.
 */
export const ChoiceCard = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<div hlmFieldGroup>
					<fieldset hlmFieldSet>
						<label hlmFieldLabel>Compute Environment</label>
						<p hlmFieldDescription>Select the compute environment for your cluster.</p>
						<hlm-radio-group value="kubernetes">
							<label hlmFieldLabel for="kubernetes">
								<div hlmField orientation="horizontal">
									<div hlmFieldContent>
										<div hlmFieldTitle>Kubernetes</div>
										<div hlmFieldDescription>Run GPU workloads on a K8s configured cluster.</div>
									</div>
									<hlm-radio value="kubernetes" inputId="kubernetes">
										<hlm-radio-indicator indicator />
									</hlm-radio>
								</div>
							</label>
							<label hlmFieldLabel for="virtual-machine">
								<div hlmField orientation="horizontal">
									<div hlmFieldContent>
										<div hlmFieldTitle>Virtual Machine</div>
										<div hlmFieldDescription>Access a VM configured cluster to run GPU workloads.</div>
									</div>
									<hlm-radio value="virtual-machine" inputId="virtual-machine">
										<hlm-radio-indicator indicator />
									</hlm-radio>
								</div>
							</label>
						</hlm-radio-group>
					</fieldset>
				</div>
			</div>
		`,
	}),
});

/**
 * Stack `HlmField` directives with `HlmFieldGroup` . Add `HlmFieldSeparator` to divide them.
 */
export const FieldGroup = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<div hlmFieldGroup>
					<fieldset hlmFieldSet>
						<label hlmFieldLabel>Response</label>
						<p hlmFieldDescription>
							Get notified when ChatGPT responds to requests that take time, like research or image generation.
						</p>
						<div hlmFieldGroup data-slot="checkbox-group">
							<div hlmField orientation="horizontal">
								<hlm-checkbox inputId="field-group-push-notifications" disabled [checked]="true" />
								<label hlmFieldLabel for="field-group-push-notifications" class="font-normal">Push notifications</label>
							</div>
						</div>
					</fieldset>
					<hlm-field-separator />
					<fieldset hlmFieldSet>
						<label hlmFieldLabel>Tasks</label>
						<p hlmFieldDescription>
							Get notified when tasks you've created have updates.
							<a href="#">Manage tasks</a>
						</p>
						<div hlmFieldGroup data-slot="checkbox-group">
							<div hlmField orientation="horizontal">
								<hlm-checkbox inputId="field-group-push-task" />
								<label hlmFieldLabel for="field-group-push-task" class="font-normal">Push notifications</label>
							</div>
							<div hlmField orientation="horizontal">
								<hlm-checkbox inputId="field-group-email-task" />
								<label hlmFieldLabel for="field-group-email-task" class="font-normal">Email notifications</label>
							</div>
						</div>
					</fieldset>
				</div>
			</div>
		`,
	}),
});

/**
 * Visual divider to separate sections inside a `HlmFieldGroup` . Accepts optional inline content.
 */
export const FieldSeparator = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-xs">
				<div hlmFieldGroup>
					<div hlmField>
						<label hlmFieldLabel for="field-separator-email">Email</label>
						<input hlmInput id="field-separator-email" type="email" placeholder="m@example.com" />
					</div>
					<div hlmField>
						<button hlmBtn type="submit">Login</button>
					</div>
					<hlm-field-separator>Or continue with</hlm-field-separator>
					<div hlmField>
						<button hlmBtn variant="outline" type="button">
							<ng-icon name="remixGithubFill" class="text-xl" />
							Login with GitHub
						</button>
						<p hlmFieldDescription class="text-center">
							Don't have an account?
							<a routerLink=".">Sign up</a>
						</p>
					</div>
				</div>
			</div>
		`,
	}),
});

/**
 * - **Vertical fields:** Default orientation stacks label, control, and helper text—ideal for
 *   mobile-first layouts.
 * - **Horizontal fields:** Set `orientation="horizontal"` on `HlmField` to align the label and
 *   control side-by-side. Pair with `HlmFieldContent` to keep descriptions aligned.
 * - **Responsive fields:** Set `orientation="responsive"` for automatic column layouts inside
 *   container-aware parents. Apply `@container/field-group` classes on `HlmFieldGroup` to switch
 *   orientations at specific breakpoints.
 */
export const ResponsiveLayout = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-4xl">
				<form>
					<fieldset hlmFieldSet>
						<legend hlmFieldLegend>Profile</legend>
						<p hlmFieldDescription>Fill in your profile information.</p>
						<hlm-field-separator />
						<div hlmFieldGroup>
							<div hlmField orientation="responsive">
								<div hlmFieldContent>
									<label hlmFieldLabel for="field-responsive-name">Name</label>
									<p hlmFieldDescription>Provide your full name for identification</p>
								</div>
								<input hlmInput id="field-responsive-name" type="text" placeholder="Alex Cooper" />
							</div>
							<hlm-field-separator />
							<div hlmField orientation="responsive">
								<div hlmFieldContent>
									<label hlmFieldLabel for="field-responsive-message">Message</label>
									<p hlmFieldDescription>
										You can write your message here. Keep it short, preferably under 100 characters.
									</p>
								</div>
								<textarea
									hlmTextarea
									id="field-responsive-message"
									placeholder="Hello, World!"
									class="min-h-[100px] resize-none sm:min-w-[300px]"
								></textarea>
							</div>
							<hlm-field-separator />
							<div hlmField orientation="responsive">
								<button hlmBtn type="submit">Submit</button>
								<button hlmBtn type="button" variant="outline">Cancel</button>
							</div>
						</div>
					</fieldset>
				</form>
			</div>
		`,
	}),
});
