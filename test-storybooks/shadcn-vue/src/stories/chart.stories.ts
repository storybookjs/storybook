import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { VisAxis, VisGroupedBar, VisXYContainer } from '@unovis/vue'
import { computed, ref } from 'vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  type ChartConfig,
  ChartContainer,
  ChartCrosshair,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  componentToString,
} from '@/components/ui/chart'

/**
 * Beautiful charts. Built using Unovis. Copy and paste into your apps.
 *
 * Introducing **Charts**. A collection of chart components that you can copy and paste into your apps.
 *
 * Charts are designed to look great out of the box. They work well with the other components and are fully customizable to fit your project.
 *
 * [Browse the Charts Library](/charts).
 */
const meta = {
  title: 'Components/Chart',
  component: ChartContainer,
} satisfies Meta<typeof ChartContainer>

export default meta

type Story = StoryObj<typeof meta>

export const Demo: Story = {
  render: () => ({
    components: {
      VisAxis,
      VisGroupedBar,
      VisXYContainer,
      Card,
      CardContent,
      CardDescription,
      CardHeader,
      CardTitle,
      ChartContainer,
      ChartCrosshair,
      ChartTooltip,
    },
    setup() {
      const chartData = [
        { date: new Date('2024-04-01'), desktop: 222, mobile: 150 },
        { date: new Date('2024-04-02'), desktop: 97, mobile: 180 },
        { date: new Date('2024-04-03'), desktop: 167, mobile: 120 },
        { date: new Date('2024-04-04'), desktop: 242, mobile: 260 },
        { date: new Date('2024-04-05'), desktop: 373, mobile: 290 },
        { date: new Date('2024-04-06'), desktop: 301, mobile: 340 },
        { date: new Date('2024-04-07'), desktop: 245, mobile: 180 },
        { date: new Date('2024-04-08'), desktop: 409, mobile: 320 },
        { date: new Date('2024-04-09'), desktop: 59, mobile: 110 },
        { date: new Date('2024-04-10'), desktop: 261, mobile: 190 },
        { date: new Date('2024-04-11'), desktop: 327, mobile: 350 },
        { date: new Date('2024-04-12'), desktop: 292, mobile: 210 },
        { date: new Date('2024-04-13'), desktop: 342, mobile: 380 },
        { date: new Date('2024-04-14'), desktop: 137, mobile: 220 },
        { date: new Date('2024-04-15'), desktop: 120, mobile: 170 },
        { date: new Date('2024-04-16'), desktop: 138, mobile: 190 },
        { date: new Date('2024-04-17'), desktop: 446, mobile: 360 },
        { date: new Date('2024-04-18'), desktop: 364, mobile: 410 },
        { date: new Date('2024-04-19'), desktop: 243, mobile: 180 },
        { date: new Date('2024-04-20'), desktop: 89, mobile: 150 },
        { date: new Date('2024-04-21'), desktop: 137, mobile: 200 },
        { date: new Date('2024-04-22'), desktop: 224, mobile: 170 },
        { date: new Date('2024-04-23'), desktop: 138, mobile: 230 },
        { date: new Date('2024-04-24'), desktop: 387, mobile: 290 },
        { date: new Date('2024-04-25'), desktop: 215, mobile: 250 },
        { date: new Date('2024-04-26'), desktop: 75, mobile: 130 },
        { date: new Date('2024-04-27'), desktop: 383, mobile: 420 },
        { date: new Date('2024-04-28'), desktop: 122, mobile: 180 },
        { date: new Date('2024-04-29'), desktop: 315, mobile: 240 },
        { date: new Date('2024-04-30'), desktop: 454, mobile: 380 },
        { date: new Date('2024-05-01'), desktop: 165, mobile: 220 },
        { date: new Date('2024-05-02'), desktop: 293, mobile: 310 },
        { date: new Date('2024-05-03'), desktop: 247, mobile: 190 },
        { date: new Date('2024-05-04'), desktop: 385, mobile: 420 },
        { date: new Date('2024-05-05'), desktop: 481, mobile: 390 },
        { date: new Date('2024-05-06'), desktop: 498, mobile: 520 },
        { date: new Date('2024-05-07'), desktop: 388, mobile: 300 },
        { date: new Date('2024-05-08'), desktop: 149, mobile: 210 },
        { date: new Date('2024-05-09'), desktop: 227, mobile: 180 },
        { date: new Date('2024-05-10'), desktop: 293, mobile: 330 },
        { date: new Date('2024-05-11'), desktop: 335, mobile: 270 },
        { date: new Date('2024-05-12'), desktop: 197, mobile: 240 },
        { date: new Date('2024-05-13'), desktop: 197, mobile: 160 },
        { date: new Date('2024-05-14'), desktop: 448, mobile: 490 },
        { date: new Date('2024-05-15'), desktop: 473, mobile: 380 },
        { date: new Date('2024-05-16'), desktop: 338, mobile: 400 },
        { date: new Date('2024-05-17'), desktop: 499, mobile: 420 },
        { date: new Date('2024-05-18'), desktop: 315, mobile: 350 },
        { date: new Date('2024-05-19'), desktop: 235, mobile: 180 },
        { date: new Date('2024-05-20'), desktop: 177, mobile: 230 },
        { date: new Date('2024-05-21'), desktop: 82, mobile: 140 },
        { date: new Date('2024-05-22'), desktop: 81, mobile: 120 },
        { date: new Date('2024-05-23'), desktop: 252, mobile: 290 },
        { date: new Date('2024-05-24'), desktop: 294, mobile: 220 },
        { date: new Date('2024-05-25'), desktop: 201, mobile: 250 },
        { date: new Date('2024-05-26'), desktop: 213, mobile: 170 },
        { date: new Date('2024-05-27'), desktop: 420, mobile: 460 },
        { date: new Date('2024-05-28'), desktop: 233, mobile: 190 },
        { date: new Date('2024-05-29'), desktop: 78, mobile: 130 },
        { date: new Date('2024-05-30'), desktop: 340, mobile: 280 },
        { date: new Date('2024-05-31'), desktop: 178, mobile: 230 },
        { date: new Date('2024-06-01'), desktop: 178, mobile: 200 },
        { date: new Date('2024-06-02'), desktop: 470, mobile: 410 },
        { date: new Date('2024-06-03'), desktop: 103, mobile: 160 },
        { date: new Date('2024-06-04'), desktop: 439, mobile: 380 },
        { date: new Date('2024-06-05'), desktop: 88, mobile: 140 },
        { date: new Date('2024-06-06'), desktop: 294, mobile: 250 },
        { date: new Date('2024-06-07'), desktop: 323, mobile: 370 },
        { date: new Date('2024-06-08'), desktop: 385, mobile: 320 },
        { date: new Date('2024-06-09'), desktop: 438, mobile: 480 },
        { date: new Date('2024-06-10'), desktop: 155, mobile: 200 },
        { date: new Date('2024-06-11'), desktop: 92, mobile: 150 },
        { date: new Date('2024-06-12'), desktop: 492, mobile: 420 },
        { date: new Date('2024-06-13'), desktop: 81, mobile: 130 },
        { date: new Date('2024-06-14'), desktop: 426, mobile: 380 },
        { date: new Date('2024-06-15'), desktop: 307, mobile: 350 },
        { date: new Date('2024-06-16'), desktop: 371, mobile: 310 },
        { date: new Date('2024-06-17'), desktop: 475, mobile: 520 },
        { date: new Date('2024-06-18'), desktop: 107, mobile: 170 },
        { date: new Date('2024-06-19'), desktop: 341, mobile: 290 },
        { date: new Date('2024-06-20'), desktop: 408, mobile: 450 },
        { date: new Date('2024-06-21'), desktop: 169, mobile: 210 },
        { date: new Date('2024-06-22'), desktop: 317, mobile: 270 },
        { date: new Date('2024-06-23'), desktop: 480, mobile: 530 },
        { date: new Date('2024-06-24'), desktop: 132, mobile: 180 },
        { date: new Date('2024-06-25'), desktop: 141, mobile: 190 },
        { date: new Date('2024-06-26'), desktop: 434, mobile: 380 },
        { date: new Date('2024-06-27'), desktop: 448, mobile: 490 },
        { date: new Date('2024-06-28'), desktop: 149, mobile: 200 },
        { date: new Date('2024-06-29'), desktop: 103, mobile: 160 },
        { date: new Date('2024-06-30'), desktop: 446, mobile: 400 },
      ]

      const chartConfig = {
        views: {
          label: 'Page Views',
          color: undefined,
        },
        desktop: {
          label: 'Desktop',
          color: 'var(--chart-2)',
        },
        mobile: {
          label: 'Mobile',
          color: 'var(--chart-1)',
        },
      } satisfies ChartConfig

      const activeChart = ref('desktop')
      const total = computed(() => ({
        desktop: chartData.reduce((acc, curr) => acc + curr.desktop, 0),
        mobile: chartData.reduce((acc, curr) => acc + curr.mobile, 0),
      }))

      return { chartData, chartConfig, activeChart, total, ChartTooltipContent, componentToString }
    },
    template: `
      <Card class="py-4 sm:py-0">
        <CardHeader class="flex flex-col items-stretch border-b !p-0 sm:flex-row">
          <div class="flex flex-1 flex-col justify-center gap-1 px-6 py-5 sm:py-6">
            <CardTitle>Bar Chart - Interactive</CardTitle>
            <CardDescription>
              Showing total visitors for the last 3 months
            </CardDescription>
          </div>
          <div class="flex">
            <button
              :data-active="activeChart === 'desktop'"
              class="data-[active=true]:bg-muted/50 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
              @click="activeChart = 'desktop'"
            >
              <span class="text-muted-foreground text-xs">
                Desktop
              </span>
              <span class="text-lg leading-none font-bold sm:text-3xl">
                {{ total['desktop'].toLocaleString() }}
              </span>
            </button>
            <button
              :data-active="activeChart === 'mobile'"
              class="data-[active=true]:bg-muted/50 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
              @click="activeChart = 'mobile'"
            >
              <span class="text-muted-foreground text-xs">
                Mobile
              </span>
              <span class="text-lg leading-none font-bold sm:text-3xl">
                {{ total['mobile'].toLocaleString() }}
              </span>
            </button>
          </div>
        </CardHeader>
        <CardContent class="px-2 sm:p-6">
          <ChartContainer :config="chartConfig" class="aspect-auto h-[250px] w-full" cursor>
            <VisXYContainer
              :data="chartData"
              :margin="{ left: -24 }"
              :y-domain="[0, undefined]"
            >
              <VisGroupedBar
                :x="(d) => d.date"
                :y="(d) => d[activeChart]"
                :color="chartConfig[activeChart].color"
                :bar-padding="0.1"
                :rounded-corners="false"
              />
              <VisAxis
                type="x"
                :x="(d) => d.date"
                :tick-line="false"
                :domain-line="false"
                :grid-line="false"
                :tick-format="(d) => {
                  const date = new Date(d)
                  return date.toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })
                }"
              />
              <VisAxis
                type="y"
                :num-ticks="3"
                :tick-line="false"
                :domain-line="false"
              />
              <ChartTooltip />
              <ChartCrosshair
                :template="componentToString(chartConfig, ChartTooltipContent, {
                  labelFormatter(d) {
                    return new Date(d).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  },
                })"
                color="#0000"
              />
            </VisXYContainer>
          </ChartContainer>
        </CardContent>
      </Card>`,
  }),
}

