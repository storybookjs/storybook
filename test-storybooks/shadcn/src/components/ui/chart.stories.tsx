import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import * as React from "react"
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"

import preview from "#.storybook/preview"

/**
 * Beautiful charts. Built using Recharts. Copy and paste into your apps.
 *
 * **Updated:** The `chart` component now uses Recharts v3. If you're upgrading existing chart code, see [Updating to Recharts v3](#updating-to-recharts-v3).
 *
 * Introducing **Charts**. A collection of chart components that you can copy and paste into your apps.
 *
 * Charts are designed to look great out of the box. They work well with the other components and are fully customizable to fit your project.
 *
 * [Browse the Charts Library](/charts).
 */
const meta = preview.meta({
  title: "Components/Chart",
  component: ChartContainer,
})

export const Demo = meta.story(() => {
  const [activeChart, setActiveChart] = React.useState<"desktop" | "mobile">(
    "desktop"
  )

  return (
    <Card className="w-full py-0 pb-4">
      <CardHeader className="flex flex-col items-stretch border-b p-0! sm:flex-row">
        <div className="flex flex-1 flex-col justify-center gap-1 px-6 pt-4 pb-3 sm:py-0!">
          <CardTitle>Bar Chart - Interactive</CardTitle>
          <CardDescription>
            Showing total visitors for the last 3 months
          </CardDescription>
        </div>
        <div className="flex">
          <button
            data-active={activeChart === "desktop"}
            className="relative z-30 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
            onClick={() => setActiveChart("desktop")}
          >
            <span className="text-xs text-muted-foreground">Desktop</span>
            <span className="text-lg leading-none font-bold sm:text-3xl">
              7,324
            </span>
          </button>
          <button
            data-active={activeChart === "mobile"}
            className="relative z-30 flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
            onClick={() => setActiveChart("mobile")}
          >
            <span className="text-xs text-muted-foreground">Mobile</span>
            <span className="text-lg leading-none font-bold sm:text-3xl">
              7,250
            </span>
          </button>
        </div>
      </CardHeader>
      <CardContent className="px-2 sm:p-6">
        <ChartContainer
          config={{
            views: {
              label: "Page Views",
            },
            desktop: {
              label: "Desktop",
              color: "var(--chart-2)",
            },
            mobile: {
              label: "Mobile",
              color: "var(--chart-1)",
            },
          }}
          className="aspect-auto h-[250px] w-full"
        >
          <BarChart
            accessibilityLayer
            data={[
              { date: "2024-04-01", desktop: 222, mobile: 150 },
              { date: "2024-04-02", desktop: 97, mobile: 180 },
              { date: "2024-04-03", desktop: 167, mobile: 120 },
              { date: "2024-04-04", desktop: 242, mobile: 260 },
              { date: "2024-04-05", desktop: 373, mobile: 290 },
              { date: "2024-04-06", desktop: 301, mobile: 340 },
              { date: "2024-04-07", desktop: 245, mobile: 180 },
              { date: "2024-04-08", desktop: 409, mobile: 320 },
              { date: "2024-04-09", desktop: 59, mobile: 110 },
              { date: "2024-04-10", desktop: 261, mobile: 190 },
              { date: "2024-04-11", desktop: 327, mobile: 350 },
              { date: "2024-04-12", desktop: 292, mobile: 210 },
              { date: "2024-04-13", desktop: 342, mobile: 380 },
              { date: "2024-04-14", desktop: 137, mobile: 220 },
              { date: "2024-04-15", desktop: 120, mobile: 170 },
              { date: "2024-04-16", desktop: 138, mobile: 190 },
              { date: "2024-04-17", desktop: 446, mobile: 360 },
              { date: "2024-04-18", desktop: 364, mobile: 410 },
              { date: "2024-04-19", desktop: 243, mobile: 180 },
              { date: "2024-04-20", desktop: 89, mobile: 150 },
              { date: "2024-04-21", desktop: 137, mobile: 200 },
              { date: "2024-04-22", desktop: 224, mobile: 170 },
              { date: "2024-04-23", desktop: 138, mobile: 230 },
              { date: "2024-04-24", desktop: 387, mobile: 290 },
              { date: "2024-04-25", desktop: 215, mobile: 250 },
              { date: "2024-04-26", desktop: 75, mobile: 130 },
              { date: "2024-04-27", desktop: 383, mobile: 420 },
              { date: "2024-04-28", desktop: 122, mobile: 180 },
              { date: "2024-04-29", desktop: 315, mobile: 240 },
              { date: "2024-04-30", desktop: 454, mobile: 380 },
            ]}
            margin={{
              left: 12,
              right: 12,
            }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tickFormatter={(value) => {
                const date = new Date(value)
                return date.toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                })
              }}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  className="w-[150px]"
                  nameKey="views"
                  labelFormatter={(value) => {
                    return new Date(value).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  }}
                />
              }
            />
            <Bar dataKey={activeChart} fill={`var(--color-${activeChart})`} />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
})

