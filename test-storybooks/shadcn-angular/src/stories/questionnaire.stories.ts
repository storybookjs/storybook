import { QuestionnaireItemStatus, QuestionnaireShortcutMode, answerLabel } from '../lib/questionnaire.shared';
import { ChangeDetectionStrategy, Component, ElementRef, computed, signal, viewChild } from '@angular/core';
import { FormField, FormRoot, form, required, validate } from '@angular/forms/signals';
import { BrnDialog } from '@spartan-ng/brain/dialog';
import { BrnQuestionnaireItemDefinition } from '@spartan-ng/brain/questionnaire';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmQuestionnaire, HlmQuestionnaireImports } from '@spartan-ng/helm/questionnaire';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A multi-step questionnaire with single-choice, multiple-choice, freeform, and skippable
 * questions.
 */
const meta = preview.meta({
	title: 'Components/Questionnaire',
	component: HlmQuestionnaire,
	decorators: [
		moduleMetadata({ imports: [] }),
	],
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form
			hlmQuestionnaire
			class="mx-auto max-w-md"
			[formRoot]="form"
			[items]="items"
			defaultItem="direction"
			shortcuts="letters"
		>
			<div hlmQuestionnaireProgress></div>

			<fieldset hlmQuestionnaireItem name="direction" required [formField]="form.direction">
				<legend hlmQuestionnaireTitle>What should the agent build next?</legend>
				<p hlmQuestionnaireDescription>Choose a direction or describe another task.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="tool-calls">
						<span class="font-medium">Tool call timeline</span>
						<span hlmQuestionnaireChoiceDescription>Show what the agent ran and what came back.</span>
					</label>
					<label hlmQuestionnaireChoice value="approvals">
						<span class="font-medium">Approval checkpoints</span>
						<span hlmQuestionnaireChoiceDescription>Ask before sensitive or destructive actions.</span>
					</label>
					<label hlmQuestionnaireChoice value="handoffs">
						<span class="font-medium">Sub-agent handoffs</span>
						<span hlmQuestionnaireChoiceDescription>Make delegated work and results easier to follow.</span>
					</label>
					<input hlmQuestionnaireInput aria-label="Another agent feature" placeholder="Describe another feature…" />
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="signals" multiple [formField]="form.signals">
				<legend hlmQuestionnaireTitle>What should every progress update include?</legend>
				<p hlmQuestionnaireDescription>Select all that apply, or skip this question.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="progress">Progress</label>
					<label hlmQuestionnaireChoice value="decisions">Decisions</label>
					<label hlmQuestionnaireChoice value="risks">Risks</label>
					<label hlmQuestionnaireChoice value="next-step">Next step</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="timing" required [formField]="form.timing">
				<legend hlmQuestionnaireTitle>When should work begin?</legend>
				<p hlmQuestionnaireDescription>Choose when the agent should begin the work.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="now">Start now</label>
					<label hlmQuestionnaireChoice value="next-cycle">Next development cycle</label>
					<label hlmQuestionnaireChoice value="backlog">Add it to the backlog</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnairePrevious>Previous</button>
				<button hlmQuestionnaireSkip>Skip</button>
				<button hlmQuestionnaireNext>Next</button>
				<button hlmQuestionnaireSubmit>Save plan</button>
			</div>
		</form>
	`,
})
class QuestionnairePreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{
			name: 'direction',
			required: true,
			choices: [{ value: 'tool-calls' }, { value: 'approvals' }, { value: 'handoffs' }],
		},
		{
			name: 'signals',
			required: false,
			choices: [{ value: 'progress' }, { value: 'decisions' }, { value: 'risks' }, { value: 'next-step' }],
		},
		{
			name: 'timing',
			required: true,
			choices: [{ value: 'now' }, { value: 'next-cycle' }, { value: 'backlog' }],
		},
	];

	protected readonly _model = signal({
		direction: '',
		signals: [] as string[],
		timing: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.direction);
			required(schemaPath.timing);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Agent plan saved', {
						description: `Direction: ${answerLabel(answers.direction)} · Progress signals: ${answerLabel(answers.signals)} · Timing: ${answerLabel(answers.timing)}`,
					});
				},
			},
		},
	);
}

export const Demo = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnairePreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-multiple-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items" shortcuts="letters">
			<fieldset hlmQuestionnaireItem name="context" multiple required [formField]="form.context">
				<legend hlmQuestionnaireTitle>What context should the agent inspect?</legend>
				<p hlmQuestionnaireDescription>Select every source that may affect the implementation.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="source">Relevant source files</label>
					<label hlmQuestionnaireChoice value="tests">Existing tests</label>
					<label hlmQuestionnaireChoice value="docs">Architecture documentation</label>
					<label hlmQuestionnaireChoice value="history">Recent commit history</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnaireSubmit>Share context</button>
			</div>
		</form>
	`,
})
class QuestionnaireMultiplePreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{
			name: 'context',
			required: true,
			choices: [{ value: 'source' }, { value: 'tests' }, { value: 'docs' }, { value: 'history' }],
		},
	];

	protected readonly _model = signal({
		context: [] as string[],
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.context);
		},
		{
			submission: {
				action: async () => {
					toast('Context selected', {
						description: `Context: ${answerLabel(this._model().context)}`,
					});
				},
			},
		},
	);
}

