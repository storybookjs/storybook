<script module lang="ts">
	import { toast } from "svelte-sonner";
	import { Button } from "$lib/components/ui/button/index.js";
	import preview from "../../.storybook/preview";

	/** An opinionated toast component for Svelte. */
	const { Story } = preview.meta({
		title: "Components/Sonner",
	});
</script>

<Story name="Demo" asChild>
	<Button
		variant="outline"
		onclick={() =>
			toast("Event has been created", {
				description: "Sunday, December 03, 2023 at 9:00 AM",
				action: {
					label: "Undo",
					onClick: () => console.info("Undo"),
				},
			})}
	>
		Show Toast
	</Button>
</Story>

<Story name="Types" asChild>
	<div class="flex flex-wrap gap-2">
		<Button variant="outline" onclick={() => toast("Event has been created")}>Default</Button>
		<Button variant="outline" onclick={() => toast.success("Event has been created")}>Success</Button>
		<Button
			variant="outline"
			onclick={() => toast.info("Be at the area 10 minutes before the event time")}
		>
			Info
		</Button>
		<Button
			variant="outline"
			onclick={() => toast.warning("Event start time cannot be earlier than 8am")}
		>
			Warning
		</Button>
		<Button variant="outline" onclick={() => toast.error("Event has not been created")}>Error</Button>
		<Button
			variant="outline"
			onclick={() => {
				toast.promise<{ name: string }>(
					() => new Promise((resolve) => setTimeout(() => resolve({ name: "Event" }), 2000)),
					{
						loading: "Loading...",
						success: (data) => `${data.name} has been created`,
						error: "Error",
					}
				);
			}}
		>
			Promise
		</Button>
	</div>
</Story>

<Story name="Description" asChild>
	<Button
		onclick={() =>
			toast("Event has been created", {
				description: "Monday, January 3rd at 6:00pm",
			})}
		variant="outline"
		class="w-fit"
	>
		Show Toast
	</Button>
</Story>

<!-- Use the `position` prop to change the position of the toast. -->
<Story name="Position" asChild>
	<div class="flex flex-wrap justify-center gap-2">
		<Button
			variant="outline"
			onclick={() => toast("Event has been created", { position: "top-left" })}
		>
			Top Left
		</Button>
		<Button
			variant="outline"
			onclick={() => toast("Event has been created", { position: "top-center" })}
		>
			Top Center
		</Button>
		<Button
			variant="outline"
			onclick={() => toast("Event has been created", { position: "top-right" })}
		>
			Top Right
		</Button>
		<Button
			variant="outline"
			onclick={() => toast("Event has been created", { position: "bottom-left" })}
		>
			Bottom Left
		</Button>
		<Button
			variant="outline"
			onclick={() => toast("Event has been created", { position: "bottom-center" })}
		>
			Bottom Center
		</Button>
		<Button
			variant="outline"
			onclick={() => toast("Event has been created", { position: "bottom-right" })}
		>
			Bottom Right
		</Button>
	</div>
</Story>