/**
 * Let's build your first chart. We'll build a bar chart, add a grid, axis, tooltip and legend.
 *
 * Start by defining your data
 *
 * The following data represents the number of desktop and mobile users for each month.
 *
 * **Note:** Your data can be in any shape. You are not limited to the shape of the data below. Use the `dataKey` prop to map your data to the chart.
 *
 * ```tsx title="components/example-chart.tsx" showLineNumbers
 * const chartData = [
 *   { month: "January", desktop: 186, mobile: 80 },
 *   { month: "February", desktop: 305, mobile: 200 },
 *   { month: "March", desktop: 237, mobile: 120 },
 *   { month: "April", desktop: 73, mobile: 190 },
 *   { month: "May", desktop: 209, mobile: 130 },
 *   { month: "June", desktop: 214, mobile: 140 },
 * ]
 * ```
 *
 * Define your chart config
 *
 * The chart config holds configuration for the chart. This is where you place human-readable strings, such as labels, icons and color tokens for theming.
 *
 * ```tsx title="components/example-chart.tsx" showLineNumbers
 * import { type ChartConfig } from "@/components/ui/chart"
 *
 * const chartConfig = {
 *   desktop: {
 *     label: "Desktop",
 *     color: "#2563eb",
 *   },
 *   mobile: {
 *     label: "Mobile",
 *     color: "#60a5fa",
 *   },
 * } satisfies ChartConfig
 * ```
 *
 * Build your chart
 *
 * You can now build your chart using Recharts components.
 *
 * **Important:** Remember to set a `min-h-[VALUE]` on the `ChartContainer` component. This is required for the chart to be responsive.
 */
export const Example = meta.story(() => (
  <ChartContainer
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
    className="min-h-[200px] w-full"
  >
    <BarChart
      accessibilityLayer
      data={[
        { month: "January", desktop: 186, mobile: 80 },
        { month: "February", desktop: 305, mobile: 200 },
        { month: "March", desktop: 237, mobile: 120 },
        { month: "April", desktop: 73, mobile: 190 },
        { month: "May", desktop: 209, mobile: 130 },
        { month: "June", desktop: 214, mobile: 140 },
      ]}
    >
      <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
      <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
    </BarChart>
  </ChartContainer>
))

/**
 * Let's add a grid to the chart.
 *
 * Import the `CartesianGrid` component.
 *
 * ```tsx /CartesianGrid/
 * import { Bar, BarChart, CartesianGrid } from "recharts"
 * ```
 *
 * Add the `CartesianGrid` component to your chart.
 *
 * ```tsx showLineNumbers {3}
 * <ChartContainer config={chartConfig} className="min-h-[200px] w-full">
 *   <BarChart accessibilityLayer data={chartData}>
 *     <CartesianGrid vertical={false} />
 *     <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
 *     <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
 *   </BarChart>
 * </ChartContainer>
 * ```
 */