/**
 * Let's build your first chart. We'll build a bar chart, add a grid, axis, tooltip and legend.
 *
 *   Start by defining your data
 *
 *   The following data represents the number of desktop and mobile users for each month.
 *
 *   ```ts showLineNumbers
 *   const chartData = [
 *     { month: 'January', desktop: 186, mobile: 80 },
 *     { month: 'February', desktop: 305, mobile: 200 },
 *     { month: 'March', desktop: 237, mobile: 120 },
 *     { month: 'April', desktop: 73, mobile: 190 },
 *     { month: 'May', desktop: 209, mobile: 130 },
 *     { month: 'June', desktop: 214, mobile: 140 },
 *   ]
 *   ```
 *
 *   Define your chart config
 *
 *   The chart config holds configuration for the chart. This is where you place human-readable strings, such as labels, icons and color tokens for theming.
 *
 *   ```ts showLineNumbers
 *   import type { ChartConfig } from '@/components/ui/chart'
 *
 *   const chartConfig = {
 *     desktop: {
 *       label: 'Desktop',
 *       color: 'var(--chart-1)',
 *     },
 *     mobile: {
 *       label: 'Mobile',
 *       color: 'var(--chart-2)',
 *     },
 *   } satisfies ChartConfig
 *   ```
 *
 *   Build your chart
 *
 *   You can now build your chart using Unovis components.
 */
