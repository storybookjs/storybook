<script module lang="ts">
	import { scaleUtc, scaleBand } from "d3-scale";
	import { BarChart, Highlight } from "layerchart";
	import { cubicInOut } from "svelte/easing";
	import * as Card from "$lib/components/ui/card/index.js";
	import * as Chart from "$lib/components/ui/chart/index.js";
	import TooltipDemo from "$lib/components/chart-tooltip-demo-item.svelte";
	import preview from "../../.storybook/preview";

	/** Beautiful charts. Built using LayerChart. Copy and paste into your apps. */
	const { Story } = preview.meta({
		title: "Components/Chart",
		component: Chart.Container,
	});
</script>

<script lang="ts">
	const chartData = [
		{ date: new Date("2024-04-01"), desktop: 222, mobile: 150 },
		{ date: new Date("2024-04-02"), desktop: 97, mobile: 180 },
		{ date: new Date("2024-04-03"), desktop: 167, mobile: 120 },
		{ date: new Date("2024-04-04"), desktop: 242, mobile: 260 },
		{ date: new Date("2024-04-05"), desktop: 373, mobile: 290 },
		{ date: new Date("2024-04-06"), desktop: 301, mobile: 340 },
		{ date: new Date("2024-04-07"), desktop: 245, mobile: 180 },
		{ date: new Date("2024-04-08"), desktop: 409, mobile: 320 },
		{ date: new Date("2024-04-09"), desktop: 59, mobile: 110 },
		{ date: new Date("2024-04-10"), desktop: 261, mobile: 190 },
		{ date: new Date("2024-04-11"), desktop: 327, mobile: 350 },
		{ date: new Date("2024-04-12"), desktop: 292, mobile: 210 },
		{ date: new Date("2024-04-13"), desktop: 342, mobile: 380 },
		{ date: new Date("2024-04-14"), desktop: 137, mobile: 220 },
		{ date: new Date("2024-04-15"), desktop: 120, mobile: 170 },
		{ date: new Date("2024-04-16"), desktop: 138, mobile: 190 },
		{ date: new Date("2024-04-17"), desktop: 446, mobile: 360 },
		{ date: new Date("2024-04-18"), desktop: 364, mobile: 410 },
		{ date: new Date("2024-04-19"), desktop: 243, mobile: 180 },
		{ date: new Date("2024-04-20"), desktop: 89, mobile: 150 },
		{ date: new Date("2024-04-21"), desktop: 137, mobile: 200 },
		{ date: new Date("2024-04-22"), desktop: 224, mobile: 170 },
		{ date: new Date("2024-04-23"), desktop: 138, mobile: 230 },
		{ date: new Date("2024-04-24"), desktop: 387, mobile: 290 },
		{ date: new Date("2024-04-25"), desktop: 215, mobile: 250 },
		{ date: new Date("2024-04-26"), desktop: 75, mobile: 130 },
		{ date: new Date("2024-04-27"), desktop: 383, mobile: 420 },
		{ date: new Date("2024-04-28"), desktop: 122, mobile: 180 },
		{ date: new Date("2024-04-29"), desktop: 315, mobile: 240 },
		{ date: new Date("2024-04-30"), desktop: 454, mobile: 380 },
		{ date: new Date("2024-05-01"), desktop: 165, mobile: 220 },
		{ date: new Date("2024-05-02"), desktop: 293, mobile: 310 },
		{ date: new Date("2024-05-03"), desktop: 247, mobile: 190 },
		{ date: new Date("2024-05-04"), desktop: 385, mobile: 420 },
		{ date: new Date("2024-05-05"), desktop: 481, mobile: 390 },
		{ date: new Date("2024-05-06"), desktop: 498, mobile: 520 },
		{ date: new Date("2024-05-07"), desktop: 388, mobile: 300 },
		{ date: new Date("2024-05-08"), desktop: 149, mobile: 210 },
		{ date: new Date("2024-05-09"), desktop: 227, mobile: 180 },
		{ date: new Date("2024-05-10"), desktop: 293, mobile: 330 },
		{ date: new Date("2024-05-11"), desktop: 335, mobile: 270 },
		{ date: new Date("2024-05-12"), desktop: 197, mobile: 240 },
		{ date: new Date("2024-05-13"), desktop: 197, mobile: 160 },
		{ date: new Date("2024-05-14"), desktop: 448, mobile: 490 },
		{ date: new Date("2024-05-15"), desktop: 473, mobile: 380 },
		{ date: new Date("2024-05-16"), desktop: 338, mobile: 400 },
		{ date: new Date("2024-05-17"), desktop: 499, mobile: 420 },
		{ date: new Date("2024-05-18"), desktop: 315, mobile: 350 },
		{ date: new Date("2024-05-19"), desktop: 235, mobile: 180 },
		{ date: new Date("2024-05-20"), desktop: 177, mobile: 230 },
		{ date: new Date("2024-05-21"), desktop: 82, mobile: 140 },
		{ date: new Date("2024-05-22"), desktop: 81, mobile: 120 },
		{ date: new Date("2024-05-23"), desktop: 252, mobile: 290 },
		{ date: new Date("2024-05-24"), desktop: 294, mobile: 220 },
		{ date: new Date("2024-05-25"), desktop: 201, mobile: 250 },
		{ date: new Date("2024-05-26"), desktop: 213, mobile: 170 },
		{ date: new Date("2024-05-27"), desktop: 420, mobile: 460 },
		{ date: new Date("2024-05-28"), desktop: 233, mobile: 190 },
		{ date: new Date("2024-05-29"), desktop: 78, mobile: 130 },
		{ date: new Date("2024-05-30"), desktop: 340, mobile: 280 },
		{ date: new Date("2024-05-31"), desktop: 178, mobile: 230 },
		{ date: new Date("2024-06-01"), desktop: 178, mobile: 200 },
		{ date: new Date("2024-06-02"), desktop: 470, mobile: 410 },
		{ date: new Date("2024-06-03"), desktop: 103, mobile: 160 },
		{ date: new Date("2024-06-04"), desktop: 439, mobile: 380 },
		{ date: new Date("2024-06-05"), desktop: 88, mobile: 140 },
		{ date: new Date("2024-06-06"), desktop: 294, mobile: 250 },
		{ date: new Date("2024-06-07"), desktop: 323, mobile: 370 },
		{ date: new Date("2024-06-08"), desktop: 385, mobile: 320 },
		{ date: new Date("2024-06-09"), desktop: 438, mobile: 480 },
		{ date: new Date("2024-06-10"), desktop: 155, mobile: 200 },
		{ date: new Date("2024-06-11"), desktop: 92, mobile: 150 },
		{ date: new Date("2024-06-12"), desktop: 492, mobile: 420 },
		{ date: new Date("2024-06-13"), desktop: 81, mobile: 130 },
		{ date: new Date("2024-06-14"), desktop: 426, mobile: 380 },
		{ date: new Date("2024-06-15"), desktop: 307, mobile: 350 },
		{ date: new Date("2024-06-16"), desktop: 371, mobile: 310 },
		{ date: new Date("2024-06-17"), desktop: 475, mobile: 520 },
		{ date: new Date("2024-06-18"), desktop: 107, mobile: 170 },
		{ date: new Date("2024-06-19"), desktop: 341, mobile: 290 },
		{ date: new Date("2024-06-20"), desktop: 408, mobile: 450 },
		{ date: new Date("2024-06-21"), desktop: 169, mobile: 210 },
		{ date: new Date("2024-06-22"), desktop: 317, mobile: 270 },
		{ date: new Date("2024-06-23"), desktop: 480, mobile: 530 },
		{ date: new Date("2024-06-24"), desktop: 132, mobile: 180 },
		{ date: new Date("2024-06-25"), desktop: 141, mobile: 190 },
		{ date: new Date("2024-06-26"), desktop: 434, mobile: 380 },
		{ date: new Date("2024-06-27"), desktop: 448, mobile: 490 },
		{ date: new Date("2024-06-28"), desktop: 149, mobile: 200 },
		{ date: new Date("2024-06-29"), desktop: 103, mobile: 160 },
		{ date: new Date("2024-06-30"), desktop: 446, mobile: 400 },
	];

	const chartConfig = {
		views: { label: "Page Views", color: "" },
		desktop: { label: "Desktop", color: "var(--chart-2)" },
		mobile: { label: "Mobile", color: "var(--chart-1)" },
	} satisfies Chart.ChartConfig;

	let activeChart = $state<keyof typeof chartConfig>("desktop");

	const total = $derived({
		desktop: chartData.reduce((acc, curr) => acc + curr.desktop, 0),
		mobile: chartData.reduce((acc, curr) => acc + curr.mobile, 0),
	});

	const activeSeries = $derived([
		{
			key: activeChart,
			label: chartConfig[activeChart].label,
			color: chartConfig[activeChart].color,
		},
	]);