export const ExampleGrid = meta.story(() => (
  <ChartContainer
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
    className="min-h-[200px] w-full"
  >
    <BarChart
      accessibilityLayer
      data={[
        { month: "January", desktop: 186, mobile: 80 },
        { month: "February", desktop: 305, mobile: 200 },
        { month: "March", desktop: 237, mobile: 120 },
        { month: "April", desktop: 73, mobile: 190 },
        { month: "May", desktop: 209, mobile: 130 },
        { month: "June", desktop: 214, mobile: 140 },
      ]}
    >
      <CartesianGrid vertical={false} />
      <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
      <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
    </BarChart>
  </ChartContainer>
))

/**
 * To add an x-axis to the chart, we'll use the `XAxis` component.
 *
 * Import the `XAxis` component.
 *
 * ```tsx /XAxis/
 * import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"
 * ```
 *
 * Add the `XAxis` component to your chart.
 *
 * ```tsx showLineNumbers {4-10}
 * <ChartContainer config={chartConfig} className="h-[200px] w-full">
 *   <BarChart accessibilityLayer data={chartData}>
 *     <CartesianGrid vertical={false} />
 *     <XAxis
 *       dataKey="month"
 *       tickLine={false}
 *       tickMargin={10}
 *       axisLine={false}
 *       tickFormatter={(value) => value.slice(0, 3)}
 *     />
 *     <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
 *     <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
 *   </BarChart>
 * </ChartContainer>
 * ```
 */
export const ExampleAxis = meta.story(() => (
  <ChartContainer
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
    className="min-h-[200px] w-full"
  >
    <BarChart
      accessibilityLayer
      data={[
        { month: "January", desktop: 186, mobile: 80 },
        { month: "February", desktop: 305, mobile: 200 },
        { month: "March", desktop: 237, mobile: 120 },
        { month: "April", desktop: 73, mobile: 190 },
        { month: "May", desktop: 209, mobile: 130 },
        { month: "June", desktop: 214, mobile: 140 },
      ]}
    >
      <CartesianGrid vertical={false} />
      <XAxis
        dataKey="month"
        tickLine={false}
        tickMargin={10}
        axisLine={false}
        tickFormatter={(value) => value.slice(0, 3)}
      />
      <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
      <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
    </BarChart>
  </ChartContainer>
))

/**
 * So far we've only used components from Recharts. They look great out of the box thanks to some customization in the `chart` component.
 *
 * To add a tooltip, we'll use the custom `ChartTooltip` and `ChartTooltipContent` components from `chart`.
 *
 * Import the `ChartTooltip` and `ChartTooltipContent` components.
 *
 * ```tsx
 * import { ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
 * ```
 *
 * Add the components to your chart.
 *
 * ```tsx showLineNumbers {11}
 * <ChartContainer config={chartConfig} className="h-[200px] w-full">
 *   <BarChart accessibilityLayer data={chartData}>
 *     <CartesianGrid vertical={false} />
 *     <XAxis
 *       dataKey="month"
 *       tickLine={false}
 *       tickMargin={10}
 *       axisLine={false}
 *       tickFormatter={(value) => value.slice(0, 3)}
 *     />
 *     <ChartTooltip content={<ChartTooltipContent />} />
 *     <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
 *     <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
 *   </BarChart>
 * </ChartContainer>
 * ```
 *
 * Hover to see the tooltips. Easy, right? Two components, and we've got a beautiful tooltip.
 */
export const ExampleTooltip = meta.story(() => (
  <ChartContainer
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
    className="min-h-[200px] w-full"
  >
    <BarChart
      accessibilityLayer
      data={[
        { month: "January", desktop: 186, mobile: 80 },
        { month: "February", desktop: 305, mobile: 200 },
        { month: "March", desktop: 237, mobile: 120 },
        { month: "April", desktop: 73, mobile: 190 },
        { month: "May", desktop: 209, mobile: 130 },
        { month: "June", desktop: 214, mobile: 140 },
      ]}
    >
      <CartesianGrid vertical={false} />
      <XAxis
        dataKey="month"
        tickLine={false}
        tickMargin={10}
        axisLine={false}
        tickFormatter={(value) => value.slice(0, 3)}
      />
      <ChartTooltip content={<ChartTooltipContent />} />
      <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
      <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
    </BarChart>
  </ChartContainer>
))

