import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, LabelList, XAxis, YAxis,
} from "recharts"

import { cn } from "cn"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import {
  FINISHES, OUTCOME_LABELS, dateOfDay, percent, points, sharesByDay, signedPercent, weeksLabel, type Outcome, type Simulation, type Wait,
} from "@/lib/simulation"

const config = {
  better: { label: OUTCOME_LABELS.better, color: "var(--better)" },
  worse: { label: OUTCOME_LABELS.worse, color: "var(--worse)" },
  same: { label: OUTCOME_LABELS.same, color: "var(--same)" },
} satisfies ChartConfig

const size = "aspect-auto h-72 w-full"
const margins = { top: 24, right: 16, bottom: 4, left: 0 }
const reference = { stroke: "var(--muted-foreground)", strokeWidth: 1 }
const referenceLabel = { fill: "var(--foreground)", fontSize: 12 }
const tick = { fill: "var(--muted-foreground)" }
const dayAxis = {
  tick,
  dataKey: "day",
  type: "number" as const,
  tickLine: false,
  axisLine: false,
  tickMargin: 8,
  allowDecimals: false,
}

/** Round day ticks, always starting at day 1. */
function dayTicks(end: number) {
  const step = [5, 10, 20, 30, 60].find((size) => end / size <= 7) ?? 60
  return [1, ...Array.from({ length: Math.floor(end / step) }, (_, index) => (index + 1) * step)]
}

export function OutcomeDot({ outcome }: { outcome: Outcome }) {
  return <span aria-hidden className="size-2.5 shrink-0" style={{ background: `var(--${outcome})` }} />
}

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; outcome?: Outcome }[] }) {
  return (
    <div className="grid min-w-44 gap-1.5 rounded-md border border-border-strong bg-popover px-3 py-2 font-sans text-sm text-popover-foreground">
      <p className="text-muted-foreground">{title}</p>
      {rows.map(({ label, value, outcome }) => (
        <div key={label} className="flex items-center gap-2">
          {outcome && <OutcomeDot outcome={outcome} />}
          <span className="text-muted-foreground">{label}</span>
          <span className="measured ml-auto pl-3">{value}</span>
        </div>
      ))}
    </div>
  )
}

export function ChanceChart({ wait, startDate, maxWeeks }: { wait: Wait; startDate: string; maxWeeks: number }) {
  const { chances, target_chance } = wait
  const deadline = maxWeeks * 7
  const data = chances.better.map((_, index) => {
    const row = { day: index + 1, better: chances.better[index], worse: chances.worse[index], same: chances.same[index] }
    return { ...row, total: row.better + row.worse + row.same }
  })
  // Stop the axis a little after the curve flattens out, but always show the longest wait
  const flat = Math.min(data[data.length - 1].total, 0.99)
  const flatDay = data.findIndex((row) => row.total >= flat) + 1
  const end = Math.min(data.length, Math.max(30, Math.round(Math.max(flatDay, deadline) * 1.1)))

  return (
    <ChartContainer config={config} className={cn(size, "h-80")}>
      <ComposedChart data={data.slice(0, end)} margin={{ ...margins, right: 40 }} accessibilityLayer>
        <CartesianGrid vertical={false} syncWithTicks />
        <XAxis {...dayAxis} domain={[1, end]} ticks={dayTicks(end)} />
        <YAxis tick={tick}
          domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={percent}
          tickLine={false} axisLine={false} width={44}
        />
        <ChartTooltip
          content={({ active, payload }) => {
            const row = active && payload?.[0]?.payload as (typeof data)[number] | undefined
            if (!row) return null
            return (
              <TooltipBox
                title={`Day ${row.day}, ${dateOfDay(startDate, row.day)}`}
                rows={[
                  { label: "Finished", value: percent(row.total) },
                  ...FINISHES.map((name) => ({ label: OUTCOME_LABELS[name], value: percent(row[name]), outcome: name })),
                ]}
              />
            )
          }}
        />
        {FINISHES.map((name) => (
          <Area
            key={name} dataKey={name} stackId="finished" type="linear" stroke="var(--card)" strokeWidth={1.5}
            fill={`var(--color-${name})`} fillOpacity={0.6} activeDot={false} isAnimationActive={false}
          />
        ))}
        <ReferenceLine
          y={target_chance} {...reference}
          label={{ ...referenceLabel, value: percent(target_chance), position: "right" }}
        />
        <ReferenceLine
          x={deadline} stroke="var(--primary)" strokeWidth={2}
          label={({ viewBox }) => (
            <text
              x={viewBox.x} y={viewBox.y - 8} {...referenceLabel}
              textAnchor={deadline / end > 0.8 ? "end" : deadline / end < 0.15 ? "start" : "middle"}
            >
              Your wait, {weeksLabel(maxWeeks)}
            </text>
          )}
        />
        <Line dataKey="total" type="linear" stroke="var(--foreground)" strokeWidth={2} dot={false} isAnimationActive={false} />
        <ReferenceDot x={deadline} y={data[deadline - 1].total} r={5} fill="var(--primary)" stroke="var(--card)" strokeWidth={2} />
      </ComposedChart>
    </ChartContainer>
  )
}