export const YourFirstChart: Story = {
  render: () => ({
    components: { VisGroupedBar, VisXYContainer, ChartContainer },
    setup() {
      const chartData = [
        { date: new Date('2024-01-01'), desktop: 186, mobile: 80 },
        { date: new Date('2024-02-01'), desktop: 305, mobile: 200 },
        { date: new Date('2024-03-01'), desktop: 237, mobile: 120 },
        { date: new Date('2024-04-01'), desktop: 73, mobile: 190 },
        { date: new Date('2024-05-01'), desktop: 209, mobile: 130 },
        { date: new Date('2024-06-01'), desktop: 214, mobile: 140 },
      ]

      const chartConfig = {
        desktop: {
          label: 'Desktop',
          color: '#2563eb',
        },
        mobile: {
          label: 'Mobile',
          color: '#60a5fa',
        },
      } satisfies ChartConfig

      return { chartData, chartConfig }
    },
    template: `
      <ChartContainer :config="chartConfig" class="min-h-[200px] w-full">
        <VisXYContainer :data="chartData">
          <VisGroupedBar
            :x="(d) => d.date"
            :y="[(d) => d.desktop, (d) => d.mobile]"
            :color="['#2563eb', '#60a5fa']"
            :rounded-corners="4"
            bar-padding="0.1"
            group-padding="0"
          />
        </VisXYContainer>
      </ChartContainer>`,
  }),
}

