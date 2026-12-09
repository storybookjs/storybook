<script module lang="ts">
	import * as Resizable from "$lib/components/ui/resizable/index.js";
	import preview from "../../.storybook/preview";

	/** Accessible resizable panel groups and layouts with keyboard support. */
	const { Story } = preview.meta({
		title: "Components/Resizable",
		component: Resizable.PaneGroup,
	});
</script>

<Story name="Demo" asChild>
	<Resizable.PaneGroup direction="horizontal" class="max-w-sm rounded-lg border">
		<Resizable.Pane defaultSize={50}>
			<div class="flex h-[200px] items-center justify-center p-6">
				<span class="font-semibold">One</span>
			</div>
		</Resizable.Pane>
		<Resizable.Handle withHandle />
		<Resizable.Pane defaultSize={50}>
			<Resizable.PaneGroup direction="vertical">
				<Resizable.Pane defaultSize={25}>
					<div class="flex h-full items-center justify-center p-6">
						<span class="font-semibold">Two</span>
					</div>
				</Resizable.Pane>
				<Resizable.Handle withHandle />
				<Resizable.Pane defaultSize={75}>
					<div class="flex h-full items-center justify-center p-6">
						<span class="font-semibold">Three</span>
					</div>
				</Resizable.Pane>
			</Resizable.PaneGroup>
		</Resizable.Pane>
	</Resizable.PaneGroup>
</Story>

<!-- Use `direction="vertical"` for vertical resizing. -->
<Story name="Vertical" asChild>
	<Resizable.PaneGroup direction="vertical" class="min-h-[200px] max-w-sm rounded-lg border">
		<Resizable.Pane defaultSize={25}>
			<div class="flex h-full items-center justify-center p-6">
				<span class="font-semibold">Header</span>
			</div>
		</Resizable.Pane>
		<Resizable.Handle />
		<Resizable.Pane defaultSize={75}>
			<div class="flex h-full items-center justify-center p-6">
				<span class="font-semibold">Content</span>
			</div>
		</Resizable.Pane>
	</Resizable.PaneGroup>
</Story>

<!-- Use the `withHandle` prop on `Resizable.Handle` to show a visible handle. -->
<Story name="Handle" asChild>
	<Resizable.PaneGroup direction="horizontal" class="min-h-[200px] max-w-sm rounded-lg border">
		<Resizable.Pane defaultSize={25}>
			<div class="flex h-full items-center justify-center p-6">
				<span class="font-semibold">Sidebar</span>
			</div>
		</Resizable.Pane>
		<Resizable.Handle withHandle />
		<Resizable.Pane defaultSize={75}>
			<div class="flex h-full items-center justify-center p-6">
				<span class="font-semibold">Content</span>
			</div>
		</Resizable.Pane>
	</Resizable.PaneGroup>
</Story>
