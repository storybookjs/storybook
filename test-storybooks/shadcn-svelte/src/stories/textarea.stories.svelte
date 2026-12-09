<script module lang="ts">
	import { Textarea } from "$lib/components/ui/textarea/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import preview from "../../.storybook/preview";

	/** Displays a form textarea or a component that looks like a textarea. */
	const { Story } = preview.meta({
		title: "Components/Textarea",
		component: Textarea,
	});
</script>

<Story name="Demo" asChild>
	<Textarea placeholder="Type your message here." />
</Story>

<!-- Use `Field.Field`, `Field.Label`, and `Field.Description` to create a textarea with a label and description. -->
<Story name="Field" asChild>
	<Field.Field>
		<Field.Label for="textarea-message">Message</Field.Label>
		<Field.Description>Enter your message below.</Field.Description>
		<Textarea id="textarea-message" placeholder="Type your message here." />
	</Field.Field>
</Story>

<!-- Use the `disabled` prop to disable the textarea. To style the disabled state, add the `data-disabled` attribute to the `Field.Field` component. -->
<Story name="Disabled" asChild>
	<Field.Field data-disabled>
		<Field.Label for="textarea-disabled">Message</Field.Label>
		<Textarea id="textarea-disabled" placeholder="Type your message here." disabled />
	</Field.Field>
</Story>

<!-- Use the `aria-invalid` prop to mark the textarea as invalid. To style the invalid state, add the `data-invalid` attribute to the `Field.Field` component. -->
<Story name="Invalid" asChild>
	<Field.Field data-invalid>
		<Field.Label for="textarea-invalid">Message</Field.Label>
		<Textarea id="textarea-invalid" placeholder="Type your message here." aria-invalid />
		<Field.Description>Please enter a valid message.</Field.Description>
	</Field.Field>
</Story>

<!-- Pair with `Button` to create a textarea with a submit button. -->
<Story name="Button" asChild>
	<div class="grid w-full gap-2">
		<Textarea placeholder="Type your message here." />
		<Button>Send message</Button>
	</div>
</Story>