/** Use `multiple` for an item that accepts more than one fixed answer. */
export const MultipleSelection = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireMultiplePreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-multiple-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-freeform-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items" shortcuts="letters">
			<fieldset hlmQuestionnaireItem name="approach" required [formField]="form.approach">
				<legend hlmQuestionnaireTitle>How should the agent approach this refactor?</legend>
				<p hlmQuestionnaireDescription>Choose a strategy or write a more specific instruction.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="incremental">Make the smallest safe change</label>
					<label hlmQuestionnaireChoice value="module">Refactor one module at a time</label>
					<label hlmQuestionnaireChoice value="rewrite">Replace the implementation completely</label>
					<input
						hlmQuestionnaireInput
						aria-label="Another refactoring approach"
						placeholder="Describe another approach…"
					/>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnaireSubmit>Use this approach</button>
			</div>
		</form>
	`,
})
class QuestionnaireFreeformPreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{
			name: 'approach',
			required: true,
			choices: [{ value: 'incremental' }, { value: 'module' }, { value: 'rewrite' }],
		},
	];

	protected readonly _model = signal({
		approach: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.approach);
		},
		{
			submission: {
				action: async () => {
					toast('Approach selected', {
						description: `Approach: ${answerLabel(this._model().approach)}`,
					});
				},
			},
		},
	);
}

/**
 * Compose `hlmQuestionnaireInput` with fixed choices when the user can provide another answer.
 */
export const FreeformAnswer = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireFreeformPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-freeform-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-skip-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items" defaultItem="task">
			<div hlmQuestionnaireProgress></div>

			<fieldset hlmQuestionnaireItem name="task" required [formField]="form.task">
				<legend hlmQuestionnaireTitle>What kind of change is this?</legend>
				<p hlmQuestionnaireDescription>Choose the category that best describes the work.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="feature">New feature</label>
					<label hlmQuestionnaireChoice value="fix">Bug fix</label>
					<label hlmQuestionnaireChoice value="refactor">Refactor</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset
				hlmQuestionnaireItem
				name="constraints"
				[formField]="form.constraints"
				(statusChange)="onConstraintStatus($event)"
			>
				<legend hlmQuestionnaireTitle>Are there any implementation constraints?</legend>
				<p hlmQuestionnaireDescription>Answer if needed, or intentionally skip this question.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="no-dependencies">Do not add dependencies</label>
					<label hlmQuestionnaireChoice value="no-migrations">Do not change the database</label>
					<label hlmQuestionnaireChoice value="preserve-api">Preserve the public API</label>
					<input
						hlmQuestionnaireInput
						aria-label="Another implementation constraint"
						placeholder="Describe another constraint…"
					/>
				</div>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="review" required [formField]="form.review">
				<legend hlmQuestionnaireTitle>How should the work be reviewed?</legend>
				<p hlmQuestionnaireDescription>Choose the checks the agent should complete before handoff.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="tests">Run the test suite</label>
					<label hlmQuestionnaireChoice value="diff">Review the final diff</label>
					<label hlmQuestionnaireChoice value="both">Tests and diff review</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnairePrevious>Previous</button>
				<button hlmQuestionnaireSkip>Skip</button>
				<button hlmQuestionnaireNext>Next</button>
				<button hlmQuestionnaireSubmit>Submit brief</button>
			</div>
		</form>
	`,
})
class QuestionnaireSkipPreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{ name: 'task', required: true },
		{ name: 'constraints' },
		{ name: 'review', required: true },
	];

	private readonly _constraintStatus = signal<QuestionnaireItemStatus>('unanswered');

	protected readonly _model = signal({
		task: '',
		constraints: '',
		review: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.task);
			required(schemaPath.review);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					const constraints = this._constraintStatus() === 'skipped' ? 'Skipped' : answerLabel(answers.constraints);

					toast('Agent brief submitted', {
						description: `Task: ${answerLabel(answers.task)} · Constraints: ${constraints} · Review: ${answerLabel(answers.review)}`,
					});
				},
			},
		},
	);

	protected onConstraintStatus(status: QuestionnaireItemStatus): void {
		this._constraintStatus.set(status);
	}
}

/** Add `hlmQuestionnaireSkip` when an optional item may be intentionally left unanswered. */
export const ExplicitSkip = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireSkipPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-skip-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
type ShortcutSelectValue = 'none' | 'letters' | 'numbers';