/**
 * We'll do the same for the legend. We'll use the `ChartLegend` and `ChartLegendContent` components from `chart`.
 *
 * Import the `ChartLegend` and `ChartLegendContent` components.
 *
 * ```tsx
 * import { ChartLegend, ChartLegendContent } from "@/components/ui/chart"
 * ```
 *
 * Add the components to your chart.
 *
 * ```tsx showLineNumbers {12}
 * <ChartContainer config={chartConfig} className="h-[200px] w-full">
 *   <BarChart accessibilityLayer data={chartData}>
 *     <CartesianGrid vertical={false} />
 *     <XAxis
 *       dataKey="month"
 *       tickLine={false}
 *       tickMargin={10}
 *       axisLine={false}
 *       tickFormatter={(value) => value.slice(0, 3)}
 *     />
 *     <ChartTooltip content={<ChartTooltipContent />} />
 *     <ChartLegend content={<ChartLegendContent />} />
 *     <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
 *     <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
 *   </BarChart>
 * </ChartContainer>
 * ```
 *
 * Done. You've built your first chart! What's next?
 *
 * - [Themes and Colors](/docs/components/chart#theming)
 * - [Tooltip](/docs/components/chart#tooltip)
 * - [Legend](/docs/components/chart#legend)
 */
export const ExampleLegend = meta.story(() => (
  <ChartContainer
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
    className="min-h-[200px] w-full"
  >
    <BarChart
      accessibilityLayer
      data={[
        { month: "January", desktop: 186, mobile: 80 },
        { month: "February", desktop: 305, mobile: 200 },
        { month: "March", desktop: 237, mobile: 120 },
        { month: "April", desktop: 73, mobile: 190 },
        { month: "May", desktop: 209, mobile: 130 },
        { month: "June", desktop: 214, mobile: 140 },
      ]}
    >
      <CartesianGrid vertical={false} />
      <XAxis
        dataKey="month"
        tickLine={false}
        tickMargin={10}
        axisLine={false}
        tickFormatter={(value) => value.slice(0, 3)}
      />
      <ChartTooltip content={<ChartTooltipContent />} />
      <ChartLegend content={<ChartLegendContent />} />
      <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
      <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
    </BarChart>
  </ChartContainer>
))

/**
 * A chart tooltip contains a label, name, indicator and value. You can use a combination of these to customize your tooltip.
 *
 * You can turn on/off any of these using the `hideLabel`, `hideIndicator` props and customize the indicator style using the `indicator` prop.
 *
 * Use `labelKey` and `nameKey` to use a custom key for the tooltip label and name.
 *
 * Chart comes with the `<ChartTooltip>` and `<ChartTooltipContent>` components. You can use these two components to add custom tooltips to your chart.
 *
 * ```tsx title="components/example-chart.tsx"
 * import { ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
 * ```
 *
 * ```tsx title="components/example-chart.tsx"
 * <ChartTooltip content={<ChartTooltipContent />} />
 * ```
 *
 * ### Props
 *
 * Use the following props to customize the tooltip.
 *
 * | Prop            | Type                     | Description                                  |
 * | :-------------- | :----------------------- | :------------------------------------------- |
 * | `labelKey`      | string                   | The config or data key to use for the label. |
 * | `nameKey`       | string                   | The config or data key to use for the name.  |
 * | `indicator`     | `dot` `line` or `dashed` | The indicator style for the tooltip.         |
 * | `hideLabel`     | boolean                  | Whether to hide the label.                   |
 * | `hideIndicator` | boolean                  | Whether to hide the indicator.               |
 *
 * ### Colors
 *
 * Colors are automatically referenced from the chart config.
 *
 * ### Custom
 *
 * To use a custom key for tooltip label and names, use the `labelKey` and `nameKey` props.
 *
 * ```tsx showLineNumbers /browser/
 * const chartData = [
 *   { browser: "chrome", visitors: 187, fill: "var(--color-chrome)" },
 *   { browser: "safari", visitors: 200, fill: "var(--color-safari)" },
 * ]
 *
 * const chartConfig = {
 *   visitors: {
 *     label: "Total Visitors",
 *   },
 *   chrome: {
 *     label: "Chrome",
 *     color: "var(--chart-1)",
 *   },
 *   safari: {
 *     label: "Safari",
 *     color: "var(--chart-2)",
 *   },
 * } satisfies ChartConfig
 * ```
 *
 * ```tsx title="components/example-chart.tsx"
 * <ChartTooltip
 *   content={<ChartTooltipContent labelKey="visitors" nameKey="browser" />}
 * />
 * ```
 *
 * This will use `Total Visitors` for label and `Chrome` and `Safari` for the tooltip names.
 */