/**
 * To add axes to the chart, we use the `VisAxis` component.
 *
 *   Import the `VisAxis` component
 *
 *   ```vue showLineNumbers
 *   import { VisAxis, VisGroupedBar, VisXYContainer } from '@unovis/vue'
 *   ```
 *
 *   Add the `VisAxis` components to your chart
 *
 *   ```vue showLineNumbers
 *   <template>
 *     <VisAxis
 *       type="x"
 *       :x="(d: Data) => d.date"
 *       :tick-line="false"
 *       :domain-line="false"
 *       :grid-line="false"
 *       :tick-format="(d: number) => {
 *         const date = new Date(d)
 *         return date.toLocaleDateString('en-US', {
 *           month: 'short',
 *         })
 *       }"
 *       :tick-values="chartData.map(d => d.date)"
 *     />
 *     <VisAxis
 *       type="y"
 *       :tick-format="(d: number) => ''"
 *       :tick-line="false"
 *       :domain-line="false"
 *       :grid-line="true"
 *     />
 *   </template>
 *   ```
 */
export const AddAnAxis: Story = {
  name: 'Add an Axis',
  render: () => ({
    components: { VisAxis, VisGroupedBar, VisXYContainer, ChartContainer },
    setup() {
      const chartData = [
        { date: new Date('2024-01-01'), desktop: 186, mobile: 80 },
        { date: new Date('2024-02-01'), desktop: 305, mobile: 200 },
        { date: new Date('2024-03-01'), desktop: 237, mobile: 120 },
        { date: new Date('2024-04-01'), desktop: 73, mobile: 190 },
        { date: new Date('2024-05-01'), desktop: 209, mobile: 130 },
        { date: new Date('2024-06-01'), desktop: 214, mobile: 140 },
      ]

      const chartConfig = {
        desktop: {
          label: 'Desktop',
          color: '#2563eb',
        },
        mobile: {
          label: 'Mobile',
          color: '#60a5fa',
        },
      } satisfies ChartConfig

      return { chartData, chartConfig }
    },
    template: `
      <ChartContainer :config="chartConfig" class="min-h-[200px] w-full">
        <VisXYContainer :data="chartData">
          <VisGroupedBar
            :x="(d) => d.date"
            :y="[(d) => d.desktop, (d) => d.mobile]"
            :color="['#2563eb', '#60a5fa']"
            :rounded-corners="4"
            bar-padding="0.1"
            group-padding="0"
          />
          <VisAxis
            type="x"
            :x="(d) => d.date"
            :tick-line="false"
            :domain-line="false"
            :grid-line="false"
            :tick-format="(d) => {
              const date = new Date(d)
              return date.toLocaleDateString('en-US', {
                month: 'short',
              })
            }"
            :tick-values="chartData.map(d => d.date)"
          />
          <VisAxis
            type="y"
            :tick-format="(d) => ''"
            :tick-line="false"
            :domain-line="false"
            :grid-line="true"
          />
        </VisXYContainer>
      </ChartContainer>`,
  }),
}