@Component({
	selector: 'spartan-questionnaire-shortcuts-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports, HlmSelectImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'relative flex min-h-[350px] w-full flex-1 self-stretch justify-center py-6',
		// Clicking the preview (not the mode select) focuses the questionnaire so A/B/C keys work.
		'(pointerdown)': 'onPreviewPointerDown($event)',
	},
	template: `
		<div class="relative mx-auto flex h-full min-h-[300px] w-full max-w-md flex-col">
			<label class="sr-only" for="questionnaire-shortcut-style">Shortcut style</label>
			<hlm-select
				class="absolute end-0 top-0 z-10"
				[value]="shortcutsSelectValue()"
				[itemToString]="shortcutLabel"
				(valueChange)="onShortcutsChange($event)"
			>
				<hlm-select-trigger class="w-36" buttonId="questionnaire-shortcut-style">
					<hlm-select-value placeholder="Shortcuts" />
				</hlm-select-trigger>
				<hlm-select-content *hlmSelectPortal>
					<hlm-select-group>
						@for (option of shortcutOptions; track option.value) {
							<hlm-select-item [value]="option.value">{{ option.label }}</hlm-select-item>
						}
					</hlm-select-group>
				</hlm-select-content>
			</hlm-select>

			<form
				#questionnaireForm
				hlmQuestionnaire
				class="mt-auto"
				[formRoot]="form"
				[items]="items"
				defaultItem="action"
				[shortcuts]="shortcuts()"
			>
				<fieldset hlmQuestionnaireItem name="action" required [formField]="form.action">
					<legend hlmQuestionnaireTitle>What should the agent do next?</legend>
					<p hlmQuestionnaireDescription>Use the displayed shortcut or navigate with the keyboard.</p>
					<div hlmQuestionnaireChoices>
						<label hlmQuestionnaireChoice value="inspect">Inspect the implementation</label>
						<label hlmQuestionnaireChoice value="tests">Run the relevant tests</label>
						<label hlmQuestionnaireChoice value="patch">Prepare the patch</label>
					</div>
					<p hlmQuestionnaireError></p>
				</fieldset>

				<div hlmQuestionnaireActions>
					<button hlmQuestionnaireSubmit>Confirm action</button>
				</div>
			</form>
		</div>
	`,
})
class QuestionnaireShortcutsPreview {
	private readonly _questionnaireEl = viewChild<ElementRef<HTMLFormElement>>('questionnaireForm');

	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{
			name: 'action',
			required: true,
			choices: [{ value: 'inspect' }, { value: 'tests' }, { value: 'patch' }],
		},
	];

	public readonly shortcutOptions: readonly { value: ShortcutSelectValue; label: string }[] = [
		{ value: 'none', label: 'No shortcuts' },
		{ value: 'letters', label: 'Letters' },
		{ value: 'numbers', label: 'Numbers' },
	];

	public readonly shortcuts = signal<QuestionnaireShortcutMode>('letters');
	public readonly shortcutsSelectValue = computed<ShortcutSelectValue>(() => this.shortcuts() ?? 'none');

	protected readonly _model = signal({
		action: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.action);
		},
		{
			submission: {
				action: async () => {
					toast('Next action selected', {
						description: `Action: ${answerLabel(this._model().action)} · Shortcuts: ${this.shortcuts() ?? 'none'}`,
					});
				},
			},
		},
	);

	protected readonly shortcutLabel = (value: ShortcutSelectValue) =>
		this.shortcutOptions.find((option) => option.value === value)?.label ?? '';

	protected onShortcutsChange(value: ShortcutSelectValue | null | undefined): void {
		if (value === 'letters' || value === 'numbers') {
			this.shortcuts.set(value);
		} else {
			this.shortcuts.set(null);
		}

		// Return focus to the questionnaire so the next keypress is a shortcut, not lost on the select.
		queueMicrotask(() => this.focusQuestionnaire());
	}

	protected onPreviewPointerDown(event: PointerEvent): void {
		const target = event.target;
		if (!(target instanceof Element)) {
			return;
		}

		// Let the mode select keep focus while open / being used.
		if (target.closest('[data-slot="select"], [data-slot="select-trigger"], [data-slot="select-content"]')) {
			return;
		}

		this.focusQuestionnaire();
	}

	private focusQuestionnaire(): void {
		this._questionnaireEl()?.nativeElement.focus({ preventScroll: true });
	}
}

/** Assign a letter or number key to each answer with `shortcuts` . */
export const Shortcuts = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireShortcutsPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-shortcuts-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
const items: readonly BrnQuestionnaireItemDefinition[] = [
	{ name: 'detail', required: true },
	{ name: 'audience', required: true },
];