export const Tooltip = meta.story(() => (
  <div className="grid aspect-video w-full max-w-md justify-center text-foreground md:grid-cols-2 [&>div]:relative [&>div]:flex [&>div]:h-[137px] [&>div]:w-[224px] [&>div]:items-center [&>div]:justify-center [&>div]:p-4">
    <div>
      <div className="absolute top-[45px] left-[-35px] z-10 text-sm font-medium">
        Label
      </div>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 193 40"
        width="50"
        height="12"
        fill="none"
        className="absolute top-[50px] left-[5px] z-10"
      >
        <g clipPath="url(#a)">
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
      <div className="grid w-[8rem] min-w-[8rem] items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl transition-all ease-in-out hover:-translate-y-0.5">
        <div className="font-medium">Page Views</div>
        <div className="grid gap-1.5">
          <div className="flex w-full items-center gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground">
            <div
              className="h-2.5 w-2.5 shrink-0 rounded-[2px] border-(--color-border) bg-(--color-bg)"
              style={
                {
                  "--color-bg": "var(--chart-1)",
                  "--color-border": "var(--chart-1)",
                } as React.CSSProperties
              }
            />
            <div className="flex flex-1 items-center justify-between leading-none">
              <div className="grid gap-1.5">
                <span className="text-muted-foreground">Desktop</span>
              </div>
              <span className="font-mono font-medium text-foreground tabular-nums">
                186
              </span>
            </div>
          </div>
          <div className="flex w-full items-center gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground">
            <div
              className="h-2.5 w-2.5 shrink-0 rounded-[2px] border-(--color-border) bg-(--color-bg)"
              style={
                {
                  "--color-bg": "var(--chart-2)",
                  "--color-border": "var(--chart-2)",
                } as React.CSSProperties
              }
            />
            <div className="flex flex-1 items-center justify-between leading-none">
              <div className="grid gap-1.5">
                <span className="text-muted-foreground">Mobile</span>
              </div>
              <span className="font-mono font-medium text-foreground tabular-nums">
                80
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div className="items-end">
      <div className="absolute top-[0px] left-[122px] z-10 text-sm font-medium">
        Name
      </div>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="35"
        height="42"
        fill="none"
        viewBox="0 0 122 148"
        className="absolute top-[10px] left-[85px] z-10 -scale-x-100"
      >
        <g clipPath="url(#ab)">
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
      <div className="grid w-[8rem] min-w-[8rem] items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl transition-all ease-in-out hover:-translate-y-0.5">
        <div className="grid gap-1.5">
          <div className="flex w-full items-stretch gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground">
            <div
              className="w-0 shrink-0 rounded-[2px] border-[1.5px] border-dashed border-(--color-border) bg-transparent"
              style={
                {
                  "--color-bg": "var(--chart-3)",
                  "--color-border": "var(--chart-3)",
                } as React.CSSProperties
              }
            />
            <div className="flex flex-1 items-center justify-between leading-none">
              <div className="grid gap-1.5">
                <span className="text-muted-foreground">Chrome</span>
              </div>
              <span className="font-mono font-medium text-foreground tabular-nums">
                1,286
              </span>
            </div>
          </div>
          <div className="flex w-full items-stretch gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground">
            <div
              className="w-0 shrink-0 rounded-[2px] border-[1.5px] border-dashed border-(--color-border) bg-transparent"
              style={
                {
                  "--color-bg": "var(--chart-4)",
                  "--color-border": "var(--chart-4)",
                } as React.CSSProperties
              }
            />
            <div className="flex flex-1 items-center justify-between leading-none">
              <div className="grid gap-1.5">
                <span className="text-muted-foreground">Firefox</span>
              </div>
              <span className="font-mono font-medium text-foreground tabular-nums">
                1,000
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div className="hidden! md:flex!">
      <div className="grid w-[9rem] min-w-[8rem] items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl transition-all ease-in-out hover:-translate-y-0.5">
        <div className="grid gap-1.5">
          <div className="flex w-full items-stretch gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground">
            <div
              className="w-1 shrink-0 rounded-[2px] border-(--color-border) bg-(--color-bg)"
              style={
                {
                  "--color-bg": "var(--chart-3)",
                  "--color-border": "var(--chart-3)",
                } as React.CSSProperties
              }
            />
            <div className="flex flex-1 items-end justify-between leading-none">
              <div className="grid gap-1.5">
                <div className="font-medium">Page Views</div>
                <span className="text-muted-foreground">Desktop</span>
              </div>
              <span className="font-mono font-medium text-foreground tabular-nums">
                12,486
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div className="items-start! justify-start!">
      <div className="absolute top-[60px] left-[50px] z-10 text-sm font-medium">
        Indicator
      </div>
      <div className="grid w-[8rem] min-w-[8rem] items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl transition-all ease-in-out hover:-translate-y-0.5">
        <div className="grid gap-1.5">
          <div className="flex w-full items-center gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground">
            <div
              className="h-2.5 w-2.5 shrink-0 rounded-[2px] border-(--color-border) bg-(--color-bg)"
              style={
                {
                  "--color-bg": "var(--chart-1)",
                  "--color-border": "var(--chart-1)",
                } as React.CSSProperties
              }
            />
            <div className="flex flex-1 items-center justify-between leading-none">
              <div className="grid gap-1.5">
                <span className="text-muted-foreground">Chrome</span>
              </div>
              <span className="font-mono font-medium text-foreground tabular-nums">
                1,286
              </span>
            </div>
          </div>
        </div>
      </div>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="15"
        height="34"
        fill="none"
        viewBox="0 0 75 175"
        className="absolute top-[38px] left-[30px] z-10 rotate-[-40deg]"
      >
        <g clipPath="url(#abc)">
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
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <ChartContainer
    config={{
      desktop: {
        label: "سطح المكتب",
        color: "var(--chart-2)",
      },
      mobile: {
        label: "الجوال",
        color: "var(--chart-1)",
      },
    }}
    className="min-h-[200px] w-full"
  >
    <BarChart
      accessibilityLayer
      data={[
        { month: "يناير", desktop: 186, mobile: 80 },
        { month: "فبراير", desktop: 305, mobile: 200 },
        { month: "مارس", desktop: 237, mobile: 120 },
        { month: "أبريل", desktop: 73, mobile: 190 },
        { month: "مايو", desktop: 209, mobile: 130 },
        { month: "يونيو", desktop: 214, mobile: 140 },
      ]}
    >
      <CartesianGrid vertical={false} orientation="right" />
      <XAxis
        dataKey="month"
        tickLine={false}
        tickMargin={10}
        axisLine={false}
        tickFormatter={(value) => value.slice(0, 3)}
        reversed
      />
      <ChartTooltip content={<ChartTooltipContent />} labelClassName="w-32" />
      <ChartLegend content={<ChartLegendContent />} />
      <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
      <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
    </BarChart>
  </ChartContainer>
))
