import { computed, signal } from '@angular/core';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HLM_CHART_THEME, HlmChart, HlmChartImports, hlmChartTooltip } from '@spartan-ng/helm/chart';
import { moduleMetadata } from '@storybook/angular-vite';
import { ChartPoint, ChartTooltipContent, barY, colorLegend, defineChart, lineY } from '@tanstack/charts';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scalePoint } from '@tanstack/charts/scales/point';

import preview from '../../.storybook/preview';

/** Accessible charts powered by TanStack Charts. */
const meta = preview.meta({
	title: 'Components/Chart',
	component: HlmChart,
	decorators: [
		moduleMetadata({ imports: [HlmCardImports, HlmChartImports] }),
	],
});

export const Demo = meta.story({
	render: () => {
		type ChartKey = (typeof chartKeys)[number];
		type ChartDatum = (typeof chartData)[number];
		const chartData = [
			{ date: '2024-04-01', desktop: 222, mobile: 150 },
			{ date: '2024-04-02', desktop: 97, mobile: 180 },
			{ date: '2024-04-03', desktop: 167, mobile: 120 },
			{ date: '2024-04-04', desktop: 242, mobile: 260 },
			{ date: '2024-04-05', desktop: 373, mobile: 290 },
			{ date: '2024-04-06', desktop: 301, mobile: 340 },
			{ date: '2024-04-07', desktop: 245, mobile: 180 },
			{ date: '2024-04-08', desktop: 409, mobile: 320 },
			{ date: '2024-04-09', desktop: 59, mobile: 110 },
			{ date: '2024-04-10', desktop: 261, mobile: 190 },
			{ date: '2024-04-11', desktop: 327, mobile: 350 },
			{ date: '2024-04-12', desktop: 292, mobile: 210 },
			{ date: '2024-04-13', desktop: 342, mobile: 380 },
			{ date: '2024-04-14', desktop: 137, mobile: 220 },
			{ date: '2024-04-15', desktop: 120, mobile: 170 },
			{ date: '2024-04-16', desktop: 138, mobile: 190 },
			{ date: '2024-04-17', desktop: 446, mobile: 360 },
			{ date: '2024-04-18', desktop: 364, mobile: 410 },
			{ date: '2024-04-19', desktop: 243, mobile: 180 },
			{ date: '2024-04-20', desktop: 89, mobile: 150 },
			{ date: '2024-04-21', desktop: 137, mobile: 200 },
			{ date: '2024-04-22', desktop: 224, mobile: 170 },
			{ date: '2024-04-23', desktop: 138, mobile: 230 },
			{ date: '2024-04-24', desktop: 387, mobile: 290 },
			{ date: '2024-04-25', desktop: 215, mobile: 250 },
			{ date: '2024-04-26', desktop: 75, mobile: 130 },
			{ date: '2024-04-27', desktop: 383, mobile: 420 },
			{ date: '2024-04-28', desktop: 122, mobile: 180 },
			{ date: '2024-04-29', desktop: 315, mobile: 240 },
			{ date: '2024-04-30', desktop: 454, mobile: 380 },
		] as const;
		const chartConfig = {
			desktop: { label: 'Desktop', color: 'var(--chart-2)' },
			mobile: { label: 'Mobile', color: 'var(--chart-1)' },
		} as const;
		const totals = chartData.reduce(
			(total, current) => ({
				desktop: total.desktop + current.desktop,
				mobile: total.mobile + current.mobile,
			}),
			{ desktop: 0, mobile: 0 },
		);
		const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
		const longDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
		const formatDate = (value: string, formatter: Intl.DateTimeFormat) => formatter.format(new Date(`${value}T00:00:00`));
		const _activeChart = signal<ChartKey>('desktop');
		const _chartOptions = computed(() => {
			const activeChart = _activeChart();
			const activeConfig = chartConfig[activeChart];

			return {
				definition: defineChart(
					{
						marks: [
							barY(chartData, {
								id: 'daily-bars',
								x: 'date',
								y: activeChart,
								key: 'date',
								fill: activeConfig.color,
							}),
						],
						scales: {
							x: {
								scale: () => scaleBand<string>().paddingInner(0.2).paddingOuter(0.1),
								axis: {
									line: false,
									ticks: { size: 0, padding: 10, format: (value) => formatDate(value, shortDate) },
									tickLabels: { thin: { minGap: 32 } },
								},
							},
							y: { scale: scaleLinear, grid: true, axis: false },
						},
						theme: HLM_CHART_THEME,
					},
					{
						focus: 'group-x',
						tooltip: hlmChartTooltip<ChartDatum, string, number>({
							content: (points) => tooltipContent(points),
						}),
					},
				),
				ariaLabel: `${activeConfig.label} visitors by day`,
				ariaDescription: `${activeConfig.label} visitor totals for April 2024.`,
				height: 250,
			};
		});
		return {
			props: {
				_totals: totals,
				_activeChart,
				_chartOptions,
				tooltipContent(points: readonly ChartPoint<ChartDatum, string, number>[]): ChartTooltipContent {
					const point = points[0];
					return {
						title: point ? formatDate(point.xValue, longDate) : undefined,
						rows: points.map((point) => ({
							label: 'Page views',
							value: point.yValue.toLocaleString(),
							color: point.color,
						})),
					};
				},
			},
			template: `
				<div class="block w-full max-w-3xl">
					<hlm-card class="py-0 pb-4">
						<hlm-card-header class="flex flex-col items-stretch gap-0 border-b p-0! sm:flex-row">
							<div class="flex flex-1 flex-col justify-center gap-1 px-6 pt-4 pb-3 sm:py-0!">
								<h3 hlmCardTitle>Bar Chart - Interactive</h3>
								<p hlmCardDescription>Showing total visitors for the last 30 days</p>
							</div>

							<div class="flex">
								<button
									type="button"
									class="data-[active=true]:bg-muted/50 relative z-30 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
									[attr.data-active]="_activeChart() === 'desktop'"
									[attr.aria-pressed]="_activeChart() === 'desktop'"
									(click)="_activeChart.set('desktop')"
								>
									<span class="text-muted-foreground text-xs">Desktop</span>
									<span class="text-lg leading-none font-bold sm:text-3xl">{{ _totals['desktop'].toLocaleString() }}</span>
								</button>
								<button
									type="button"
									class="data-[active=true]:bg-muted/50 relative z-30 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
									[attr.data-active]="_activeChart() === 'mobile'"
									[attr.aria-pressed]="_activeChart() === 'mobile'"
									(click)="_activeChart.set('mobile')"
								>
									<span class="text-muted-foreground text-xs">Mobile</span>
									<span class="text-lg leading-none font-bold sm:text-3xl">{{ _totals['mobile'].toLocaleString() }}</span>
								</button>
							</div>
						</hlm-card-header>

						<div hlmCardContent class="px-2 sm:p-6">
							<tanstack-chart hlmChart [options]="_chartOptions()" />
						</div>
					</hlm-card>
				</div>
			`,
		};
	},
});