@Component({
	selector: 'spartan-questionnaire-validation-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports, HlmCardImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items" [(item)]="item">
			<hlm-card class="w-full">
				<fieldset
					hlmQuestionnaireItem
					name="detail"
					required
					[formField]="form.detail"
					[itemInvalid]="_detailInvalid()"
				>
					<hlm-card-header>
						<legend hlmQuestionnaireTitle>How much detail should the answer include?</legend>
						<p hlmQuestionnaireDescription>Choose the response depth.</p>
						<div hlmCardAction>
							<div hlmQuestionnaireProgress class="min-w-0" valueText="%current / %total"></div>
						</div>
					</hlm-card-header>
					<div hlmCardContent>
						<div hlmQuestionnaireChoices>
							<label hlmQuestionnaireChoice value="summary">Concise summary</label>
							<label hlmQuestionnaireChoice value="complete">Complete answer</label>
						</div>
						<p hlmQuestionnaireError [message]="_detailError()"></p>
					</div>
				</fieldset>

				<fieldset
					hlmQuestionnaireItem
					name="audience"
					required
					[formField]="form.audience"
					[itemInvalid]="_audienceInvalid()"
				>
					<hlm-card-header>
						<legend hlmQuestionnaireTitle>Who will read the answer?</legend>
						<p hlmQuestionnaireDescription>Public answers require complete context.</p>
						<div hlmCardAction>
							<div hlmQuestionnaireProgress class="min-w-0" valueText="%current / %total"></div>
						</div>
					</hlm-card-header>
					<div hlmCardContent>
						<div hlmQuestionnaireChoices>
							<label hlmQuestionnaireChoice value="team">My team</label>
							<label hlmQuestionnaireChoice value="public">Public audience</label>
						</div>
						<p hlmQuestionnaireError [message]="_audienceError()"></p>
					</div>
				</fieldset>

				<hlm-card-footer>
					<div hlmQuestionnaireActions>
						<button hlmQuestionnairePrevious>Previous</button>
						<button hlmQuestionnaireNext>Next</button>
						<button hlmQuestionnaireSubmit>Validate answers</button>
					</div>
				</hlm-card-footer>
			</hlm-card>
		</form>
	`,
})
class QuestionnaireValidationPreview {
	public readonly items = items;
	public readonly item = signal('detail');

	protected readonly _model = signal({
		detail: '',
		audience: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.detail, { message: 'Choose how much detail the answer should include.' });
			required(schemaPath.audience, { message: 'Choose who will read the answer.' });
			validate(schemaPath.detail, ({ valueOf }) => {
				if (valueOf(schemaPath.audience) === 'public' && valueOf(schemaPath.detail) === 'summary') {
					return {
						kind: 'incomplete',
						message: 'Public answers need enough context. Choose a complete answer.',
					};
				}

				return undefined;
			});
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Agent response configured', {
						description: `Detail: ${answers.detail} · Audience: ${answers.audience}`,
					});
				},
			},
		},
	);

	protected readonly _detailInvalid = computed(() => {
		const field = this.form.detail();
		return field.touched() && field.invalid();
	});

	protected readonly _audienceInvalid = computed(() => {
		const field = this.form.audience();
		return field.touched() && field.invalid();
	});

	protected readonly _detailError = computed(() => {
		const field = this.form.detail();
		if (!field.touched() || !field.invalid()) {
			return undefined;
		}

		return field.errors()[0]?.message;
	});

	protected readonly _audienceError = computed(() => {
		const field = this.form.audience();
		if (!field.touched() || !field.invalid()) {
			return undefined;
		}

		return field.errors()[0]?.message;
	});
}

/**
 * Use Signal Forms `required()` and `validate()` to return to an invalid item and present its
 * error.
 */
export const CustomValidation = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireValidationPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-validation-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
const itemLabels: Record<string, string> = {
	scope: 'Change scope',
	checks: 'Verification',
	output: 'Final output',
};

@Component({
	selector: 'spartan-questionnaire-controlled-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'relative flex w-full justify-center py-6',
	},
	template: `
		<div class="relative mx-auto flex h-full w-full max-w-md flex-col">
			<p class="text-muted-foreground absolute end-0 top-0 text-sm" role="status">
				Current checkpoint: {{ currentLabel() }}
			</p>

			<form hlmQuestionnaire class="mt-auto" [formRoot]="form" [items]="items" [(item)]="item">
				<div hlmQuestionnaireProgress></div>

				<fieldset hlmQuestionnaireItem name="scope" required [formField]="form.scope">
					<legend hlmQuestionnaireTitle>What may the agent change?</legend>
					<p hlmQuestionnaireDescription>The host stores the active checkpoint while Questionnaire navigates.</p>
					<div hlmQuestionnaireChoices>
						<label hlmQuestionnaireChoice value="component">Only the target component</label>
						<label hlmQuestionnaireChoice value="tests">Component and related tests</label>
						<label hlmQuestionnaireChoice value="feature">The complete feature area</label>
					</div>
					<p hlmQuestionnaireError></p>
				</fieldset>

				<fieldset hlmQuestionnaireItem name="checks" required [formField]="form.checks">
					<legend hlmQuestionnaireTitle>Which verification level should it use?</legend>
					<div hlmQuestionnaireChoices>
						<label hlmQuestionnaireChoice value="targeted">Targeted tests</label>
						<label hlmQuestionnaireChoice value="package">Package tests and typecheck</label>
						<label hlmQuestionnaireChoice value="full">Full workspace verification</label>
					</div>
					<p hlmQuestionnaireError></p>
				</fieldset>

				<fieldset hlmQuestionnaireItem name="output" required [formField]="form.output">
					<legend hlmQuestionnaireTitle>What should the agent return when finished?</legend>
					<div hlmQuestionnaireChoices>
						<label hlmQuestionnaireChoice value="summary">Concise summary</label>
						<label hlmQuestionnaireChoice value="diff">Summary with changed files</label>
						<label hlmQuestionnaireChoice value="handoff">Detailed implementation handoff</label>
					</div>
					<p hlmQuestionnaireError></p>
				</fieldset>

				<div hlmQuestionnaireActions>
					<button hlmQuestionnairePrevious>Previous</button>
					<button hlmQuestionnaireNext>Next</button>
					<button hlmQuestionnaireSubmit>Save workflow</button>
				</div>
			</form>
		</div>
	`,
})
class QuestionnaireControlledPreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{ name: 'scope', required: true },
		{ name: 'checks', required: true },
		{ name: 'output', required: true },
	];

	public readonly item = signal('scope');
	public readonly currentLabel = computed(() => itemLabels[this.item()] ?? this.item());

	protected readonly _model = signal({
		scope: '',
		checks: '',
		output: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.scope);
			required(schemaPath.checks);
			required(schemaPath.output);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Agent workflow configured', {
						description: `Scope: ${answerLabel(answers.scope)} · Verification: ${answerLabel(answers.checks)} · Output: ${answerLabel(answers.output)}`,
					});
				},
			},
		},
	);
}

/** Control the active item from host state with `[(item)]` . */
export const Controlled = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireControlledPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-controlled-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-resume-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports, HlmButtonImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form
			hlmQuestionnaire
			class="mx-auto max-w-md"
			[formRoot]="form"
			[items]="items"
			defaultItem="verification"
			(reset)="onReset()"
		>
			<div hlmQuestionnaireProgress></div>

			<fieldset hlmQuestionnaireItem name="change" required [formField]="form.change">
				<legend hlmQuestionnaireTitle>What kind of migration is this?</legend>
				<p hlmQuestionnaireDescription>This answer was saved during the previous session.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="incremental" defaultChecked>Incremental migration</label>
					<label hlmQuestionnaireChoice value="cutover">Single cutover</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="verification" multiple required [formField]="form.verification">
				<legend hlmQuestionnaireTitle>How should the migration be verified?</legend>
				<p hlmQuestionnaireDescription>These checks were selected during the previous session.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="tests" defaultChecked>Run migration tests</label>
					<label hlmQuestionnaireChoice value="typecheck" defaultChecked>Run the typecheck</label>
					<label hlmQuestionnaireChoice value="manual">Perform a manual smoke test</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="notes" [formField]="form.notes">
				<legend hlmQuestionnaireTitle>Anything else the agent should remember?</legend>
				<p hlmQuestionnaireDescription>This note was saved with the draft.</p>
				<input
					hlmQuestionnaireInput
					aria-label="Saved migration note"
					[defaultValue]="noteDefault"
					[attr.defaultValue]="noteDefault"
				/>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmBtn type="reset" variant="outline">Reset changes</button>
				<button hlmQuestionnairePrevious>Previous</button>
				<button hlmQuestionnaireNext>Next</button>
				<button hlmQuestionnaireSubmit>Update draft</button>
			</div>
		</form>
	`,
})
class QuestionnaireResumePreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{ name: 'change', required: true },
		{ name: 'verification', required: true },
		{ name: 'notes' },
	];

	public readonly noteDefault = 'Keep the existing public API stable.';

	protected readonly _model = signal({
		change: 'incremental',
		verification: ['tests', 'typecheck'] as string[],
		notes: 'Keep the existing public API stable.',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.change);
			required(schemaPath.verification);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Draft updated', {
						description: `Migration: ${answerLabel(answers.change)} · Verification: ${answerLabel(answers.verification)} · Notes: ${answerLabel(answers.notes)}`,
					});
				},
			},
		},
	);

	protected onReset(): void {
		toast('Saved answers restored');
	}
}