/**
 * To add a tooltip, we'll use the custom `ChartTooltip` and `ChartTooltipContent` components from `chart`.
 *
 *   Import the `ChartTooltip` and `ChartTooltipContent` components
 *
 *   ```ts
 *   import { ChartTooltip, ChartTooltipContent, componentToString } from '@/components/ui/chart'
 *   ```
 *
 *   Add the components to your chart
 *
 *   ```vue showLineNumbers
 *   <ChartTooltip />
 *
 *   <ChartCrosshair :template="componentToString(chartConfig, ChartTooltipContent)" />
 *   ```
 *
 *   Hover to see the tooltips. Easy, right? Two components, and we've got a beautiful tooltip.
 */
export const AddTooltip: Story = {
  render: () => ({
    components: {
      VisAxis,
      VisGroupedBar,
      VisXYContainer,
      ChartContainer,
      ChartCrosshair,
      ChartTooltip,
    },
    setup() {
      const chartData = [
        { date: new Date('2024-01-01'), desktop: 186, mobile: 80 },
        { date: new Date('2024-02-01'), desktop: 305, mobile: 200 },
        { date: new Date('2024-03-01'), desktop: 237, mobile: 120 },
        { date: new Date('2024-04-01'), desktop: 73, mobile: 190 },
        { date: new Date('2024-05-01'), desktop: 209, mobile: 130 },
        { date: new Date('2024-06-01'), desktop: 214, mobile: 140 },
      ]

      const chartConfig = {
        desktop: {
          label: 'Desktop',
          color: '#2563eb',
        },
        mobile: {
          label: 'Mobile',
          color: '#60a5fa',
        },
      } satisfies ChartConfig

      return { chartData, chartConfig, ChartTooltipContent, componentToString }
    },
    template: `
      <ChartContainer :config="chartConfig" class="min-h-[200px] w-full">
        <VisXYContainer :data="chartData">
          <VisGroupedBar
            :x="(d) => d.date"
            :y="[(d) => d.desktop, (d) => d.mobile]"
            :color="['#2563eb', '#60a5fa']"
            :rounded-corners="4"
            bar-padding="0.1"
            group-padding="0"
          />
          <VisAxis
            type="x"
            :x="(d) => d.date"
            :tick-line="false"
            :domain-line="false"
            :grid-line="false"
            :tick-format="(d) => {
              const date = new Date(d)
              return date.toLocaleDateString('en-US', {
                month: 'short',
              })
            }"
            :tick-values="chartData.map(d => d.date)"
          />
          <VisAxis
            type="y"
            :tick-format="(d) => ''"
            :tick-line="false"
            :domain-line="false"
            :grid-line="true"
          />
          <ChartTooltip />
          <ChartCrosshair
            :template="componentToString(chartConfig, ChartTooltipContent, {
              labelFormatter(d) {
                return new Date(d).toLocaleDateString('en-US', {
                  month: 'long',
                })
              },
            })"
            :color="['#2563eb', '#60a5fa']"
          />
        </VisXYContainer>
      </ChartContainer>`,
  }),
}

