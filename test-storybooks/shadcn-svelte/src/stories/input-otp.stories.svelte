<script module lang="ts">
	import * as InputOTP from "$lib/components/ui/input-otp/index.js";
	import { REGEXP_ONLY_DIGITS, REGEXP_ONLY_DIGITS_AND_CHARS } from "bits-ui";
	import * as Field from "$lib/components/ui/field/index.js";
	import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
	import * as Card from "$lib/components/ui/card/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import preview from "../../.storybook/preview";

	/** Accessible one-time password component with copy-paste functionality. */
	const { Story } = preview.meta({
		title: "Components/Input OTP",
		component: InputOTP.Root,
	});
</script>

<script lang="ts">
	let value = $state("123456");

	let valueControlled = $state("");

	let valueInvalid = $state("000000");
</script>

<Story name="Demo" asChild>
	<InputOTP.Root maxlength={6} bind:value>
		{#snippet children({ cells })}
			<InputOTP.Group>
				{#each cells as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
		{/snippet}
	</InputOTP.Root>
</Story>

<Story name="Pattern" asChild parameters={{ docs: { description: { story: "Use the `pattern` prop to define a custom pattern for the OTP input.\n\n```svelte showLineNumbers {3,6}\n\u003cscript lang=\"ts\">\n  import * as InputOTP from \"$lib/components/ui/input-otp/index.js\";\n  import { REGEXP_ONLY_DIGITS_AND_CHARS } from \"bits-ui\";\n\u003c/script>\n\n<InputOTP.Root maxlength={6} pattern={REGEXP_ONLY_DIGITS_AND_CHARS}>\n  <!-- ... -->\n</InputOTP.Root>\n```" } } }}>
	<Field.Field class="w-fit">
		<Field.Label for="digits-only">Digits Only</Field.Label>
		<InputOTP.Root id="digits-only" maxlength={6} pattern={REGEXP_ONLY_DIGITS}>
			{#snippet children({ cells })}
				<InputOTP.Group>
					{#each cells as cell (cell)}
						<InputOTP.Slot {cell} />
					{/each}
				</InputOTP.Group>
			{/snippet}
		</InputOTP.Root>
	</Field.Field>
</Story>

<!-- Use the `<InputOTP.Separator />` component to add a separator between input groups. -->
<Story name="Separator" asChild>
	<InputOTP.Root maxlength={6}>
		{#snippet children({ cells })}
			<InputOTP.Group>
				{#each cells.slice(0, 2) as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
			<InputOTP.Separator />
			<InputOTP.Group>
				{#each cells.slice(2, 4) as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
			<InputOTP.Separator />
			<InputOTP.Group>
				{#each cells.slice(4, 6) as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
		{/snippet}
	</InputOTP.Root>
</Story>

<!-- Use the `disabled` prop to disable the input. -->
<Story name="Disabled" asChild>
	<InputOTP.Root id="disabled" maxlength={6} disabled value="123456">
		{#snippet children({ cells })}
			<InputOTP.Group>
				{#each cells.slice(0, 3) as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
			<InputOTP.Separator />
			<InputOTP.Group>
				{#each cells.slice(3, 6) as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
		{/snippet}
	</InputOTP.Root>
</Story>

<!-- Use `bind:value` to control the input value. -->
<Story name="Controlled" asChild>
	<div class="space-y-2">
		<InputOTP.Root maxlength={6} bind:value={valueControlled}>
			{#snippet children({ cells })}
				<InputOTP.Group>
					{#each cells.slice(0, 6) as cell (cell)}
						<InputOTP.Slot {cell} />
					{/each}
				</InputOTP.Group>
			{/snippet}
		</InputOTP.Root>
		<div class="text-center text-sm">
			{valueControlled === "" ? "Enter your one-time password." : `You entered: ${valueControlled}`}
		</div>
	</div>
</Story>

<!-- Use `aria-invalid` on the slots to show an error state. -->
<Story name="Invalid" asChild>
	<InputOTP.Root maxlength={6} bind:value={valueInvalid}>
		{#snippet children({ cells })}
			<InputOTP.Group>
				{#each cells.slice(0, 2) as cell (cell)}
					<InputOTP.Slot aria-invalid {cell} />
				{/each}
			</InputOTP.Group>
			<InputOTP.Separator />
			<InputOTP.Group>
				{#each cells.slice(2, 4) as cell (cell)}
					<InputOTP.Slot aria-invalid {cell} />
				{/each}
			</InputOTP.Group>
			<InputOTP.Separator />
			<InputOTP.Group>
				{#each cells.slice(4, 6) as cell (cell)}
					<InputOTP.Slot aria-invalid {cell} />
				{/each}
			</InputOTP.Group>
		{/snippet}
	</InputOTP.Root>
</Story>

<!-- A common pattern for PIN codes. This uses the `pattern={REGEXP_ONLY_DIGITS}` prop. -->
<Story name="Four Digits" asChild>
	<InputOTP.Root maxlength={4} pattern={REGEXP_ONLY_DIGITS}>
		{#snippet children({ cells })}
			<InputOTP.Group>
				{#each cells as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
		{/snippet}
	</InputOTP.Root>
</Story>

<!-- Use `REGEXP_ONLY_DIGITS_AND_CHARS` to accept both letters and numbers. -->
<Story name="Alphanumeric" asChild>
	<InputOTP.Root maxlength={6} pattern={REGEXP_ONLY_DIGITS_AND_CHARS}>
		{#snippet children({ cells })}
			<InputOTP.Group>
				{#each cells.slice(0, 3) as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
			<InputOTP.Separator />
			<InputOTP.Group>
				{#each cells.slice(3, 6) as cell (cell)}
					<InputOTP.Slot {cell} />
				{/each}
			</InputOTP.Group>
		{/snippet}
	</InputOTP.Root>
</Story>

<Story name="Form" asChild>
	<Card.Root class="mx-auto max-w-md">
		<Card.Header>
			<Card.Title>Verify your login</Card.Title>
			<Card.Description>
				Enter the verification code we sent to your email address:
				<span class="font-medium">m@example.com</span>.
			</Card.Description>
		</Card.Header>
		<Card.Content>
			<Field.Field>
				<div class="flex items-center justify-between">
					<Field.Label for="otp-verification">Verification code</Field.Label>
					<Button variant="outline" size="xs">
						<RefreshCwIcon />
						Resend Code
					</Button>
				</div>
				<InputOTP.Root maxlength={6} id="otp-verification" required>
					{#snippet children({ cells })}
						<InputOTP.Group
							class="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl"
						>
							{#each cells.slice(0, 3) as cell (cell)}
								<InputOTP.Slot {cell} />
							{/each}
						</InputOTP.Group>
						<InputOTP.Separator class="mx-2" />
						<InputOTP.Group
							class="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl"
						>
							{#each cells.slice(3, 6) as cell (cell)}
								<InputOTP.Slot {cell} />
							{/each}
						</InputOTP.Group>
					{/snippet}
				</InputOTP.Root>
				<Field.Description>
					<a href="##">I no longer have access to this email address.</a>
				</Field.Description>
			</Field.Field>
		</Card.Content>
		<Card.Footer>
			<Field.Field>
				<Button type="submit" class="w-full">Verify</Button>
				<div class="text-sm text-muted-foreground">
					Having trouble signing in?
					<a href="##" class="underline underline-offset-4 transition-colors hover:text-primary">
						Contact support
					</a>
				</div>
			</Field.Field>
		</Card.Footer>
	</Card.Root>
</Story>