/**
 * Restore a saved active item and default answers, then reset changes back to that saved state.
 */
export const Resume = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireResumePreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-resume-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-conditional-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items()" defaultItem="runtime">
			<div hlmQuestionnaireProgress></div>

			<fieldset hlmQuestionnaireItem name="runtime" required [formField]="form.runtime">
				<legend hlmQuestionnaireTitle>Where should the agent run?</legend>
				<p hlmQuestionnaireDescription>Cloud runs add an environment question to this flow.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="local">Local workspace</label>
					<label hlmQuestionnaireChoice value="cloud">Cloud workspace</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset
				hlmQuestionnaireItem
				name="environment"
				required
				[formField]="form.environment"
				[disabled]="_model().runtime !== 'cloud'"
			>
				<legend hlmQuestionnaireTitle>Which cloud environment should it use?</legend>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="preview">Preview</label>
					<label hlmQuestionnaireChoice value="staging">Staging</label>
					<label hlmQuestionnaireChoice value="isolated">Isolated sandbox</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="approval" required [formField]="form.approval">
				<legend hlmQuestionnaireTitle>When should the agent request approval?</legend>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="writes">Before writing files</label>
					<label hlmQuestionnaireChoice value="commands">Before running commands</label>
					<label hlmQuestionnaireChoice value="sensitive">Only for sensitive actions</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnairePrevious>Previous</button>
				<button hlmQuestionnaireNext>Next</button>
				<button hlmQuestionnaireSubmit>Save execution plan</button>
			</div>
		</form>
	`,
})
class QuestionnaireConditionalPreview {
	protected readonly _model = signal({
		runtime: 'local',
		environment: '',
		approval: '',
	});

	public readonly items = computed(() => [
		{ name: 'runtime', required: true },
		{
			name: 'environment',
			required: true,
			disabled: this._model().runtime !== 'cloud',
		},
		{ name: 'approval', required: true },
	]);

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.runtime);
			required(schemaPath.approval);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Execution plan saved', {
						description: `Runtime: ${answerLabel(answers.runtime)} · Environment: ${answerLabel(answers.environment, 'Not applicable')} · Approval: ${answerLabel(answers.approval)}`,
					});
				},
			},
		},
	);
}

/** Disable items that do not apply to the user's earlier answers. */
export const ConditionalItems = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireConditionalPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-conditional-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
type ItemName = 'permission' | 'verification';

@Component({
	selector: 'spartan-questionnaire-navigation-state-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items" [(item)]="item">
			<div hlmQuestionnaireProgress></div>

			<fieldset
				hlmQuestionnaireItem
				name="permission"
				required
				[formField]="form.permission"
				(statusChange)="setStatus('permission', $event)"
			>
				<legend hlmQuestionnaireTitle>What may the agent modify?</legend>
				<p hlmQuestionnaireDescription>Next is intentionally disabled until an answer is selected.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="files">Project files</label>
					<label hlmQuestionnaireChoice value="tests">Project files and tests</label>
					<label hlmQuestionnaireChoice value="config">Files, tests, and configuration</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset
				hlmQuestionnaireItem
				name="verification"
				required
				[formField]="form.verification"
				(statusChange)="setStatus('verification', $event)"
			>
				<legend hlmQuestionnaireTitle>What must pass before completion?</legend>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="tests">Tests</label>
					<label hlmQuestionnaireChoice value="types">Tests and types</label>
					<label hlmQuestionnaireChoice value="all">Tests, types, and visual QA</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnairePrevious>Previous</button>
				<button
					hlmQuestionnaireNext
					variant="secondary"
					class="data-[status=unanswered]:opacity-50"
					[attr.data-status]="activeStatus()"
					[disabled]="unanswered()"
				>
					Next
				</button>
				<button hlmQuestionnaireSubmit [disabled]="unanswered()">Save permissions</button>
			</div>
		</form>
	`,
})
class QuestionnaireNavigationStatePreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{ name: 'permission', required: true },
		{ name: 'verification', required: true },
	];

	public readonly item = signal<ItemName>('permission');
	private readonly _statuses = signal<Record<ItemName, QuestionnaireItemStatus>>({
		permission: 'unanswered',
		verification: 'unanswered',
	});

	public readonly activeStatus = computed(() => this._statuses()[this.item()]);
	public readonly unanswered = computed(() => this.activeStatus() === 'unanswered');

	protected readonly _model = signal({
		permission: '',
		verification: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.permission);
			required(schemaPath.verification);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Permissions saved', {
						description: `Permission: ${answerLabel(answers.permission)} · Verification: ${answerLabel(answers.verification)}`,
					});
				},
			},
		},
	);

	protected setStatus(name: ItemName, status: QuestionnaireItemStatus): void {
		this._statuses.update((current) => ({ ...current, [name]: status }));
	}
}