/**
 * We'll do the same for the legend. We'll use the `ChartLegend` and `ChartLegendContent` components from `chart`.
 *
 *   Import the `ChartLegendContent` components.
 *
 *   ```ts
 *   import { ChartLegendContent } from '@/components/ui/chart'
 *   ```
 *
 *   Add the components to your chart.
 *
 *   ```vue showLineNumbers {4}
 *   <template>
 *     <ChartContainer :config="chartConfig" class="min-h-[200px] w-full">
 *       <VisXYContainer :data="chartData" />
 *       <ChartLegendContent />
 *     </ChartContainer>
 *   </template>
 *   ```
 *
 * Done. You've built your first chart! What's next?
 *
 * - [Themes and Colors](/docs/components/chart#theming)
 * - [Tooltip](/docs/components/chart#tooltip)
 * - [Legend](/docs/components/chart#legend)
 */
export const AddLegend: Story = {
  render: () => ({
    components: {
      VisAxis,
      VisGroupedBar,
      VisXYContainer,
      ChartContainer,
      ChartCrosshair,
      ChartLegendContent,
      ChartTooltip,
    },
    setup() {
      const chartData = [
        { date: new Date('2024-01-01'), desktop: 186, mobile: 80 },
        { date: new Date('2024-02-01'), desktop: 305, mobile: 200 },
        { date: new Date('2024-03-01'), desktop: 237, mobile: 120 },
        { date: new Date('2024-04-01'), desktop: 73, mobile: 190 },
        { date: new Date('2024-05-01'), desktop: 209, mobile: 130 },
        { date: new Date('2024-06-01'), desktop: 214, mobile: 140 },
      ]

      const chartConfig = {
        desktop: {
          label: 'Desktop',
          color: '#2563eb',
        },
        mobile: {
          label: 'Mobile',
          color: '#60a5fa',
        },
      } satisfies ChartConfig

      return { chartData, chartConfig, ChartTooltipContent, componentToString }
    },
    template: `
      <ChartContainer :config="chartConfig" class="min-h-[200px] w-full">
        <VisXYContainer :data="chartData">
          <VisGroupedBar
            :x="(d) => d.date"
            :y="[(d) => d.desktop, (d) => d.mobile]"
            :color="['#2563eb', '#60a5fa']"
            :rounded-corners="4"
            bar-padding="0.1"
            group-padding="0"
          />
          <VisAxis
            type="x"
            :x="(d) => d.date"
            :tick-line="false"
            :domain-line="false"
            :grid-line="false"
            :tick-format="(d) => {
              const date = new Date(d)
              return date.toLocaleDateString('en-US', {
                month: 'short',
              })
            }"
            :tick-values="chartData.map(d => d.date)"
          />
          <VisAxis
            type="y"
            :tick-format="(d) => ''"
            :tick-line="false"
            :domain-line="false"
            :grid-line="true"
          />
          <ChartTooltip />
          <ChartCrosshair
            :template="componentToString(chartConfig, ChartTooltipContent, {
              labelFormatter(d) {
                return new Date(d).toLocaleDateString('en-US', {
                  month: 'long',
                })
              },
            })"
            :color="['#2563eb', '#60a5fa']"
          />
        </VisXYContainer>

        <ChartLegendContent />
      </ChartContainer>`,
  }),
}