export const Line = meta.story({
	render: () => {
		const downloads = [
			{ month: 'Jan', downloads: 42 },
			{ month: 'Feb', downloads: 58 },
			{ month: 'Mar', downloads: 51 },
			{ month: 'Apr', downloads: 73 },
			{ month: 'May', downloads: 81 },
			{ month: 'Jun', downloads: 96 },
		];
		return {
			props: {
				_chartOptions: {
					definition: defineChart(
						{
							marks: [
								lineY(downloads, {
									x: 'month',
									y: 'downloads',
									points: true,
									stroke: 'var(--chart-2)',
									strokeWidth: 2.5,
								}),
							],
							scales: {
								x: { scale: () => scalePoint<string>().padding(0.2), axis: { label: 'Month' } },
								y: { scale: scaleLinear, nice: true, grid: true, axis: { label: 'Downloads (thousands)' } },
							},
							theme: HLM_CHART_THEME,
						},
						{ focus: 'nearest-x', tooltip: hlmChartTooltip() },
					),
					ariaLabel: 'Monthly downloads',
					ariaDescription: 'Line chart showing downloads from January through June.',
					aspectRatio: 16 / 9,
				},
			},
			template: `
				<div class="block w-full max-w-3xl">
					<tanstack-chart hlmChart [options]="_chartOptions" />
				</div>
			`,
		};
	},
});

/** TanStack's `colorLegend` uses the same resolved palette and typography as the chart. */
export const MultipleSeriesAndLegend = meta.story({
	name: 'Multiple series and legend',
	render: () => {
		const visitors = [
			{ month: 'Jan', channel: 'Desktop', visitors: 186 },
			{ month: 'Feb', channel: 'Desktop', visitors: 305 },
			{ month: 'Mar', channel: 'Desktop', visitors: 237 },
			{ month: 'Apr', channel: 'Desktop', visitors: 273 },
			{ month: 'Jan', channel: 'Mobile', visitors: 80 },
			{ month: 'Feb', channel: 'Mobile', visitors: 200 },
			{ month: 'Mar', channel: 'Mobile', visitors: 120 },
			{ month: 'Apr', channel: 'Mobile', visitors: 190 },
		];
		return {
			props: {
				_chartOptions: {
					definition: defineChart(
						{
							marks: [lineY(visitors, { x: 'month', y: 'visitors', z: 'channel', points: true, strokeWidth: 2.5 })],
							scales: {
								x: { scale: () => scalePoint<string>().padding(0.2) },
								y: { scale: scaleLinear, nice: true, grid: true, axis: { label: 'Visitors' } },
							},
							color: {
								domain: ['Desktop', 'Mobile'],
								legend: colorLegend({ label: 'Device' }),
							},
							theme: HLM_CHART_THEME,
						},
						{ focus: 'group-x', tooltip: hlmChartTooltip() },
					),
					ariaLabel: 'Visitors by device',
					ariaDescription: 'Line chart comparing desktop and mobile visitors from January through April.',
					aspectRatio: 16 / 9,
				},
			},
			template: `
				<div class="block w-full max-w-3xl">
					<tanstack-chart hlmChart [options]="_chartOptions" />
				</div>
			`,
		};
	},
});