/**
 * Read item status from `statusChange` to opt into disabled navigation and custom action styling.
 */
export const NavigationState = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireNavigationStatePreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-navigation-state-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-progress-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items" defaultItem="scope">
			<div hlmQuestionnaireProgress #progress="hlmQuestionnaireProgress" class="w-full">
				<div class="mb-2 flex gap-1.5" aria-hidden="true">
					@for (filled of progress.segments(); track $index) {
						<span
							[attr.data-filled]="filled || null"
							class="data-filled:bg-primary bg-muted h-1.5 flex-1 rounded-full transition-colors"
						></span>
					}
				</div>
				<span>Checkpoint {{ progress.current() }} of {{ progress.total() }}</span>
			</div>

			<fieldset hlmQuestionnaireItem name="scope" required [formField]="form.scope">
				<legend hlmQuestionnaireTitle>How large is the change?</legend>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="small">Small patch</label>
					<label hlmQuestionnaireChoice value="medium">Feature-sized change</label>
					<label hlmQuestionnaireChoice value="large">Cross-package change</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="strategy" required [formField]="form.strategy">
				<legend hlmQuestionnaireTitle>How should commits be organized?</legend>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="single">Single commit</label>
					<label hlmQuestionnaireChoice value="logical">Logical commits</label>
					<label hlmQuestionnaireChoice value="squash">Squash before review</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="tests" required [formField]="form.tests">
				<legend hlmQuestionnaireTitle>Which tests should run?</legend>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="targeted">Targeted tests</label>
					<label hlmQuestionnaireChoice value="package">Package suite</label>
					<label hlmQuestionnaireChoice value="workspace">Full workspace</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem name="delivery" required [formField]="form.delivery">
				<legend hlmQuestionnaireTitle>How should the work be delivered?</legend>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="patch">Patch only</label>
					<label hlmQuestionnaireChoice value="commit">Committed locally</label>
					<label hlmQuestionnaireChoice value="branch">Push a review branch</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnairePrevious>Previous</button>
				<button hlmQuestionnaireNext>Next</button>
				<button hlmQuestionnaireSubmit>Finish plan</button>
			</div>
		</form>
	`,
})
class QuestionnaireProgressPreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{ name: 'scope', required: true },
		{ name: 'strategy', required: true },
		{ name: 'tests', required: true },
		{ name: 'delivery', required: true },
	];

	protected readonly _model = signal({
		scope: '',
		strategy: '',
		tests: '',
		delivery: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.scope);
			required(schemaPath.strategy);
			required(schemaPath.tests);
			required(schemaPath.delivery);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Pull request plan ready', {
						description: `Scope: ${answerLabel(answers.scope)} · Commits: ${answerLabel(answers.strategy)} · Tests: ${answerLabel(answers.tests)} · Delivery: ${answerLabel(answers.delivery)}`,
					});
				},
			},
		},
	);
}

/** Use progress state to build a custom progress indicator. */
export const CustomProgress = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireProgressPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-progress-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
const itemClassName =
	'data-active:animate-in data-active:fade-in-0 data-active:slide-in-from-bottom-2 data-active:duration-300 motion-reduce:animate-none';

@Component({
	selector: 'spartan-questionnaire-animated-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form hlmQuestionnaire class="mx-auto max-w-md" [formRoot]="form" [items]="items" defaultItem="task">
			<div hlmQuestionnaireProgress></div>

			<fieldset hlmQuestionnaireItem class="${itemClassName}" name="task" required [formField]="form.task">
				<legend hlmQuestionnaireTitle>What should the agent do?</legend>
				<p hlmQuestionnaireDescription>Choose the task for this run.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="implement">Implement the requested change</label>
					<label hlmQuestionnaireChoice value="debug">Debug the current behavior</label>
					<label hlmQuestionnaireChoice value="review">Review the implementation</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem class="${itemClassName}" name="review" required [formField]="form.review">
				<legend hlmQuestionnaireTitle>How should the work be reviewed?</legend>
				<p hlmQuestionnaireDescription>Select the verification depth.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="targeted">Targeted checks</label>
					<label hlmQuestionnaireChoice value="complete">Complete test suite</label>
					<label hlmQuestionnaireChoice value="manual">Tests and manual QA</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<fieldset hlmQuestionnaireItem class="${itemClassName}" name="delivery" required [formField]="form.delivery">
				<legend hlmQuestionnaireTitle>How should the result be delivered?</legend>
				<p hlmQuestionnaireDescription>Choose the final handoff format.</p>
				<div hlmQuestionnaireChoices>
					<label hlmQuestionnaireChoice value="summary">Concise summary</label>
					<label hlmQuestionnaireChoice value="diff">Summary and changed files</label>
					<label hlmQuestionnaireChoice value="handoff">Detailed review handoff</label>
				</div>
				<p hlmQuestionnaireError></p>
			</fieldset>

			<div hlmQuestionnaireActions>
				<button hlmQuestionnairePrevious>Previous</button>
				<button hlmQuestionnaireNext>Next</button>
				<button hlmQuestionnaireSubmit>Save workflow</button>
			</div>
		</form>
	`,
})
class QuestionnaireAnimatedPreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{ name: 'task', required: true },
		{ name: 'review', required: true },
		{ name: 'delivery', required: true },
	];

	protected readonly _model = signal({
		task: '',
		review: '',
		delivery: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.task);
			required(schemaPath.review);
			required(schemaPath.delivery);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Agent workflow saved', {
						description: `Task: ${answerLabel(answers.task)} · Review: ${answerLabel(answers.review)} · Delivery: ${answerLabel(answers.delivery)}`,
					});
				},
			},
		},
	);
}