</script>

<Story name="Demo" asChild>
	<Card.Root>
		<Card.Header class="flex flex-col items-stretch space-y-0 border-b p-0 sm:flex-row">
			<div class="flex flex-1 flex-col justify-center gap-1 px-6 py-5 sm:py-6">
				<Card.Title>Bar Chart - Interactive</Card.Title>
				<Card.Description>Showing total visitors for the last 3 months</Card.Description>
			</div>
			<div class="flex">
				<button
					data-active={activeChart === "desktop"}
					class="relative z-30 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-start even:border-s data-[active=true]:bg-muted/50 sm:border-s sm:border-t-0 sm:px-8 sm:py-6"
					onclick={() => (activeChart = "desktop")}
				>
					<span class="text-xs text-muted-foreground">
						{chartConfig.desktop.label}
					</span>
					<span class="text-lg leading-none font-bold sm:text-3xl">
						{total.desktop.toLocaleString()}
					</span>
				</button>
				<button
					data-active={activeChart === "mobile"}
					class="relative z-30 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-start even:border-s data-[active=true]:bg-muted/50 sm:border-s sm:border-t-0 sm:px-8 sm:py-6"
					onclick={() => (activeChart = "mobile")}
				>
					<span class="text-xs text-muted-foreground">
						{chartConfig.mobile.label}
					</span>
					<span class="text-lg leading-none font-bold sm:text-3xl">
						{total.mobile.toLocaleString()}
					</span>
				</button>
			</div>
		</Card.Header>
		<Card.Content class="px-2 sm:p-6">
			<Chart.Container config={chartConfig} class="aspect-auto h-[250px] w-full">
				<BarChart
					data={chartData}
					x="date"
					axis="x"
					series={activeSeries}
					props={{
						bars: {
							stroke: "none",
							rounded: "none",
							motion: { type: "tween", duration: 500, easing: cubicInOut },
						},
						highlight: { area: { fill: "none" } },
						xAxis: {
							format: (d: Date) => {
								return d.toLocaleDateString("en-US", {
									month: "short",
									day: "2-digit",
								});
							},
							ticks: (scale) => scaleUtc(scale.domain(), scale.range()).ticks(),
						},
					}}
				>
					{#snippet belowMarks()}
						<Highlight area={{ class: "fill-muted" }} />
					{/snippet}
					{#snippet tooltip()}
						<Chart.Tooltip
							nameKey="views"
							labelFormatter={(v: Date) => {
								return v.toLocaleDateString("en-US", {
									month: "short",
									day: "numeric",
									year: "numeric",
								});
							}}
						/>
					{/snippet}
				</BarChart>
			</Chart.Container>
		</Card.Content>
	</Card.Root>
</Story>

<!--
You can now build your chart using LayerChart components. We're using the `BarChart` component in this example, which is one of LayerChart's "Simplified Charts".

These components handle a lot of the common chart scaffolding for you, while allowing you to customize them to your liking.
-->
<Story name="Build your chart" asChild>
	<Chart.Container
		config={{
			desktop: {
				label: "Desktop",
				color: "#2563eb",
			},
			mobile: {
				label: "Mobile",
				color: "#60a5fa",
			},
		}}
		class="min-h-[200px] w-full"
	>
		<BarChart
			data={[
				{ month: "January", desktop: 186, mobile: 80 },
				{ month: "February", desktop: 305, mobile: 200 },
				{ month: "March", desktop: 237, mobile: 120 },
				{ month: "April", desktop: 73, mobile: 190 },
				{ month: "May", desktop: 209, mobile: 130 },
				{ month: "June", desktop: 214, mobile: 140 },
			]}
			xScale={scaleBand().padding(0.25)}
			x="month"
			axis="x"
			seriesLayout="group"
			tooltipContext={false}
			series={[
				{
					key: "desktop",
					label: "Desktop",
					color: "#2563eb",
				},
				{
					key: "mobile",
					label: "Mobile",
					color: "#60a5fa",
				},
			]}
		/>
	</Chart.Container>
</Story>

<!--
The `props` prop is how you can pass custom props to the various components that make up the chart. Here we're passing a custom formatter to the x axis.

```svelte showLineNumbers {21-25}
<Chart.Container config={chartConfig} class="min-h-[200px] w-full">
  <BarChart
    data={chartData}
    xScale={scaleBand().padding(0.25)}
    x="month"
    axis="x"
    tooltipContext={false}
    seriesLayout="group"
    series={[
      {
        key: "desktop",
        label: chartConfig.desktop.label,
        color: chartConfig.desktop.color,
      },
      {
        key: "mobile",
        label: chartConfig.mobile.label,
        color: chartConfig.mobile.color,
      },
    ]}
    props={{
      xAxis: {
        format: (d) => d.slice(0, 3),
      },
    }}
  />
</Chart.Container>
```
-->
<Story name="Add a custom formatter to the x axis" asChild>
	<Chart.Container
		config={{
			desktop: {
				label: "Desktop",
				color: "#2563eb",
			},
			mobile: {
				label: "Mobile",
				color: "#60a5fa",
			},
		}}
		class="min-h-[200px] w-full"
	>
		<BarChart
			data={[
				{ month: "January", desktop: 186, mobile: 80 },
				{ month: "February", desktop: 305, mobile: 200 },
				{ month: "March", desktop: 237, mobile: 120 },
				{ month: "April", desktop: 73, mobile: 190 },
				{ month: "May", desktop: 209, mobile: 130 },
				{ month: "June", desktop: 214, mobile: 140 },
			]}
			xScale={scaleBand().padding(0.25)}
			x="month"
			axis="x"
			tooltipContext={false}
			seriesLayout="group"
			series={[
				{
					key: "desktop",
					label: "Desktop",
					color: "#2563eb",
				},
				{
					key: "mobile",
					label: "Mobile",
					color: "#60a5fa",
				},
			]}
			props={{
				xAxis: {
					format: (d) => d.slice(0, 3),
				},
			}}
		/>
	</Chart.Container>
</Story>

<!--
We'll replace the `tooltipContext={false}` prop with the `tooltip` snippet where we'll place the `Chart.Tooltip` component.

```svelte showLineNumbers {26-28}
<Chart.Container config={chartConfig} class="min-h-[200px] w-full">
  <BarChart
    data={chartData}
    xScale={scaleBand().padding(0.25)}
    x="month"
    axis="x"
    seriesLayout="group"
    series={[
      {
        key: "desktop",
        label: chartConfig.desktop.label,
        color: chartConfig.desktop.color,
      },
      {
        key: "mobile",
        label: chartConfig.mobile.label,
        color: chartConfig.mobile.color,
      },
    ]}
    props={{
      xAxis: {
        format: (d) => d.slice(0, 3),
      },
    }}
  >
    {#snippet tooltip()}
      <Chart.Tooltip />
    {/snippet}
  </BarChart>
</Chart.Container>
```
-->
<Story name="Add the `Chart.Tooltip` component to the chart" asChild>
	<Chart.Container
		config={{
			desktop: {
				label: "Desktop",
				color: "#2563eb",
			},
			mobile: {
				label: "Mobile",
				color: "#60a5fa",
			},
		}}
		class="min-h-[200px] w-full"
	>
		<BarChart
			data={[
				{ month: "January", desktop: 186, mobile: 80 },
				{ month: "February", desktop: 305, mobile: 200 },
				{ month: "March", desktop: 237, mobile: 120 },
				{ month: "April", desktop: 73, mobile: 190 },
				{ month: "May", desktop: 209, mobile: 130 },
				{ month: "June", desktop: 214, mobile: 140 },
			]}
			xScale={scaleBand().padding(0.25)}
			x="month"
			axis="x"
			seriesLayout="group"
			series={[
				{
					key: "desktop",
					label: "Desktop",
					color: "#2563eb",
				},
				{
					key: "mobile",
					label: "Mobile",
					color: "#60a5fa",
				},
			]}
		>
			{#snippet tooltip()}
				<Chart.Tooltip />
			{/snippet}
		</BarChart>
	</Chart.Container>
</Story>

<!--
The `legend` prop is used to show a legend for the chart. We are working with LayerChart to add a payload similar to the tooltip so we can more easily create a custom legend.

```svelte showLineNumbers {8}
<Chart.Container config={chartConfig} class="min-h-[200px] w-full">
  <BarChart
    data={chartData}
    xScale={scaleBand().padding(0.25)}
    x="month"
    axis="x"
    seriesLayout="group"
    legend
    series={[
      {
        key: "desktop",
        label: chartConfig.desktop.label,
        color: chartConfig.desktop.color,
      },
      {
        key: "mobile",
        label: chartConfig.mobile.label,
        color: chartConfig.mobile.color,
      },
    ]}
    props={{
      xAxis: {
        format: (d) => d.slice(0, 3),
      },
    }}
  >
    {#snippet tooltip()}
      <Chart.Tooltip />
    {/snippet}
  </BarChart>
</Chart.Container>
```
-->
<Story name="Set the `legend` prop to `true`" asChild>
	<Chart.Container
		config={{
			desktop: {
				label: "Desktop",
				color: "#2563eb",
			},
			mobile: {
				label: "Mobile",
				color: "#60a5fa",
			},
		}}
		class="min-h-[200px] w-full"
	>
		<BarChart
			data={[
				{ month: "January", desktop: 186, mobile: 80 },
				{ month: "February", desktop: 305, mobile: 200 },
				{ month: "March", desktop: 237, mobile: 120 },
				{ month: "April", desktop: 73, mobile: 190 },
				{ month: "May", desktop: 209, mobile: 130 },
				{ month: "June", desktop: 214, mobile: 140 },
			]}
			xScale={scaleBand().padding(0.25)}
			x="month"
			axis="x"
			seriesLayout="group"
			legend
			series={[
				{
					key: "desktop",
					label: "Desktop",
					color: "#2563eb",
				},
				{
					key: "mobile",
					label: "Mobile",
					color: "#60a5fa",
				},
			]}
		>
			{#snippet tooltip()}
				<Chart.Tooltip />
			{/snippet}
		</BarChart>
	</Chart.Container>
</Story>

<!-- A chart tooltip contains a label, name, indicator and value. You can use a combination of these to customize your tooltip. -->
<Story name="Tooltip" asChild>
	<div
		class="grid aspect-video w-full max-w-md justify-center text-foreground md:grid-cols-2 [&>div]:relative [&>div]:flex [&>div]:h-[137px] [&>div]:w-[224px] [&>div]:items-center [&>div]:justify-center [&>div]:p-4"
	>
		<div>
			<div class="absolute start-[-35px] top-[45px] z-10 text-sm font-medium">Label</div>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				viewBox="0 0 193 40"
				width="50"
				height="12"
				fill="none"
				class="absolute start-[5px] top-[50px] z-10"
			>
				<g clip-path="url(#a)">
					<path
						fill="currentColor"
						d="M173.928 21.13C115.811 44.938 58.751 45.773 0 26.141c4.227-4.386 7.82-2.715 10.567-1.88 21.133 5.64 42.9 6.266 64.457 7.101 31.066 1.253 60.441-5.848 89.183-17.335 1.268-.418 2.325-1.253 4.861-2.924-14.582-2.924-29.165 2.089-41.845-3.76.212-.835.212-1.879.423-2.714 9.51-.627 19.231-1.253 28.742-2.089 9.51-.835 18.808-1.88 28.318-2.506 6.974-.418 9.933 2.924 7.397 9.19-3.17 8.145-7.608 15.664-11.623 23.391-.423.836-1.057 1.88-1.902 2.298-2.325.835-4.65 1.044-7.186 1.67-.422-2.088-1.479-4.386-1.268-6.265.423-2.506 1.902-4.595 3.804-9.19Z"
					/>
				</g>
				<defs>
					<clipPath id="a">
						<path fill="currentColor" d="M0 0h193v40H0z" />
					</clipPath>
				</defs>
			</svg>
			<TooltipDemo
				label="Page Views"
				payload={[
					{ name: "Desktop", value: 186, color: "var(--chart-1)" },
					{ name: "Mobile", value: 80, color: "var(--chart-2)" },
				]}
				class="w-[8rem]"
			/>
		</div>
		<div class="items-end">
			<div class="absolute start-[122px] top-[0px] z-10 text-sm font-medium">Name</div>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				width="35"
				height="42"
				fill="none"
				viewBox="0 0 122 148"
				class="absolute start-[85px] top-[10px] z-10 -scale-x-100"
			>
				<g clip-path="url(#ab)">
					<path
						fill="currentColor"
						d="M0 2.65c6.15-4.024 12.299-2.753 17.812-.847a115.56 115.56 0 0 1 21.84 10.59C70.4 32.727 88.849 61.744 96.483 97.54c1.908 9.108 2.544 18.639 3.817 29.017 8.481-4.871 12.934-14.402 21.416-19.909 1.061 4.236-1.06 6.989-2.756 9.319-6.998 9.531-14.207 19.062-21.63 28.382-3.604 4.448-6.36 4.871-10.177 1.059-8.058-7.837-12.935-17.368-14.42-28.382 0-.424.636-1.059 1.485-2.118 9.118 2.33 6.997 13.979 14.843 18.215 3.393-14.614.848-28.593-2.969-42.149-4.029-14.19-9.33-27.746-17.812-39.82-8.27-11.86-18.66-21.392-30.11-30.287C26.93 11.758 14.207 6.039 0 2.65Z"
					/>
				</g>
				<defs>
					<clipPath id="ab">
						<path fill="currentColor" d="M0 0h122v148H0z" />
					</clipPath>
				</defs>
			</svg>
			<TooltipDemo
				label="Browser"
				hideLabel
				payload={[
					{ name: "Chrome", value: 1286, color: "var(--chart-3)" },
					{ name: "Firefox", value: 1000, color: "var(--chart-4)" },
				]}
				indicator="dashed"
				class="w-[8rem]"
			/>
		</div>
		<div class="!hidden md:!flex">
			<TooltipDemo
				label="Page Views"
				payload={[{ name: "Desktop", value: 12486, color: "var(--chart-3)" }]}
				class="w-[9rem]"
				indicator="line"
			/>
		</div>
		<div class="!items-start !justify-start">
			<div class="absolute start-[50px] top-[60px] z-10 text-sm font-medium">Indicator</div>
			<TooltipDemo
				label="Browser"
				hideLabel
				payload={[{ name: "Chrome", value: 1286, color: "var(--chart-1)" }]}
				indicator="dot"
				class="w-[8rem]"
			/>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				width="15"
				height="34"
				fill="none"
				viewBox="0 0 75 175"
				class="absolute start-[30px] top-[38px] z-10 rotate-[-40deg]"
			>
				<g clip-path="url(#abc)">
					<path
						fill="currentColor"
						d="M20.187 175c-4.439-2.109-7.186-2.531-8.032-4.008-3.17-5.484-6.763-10.968-8.454-17.084-5.073-16.242-4.439-32.694-1.057-49.146 5.707-28.053 18.388-52.942 34.24-76.565 1.692-2.531 3.171-5.063 4.862-7.805 0-.21-.211-.632-.634-1.265-4.65 1.265-9.511 2.53-14.161 3.585-2.537.422-5.496.422-8.032-.421-1.48-.422-3.593-2.742-3.593-4.219 0-1.898 1.48-4.218 2.747-5.906 1.057-1.054 2.96-1.265 4.65-1.687C35.406 7.315 48.088 3.729 60.98.776c10.99-2.53 14.584 1.055 13.95 11.812-.634 11.18-.846 22.358-1.268 33.326-.212 3.375-.846 6.96-1.268 10.757-8.878-4.007-8.878-4.007-12.048-38.177C47.03 33.259 38.153 49.289 29.91 65.741 21.667 82.193 16.17 99.49 13.212 117.84c-2.959 18.984.634 36.912 6.975 57.161Z"
					/>
				</g>
				<defs>
					<clipPath id="abc">
						<path fill="currentColor" d="M0 0h75v175H0z" />
					</clipPath>
				</defs>
			</svg>
		</div>
	</div>
</Story>