export function DaysByLiftChart({ rows, maxWeeks }: { rows: Simulation["by_lift"]; maxWeeks: number }) {
  const data = rows.map(({ lift, wait }) => ({
    lift: signedPercent(lift),
    days: wait.target_day ?? wait.max_days,
    reached: wait.target_day !== null,
    label: wait.target_day ? String(wait.target_day) : `${wait.max_days}+`,
    needed: wait.target_day ? `${wait.target_day} days` : `Over ${wait.max_days} days`,
    chance: sharesByDay(wait, maxWeeks * 7).total,
    target: wait.target_chance,
  }))

  return (
    <ChartContainer config={config} className={cn(size, "xl:h-full xl:min-h-72")}>
      <BarChart data={data} margin={margins} accessibilityLayer>
        <CartesianGrid vertical={false} syncWithTicks />
        <XAxis tick={tick} dataKey="lift" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tick={tick} domain={[0, 365]} ticks={[0, 90, 180, 270, 360]} tickLine={false} axisLine={false} width={44} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
          content={({ active, payload }) => {
            const row = active && payload?.[0]?.payload as (typeof data)[number] | undefined
            if (!row) return null
            return (
              <TooltipBox
                title={`True lift of ${row.lift}`}
                rows={[
                  { label: `Wait for ${percent(row.target)}`, value: row.needed },
                  { label: `Chance in ${weeksLabel(maxWeeks)}`, value: percent(row.chance) },
                ]}
              />
            )
          }}
        />
        <Bar dataKey="days" maxBarSize={24} radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {data.map((row) => (
            <Cell key={row.lift} fill="var(--cool)" fillOpacity={row.reached ? 1 : 0.35} />
          ))}
          <LabelList dataKey="label" position="top" fill="var(--foreground)" fontSize={12} />
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

export function ExampleChart({ simulation }: { simulation: Simulation }) {
  const { example, margin, hdi_prob } = simulation
  const data = example.points.map((point) => ({ ...point, range: [point.low, point.high] }))
  const end = data[data.length - 1].day

  return (
    <ChartContainer config={config} className={size}>
      <ComposedChart data={data} margin={margins} accessibilityLayer>
        <CartesianGrid vertical={false} syncWithTicks />
        <XAxis {...dayAxis} domain={[1, end]} ticks={dayTicks(end)} />
        <YAxis tick={tick} tickFormatter={(value) => points(value)} tickLine={false} axisLine={false} width={80} />
        <ReferenceArea y1={-margin} y2={margin} fill="var(--muted-foreground)" fillOpacity={0.18} ifOverflow="extendDomain" />
        <ReferenceLine y={0} stroke="var(--muted-foreground)" />
        <ChartTooltip
          content={({ active, payload }) => {
            const row = active && payload?.[0]?.payload as (typeof data)[number] | undefined
            if (!row) return null
            return (
              <TooltipBox
                title={`Day ${row.day}, ${dateOfDay(row.date, 1)}`}
                rows={[
                  { label: "Difference", value: points(row.mean, 2) },
                  { label: `${percent(hdi_prob)} range`, value: `${points(row.low)} to ${points(row.high)}` },
                  { label: "Chance it is too small to matter", value: percent(row.in_rope) },
                ]}
              />
            )
          }}
        />
        <Area dataKey="range" type="linear" stroke="none" fill="var(--cool)" fillOpacity={0.25} activeDot={false} isAnimationActive={false} />
        <Line dataKey="mean" type="linear" stroke="var(--cool)" strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ChartContainer>
  )
}

export function RopeChart({ lines, threshold }: { lines: Simulation["rope_lines"]; threshold: number }) {
  const end = Math.max(...lines.map((line) => line.in_rope.length))
  const data = Array.from({ length: end }, (_, index) => ({
    day: index + 1,
    shares: lines.map((line) => line.in_rope[index]),
  }))

  return (
    <ChartContainer config={config} className={size}>
      <LineChart data={data} margin={margins} accessibilityLayer>
        <CartesianGrid vertical={false} syncWithTicks />
        <XAxis {...dayAxis} domain={[1, end]} ticks={dayTicks(end)} />
        <YAxis tick={tick}
          domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={percent}
          tickLine={false} axisLine={false} width={44}
        />
        <ChartTooltip
          content={({ active, payload }) => {
            const row = active && payload?.[0]?.payload as (typeof data)[number] | undefined
            if (!row) return null
            const running = row.shares.filter((share) => share !== undefined)
            return (
              <TooltipBox
                title={`Day ${row.day}`}
                rows={[
                  { label: "Still running", value: `${running.length} of ${lines.length}` },
                  { label: "Lowest", value: percent(Math.min(...running)) },
                  { label: "Highest", value: percent(Math.max(...running)) },
                ]}
              />
            )
          }}
        />
        <ReferenceLine
          y={threshold} {...reference}
          label={{ ...referenceLabel, value: `${percent(threshold)}: no real difference`, position: "insideBottomRight" }}
        />
        {lines.map((line, index) => (
          <Line
            key={index} dataKey={(row) => row.shares[index]} type="linear" stroke={`var(--${line.outcome})`}
            strokeWidth={1.5} strokeOpacity={0.8} dot={false} activeDot={false} isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartContainer>
  )
}