/** Animate the active item while keeping progress and navigation stationary. */
export const AnimatedItems = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireAnimatedPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-animated-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-card-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports, HlmCardImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<form
			hlmQuestionnaire
			class="mx-auto max-w-md"
			[formRoot]="form"
			[items]="items"
			defaultItem="task"
			shortcuts="numbers"
		>
			<hlm-card>
				<fieldset hlmQuestionnaireItem name="task" required aria-labelledby="task-title" [formField]="form.task">
					<hlm-card-header>
						<legend hlmQuestionnaireTitle hlmCardTitle id="task-title">What should the agent work on?</legend>
						<p hlmQuestionnaireDescription hlmCardDescription>Choose the task that should be handled next.</p>
						<div hlmCardAction>
							<div hlmQuestionnaireProgress></div>
						</div>
					</hlm-card-header>
					<div hlmCardContent>
						<div hlmQuestionnaireChoices>
							<label hlmQuestionnaireChoice value="fix">Fix the failing tests</label>
							<label hlmQuestionnaireChoice value="refactor">Refactor the data layer</label>
							<label hlmQuestionnaireChoice value="docs">Update the integration guide</label>
						</div>
						<p hlmQuestionnaireError></p>
					</div>
				</fieldset>

				<fieldset hlmQuestionnaireItem name="output" required aria-labelledby="output-title" [formField]="form.output">
					<hlm-card-header>
						<legend hlmQuestionnaireTitle hlmCardTitle id="output-title">What should the final handoff include?</legend>
						<p hlmQuestionnaireDescription hlmCardDescription>Pick the level of detail needed for review.</p>
						<div hlmCardAction>
							<div hlmQuestionnaireProgress></div>
						</div>
					</hlm-card-header>
					<div hlmCardContent>
						<div hlmQuestionnaireChoices>
							<label hlmQuestionnaireChoice value="summary">Summary only</label>
							<label hlmQuestionnaireChoice value="files">Summary and changed files</label>
							<label hlmQuestionnaireChoice value="review">Full review handoff</label>
						</div>
						<p hlmQuestionnaireError></p>
					</div>
				</fieldset>

				<hlm-card-footer>
					<div hlmQuestionnaireActions class="w-full">
						<button hlmQuestionnairePrevious>Previous</button>
						<button hlmQuestionnaireNext>Next</button>
						<button hlmQuestionnaireSubmit>Create task</button>
					</div>
				</hlm-card-footer>
			</hlm-card>
		</form>
	`,
})
class QuestionnaireCardPreview {
	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{
			name: 'task',
			required: true,
			choices: [{ value: 'fix' }, { value: 'refactor' }, { value: 'docs' }],
		},
		{
			name: 'output',
			required: true,
			choices: [{ value: 'summary' }, { value: 'files' }, { value: 'review' }],
		},
	];

	protected readonly _model = signal({
		task: '',
		output: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.task);
			required(schemaPath.output);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					toast('Agent task created', {
						description: `Task: ${answerLabel(answers.task)} · Handoff: ${answerLabel(answers.output)}`,
					});
				},
			},
		},
	);
}

/**
 * Compose Questionnaire with Card slots while keeping the question title and description semantic.
 */
export const Card = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireCardPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-card-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-questionnaire-dialog-preview',
	imports: [FormRoot, FormField, HlmQuestionnaireImports, HlmDialogImports, HlmButtonImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full justify-center py-6',
	},
	template: `
		<hlm-dialog>
			<button hlmDialogTrigger hlmBtn variant="outline">Open clarification</button>
			<hlm-dialog-content *hlmDialogPortal="let ctx">
				<form hlmQuestionnaire [formRoot]="form" [items]="items" defaultItem="scope">
					<fieldset hlmQuestionnaireItem name="scope" required [formField]="form.scope">
						<hlm-dialog-header>
							<div hlmQuestionnaireProgress></div>
							<legend hlmQuestionnaireTitle hlmDialogTitle>Which files are in scope?</legend>
							<p hlmQuestionnaireDescription hlmDialogDescription>
								Choose how broadly the agent can update the workspace.
							</p>
						</hlm-dialog-header>
						<div hlmQuestionnaireChoices>
							<label hlmQuestionnaireChoice value="component">Component only</label>
							<label hlmQuestionnaireChoice value="feature">Complete feature directory</label>
							<label hlmQuestionnaireChoice value="workspace">Any related workspace file</label>
						</div>
						<p hlmQuestionnaireError></p>
					</fieldset>

					<fieldset hlmQuestionnaireItem name="tests" required [formField]="form.tests">
						<hlm-dialog-header>
							<div hlmQuestionnaireProgress></div>
							<legend hlmQuestionnaireTitle hlmDialogTitle>How much verification is needed?</legend>
							<p hlmQuestionnaireDescription hlmDialogDescription>
								Choose the checks the agent should run before handoff.
							</p>
						</hlm-dialog-header>
						<div hlmQuestionnaireChoices>
							<label hlmQuestionnaireChoice value="targeted">Targeted tests</label>
							<label hlmQuestionnaireChoice value="package">Package tests</label>
							<label hlmQuestionnaireChoice value="full">Full workspace verification</label>
						</div>
						<p hlmQuestionnaireError></p>
					</fieldset>

					<hlm-dialog-footer>
						<button hlmBtn type="button" variant="outline" hlmDialogClose>Cancel</button>
						<div hlmQuestionnaireActions>
							<button hlmQuestionnairePrevious>Previous</button>
							<button hlmQuestionnaireNext>Next</button>
							<button hlmQuestionnaireSubmit>Send answer</button>
						</div>
					</hlm-dialog-footer>
				</form>
			</hlm-dialog-content>
		</hlm-dialog>
	`,
})
class QuestionnaireDialogPreview {
	private readonly _dialog = viewChild(BrnDialog);

	public readonly items: readonly BrnQuestionnaireItemDefinition[] = [
		{ name: 'scope', required: true },
		{ name: 'tests', required: true },
	];

	protected readonly _model = signal({
		scope: '',
		tests: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.scope);
			required(schemaPath.tests);
		},
		{
			submission: {
				action: async () => {
					const answers = this._model();
					this._dialog()?.close({});
					toast('Clarification sent', {
						description: `Scope: ${answerLabel(answers.scope)} · Verification: ${answerLabel(answers.tests)}`,
					});
				},
			},
		},
	);
}

/**
 * Compose Questionnaire inside a Dialog while keeping cancellation and dismissal host-owned.
 */
export const Dialog = meta.story({
	decorators: [moduleMetadata({ imports: [QuestionnaireDialogPreview] })],
	render: () => ({
		template: `
			<spartan-questionnaire-dialog-preview />
		`,
	}),
});
