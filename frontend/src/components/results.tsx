import { ChanceChart, ExampleChart, OutcomeDot, RopeChart } from "@/components/charts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  FINISHES, OUTCOME_LABELS, dateOfDay, percent, type Outcome, type Simulation,
} from "@/lib/simulation"

const OUTCOMES: Outcome[] = [...FINISHES, "inconclusive"]

function Legend({ outcomes }: { outcomes: Outcome[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {outcomes.map((name) => (
        <li key={name} className="flex items-center gap-1.5">
          <OutcomeDot outcome={name} />
          {OUTCOME_LABELS[name]}
        </li>
      ))}
    </ul>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-xl font-semibold tracking-tight">{value}</dd>
    </div>
  )
}

type Props = { simulation: Simulation; startDate: string; typicalLift: number }

export function Results({ simulation, startDate, typicalLift }: Props) {
  const { wait, outcomes, example, rope_lines, threshold } = simulation
  const total = OUTCOMES.reduce((sum, name) => sum + outcomes[name], 0)
  const share = (name: Outcome) => outcomes[name] / total
  const seen = OUTCOMES.filter((name) => outcomes[name] > 0)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Card>
        <CardContent className="grid gap-6">
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">
              {wait.target_day ? "Plan to run your test for" : "This test will probably not finish"}
            </p>
            <p className="text-5xl font-semibold tracking-tight sm:text-6xl">
              {wait.target_day ? `${wait.target_day} days` : `Over ${wait.max_days} days`}
            </p>
            <p className="text-muted-foreground">
              {wait.target_day
                ? `${percent(wait.target_chance)} of simulated tests had a clear result by ${dateOfDay(startDate, wait.target_day)}.`
                : `Fewer than ${percent(wait.target_chance)} of simulated tests had a clear result within a year. Try more visitors, or raise the smallest change that matters.`}
            </p>
            <p className="text-sm text-muted-foreground">
              This assumes a typical change of {typicalLift}%, up or down. A different size gives a different wait.
            </p>
          </div>
          <dl className="grid gap-4 border-t pt-6 sm:grid-cols-3">
            <Stat label="Visitors per variant" value={wait.target_sample_size?.toLocaleString("en-GB") ?? "Not reached"} />
            <Stat label="Half finish by" value={wait.median_day ? `Day ${wait.median_day}` : "Not reached"} />
            <Stat label="Find a real difference" value={percent(share("better") + share("worse"))} />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Chance of a clear result by day</CardTitle>
          <CardDescription>The line is the total. The colours show how the tests ended.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ChanceChart wait={wait} startDate={startDate} />
          <Legend outcomes={FINISHES.filter((name) => outcomes[name] > 0)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How the {total.toLocaleString("en-GB")} tests ended</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
            {seen.map((name) => (
              <div key={name} style={{ width: `${share(name) * 100}%`, background: `var(--${name})` }} />
            ))}
          </div>
          <ul className="grid gap-3 text-sm sm:grid-cols-2 sm:gap-x-10">
            {OUTCOMES.map((name) => (
              <li key={name} className="flex items-center gap-2">
                <OutcomeDot outcome={name} />
                {OUTCOME_LABELS[name]}
                <span className="ml-auto font-semibold tabular-nums">{percent(share(name))}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Look closer</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="example" className="gap-5">
            <TabsList>
              <TabsTrigger value="example">One test</TabsTrigger>
              <TabsTrigger value="rope">{rope_lines.length} tests</TabsTrigger>
              <TabsTrigger value="table">Table</TabsTrigger>
            </TabsList>
            <TabsContent value="example" className="grid gap-4">
              <p className="text-sm text-muted-foreground">
                The measured difference in one simulated test. The blue band is the likely range. It narrows as data
                comes in. The grey band is too small to matter. This test ended with:{" "}
                <span className="font-medium text-foreground">{OUTCOME_LABELS[example.outcome].toLowerCase()}</span>.
              </p>
              <ExampleChart simulation={simulation} />
            </TabsContent>
            <TabsContent value="rope" className="grid gap-4">
              <p className="text-sm text-muted-foreground">
                The chance that the difference is too small to matter, for {rope_lines.length} simulated tests. Each line
                stops when its test ends.
              </p>
              <RopeChart lines={rope_lines} threshold={threshold} />
              <Legend outcomes={OUTCOMES.filter((name) => rope_lines.some((line) => line.outcome === name))} />
            </TabsContent>
            <TabsContent value="table">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>By day</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    {FINISHES.map((name) => (
                      <TableHead key={name} className="text-right capitalize">{name}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody className="tabular-nums">
                  {wait.chance_by_day.map(({ day, chance }) => (
                    <TableRow key={day}>
                      <TableCell>{day}</TableCell>
                      <TableCell className="text-right font-medium">{percent(chance)}</TableCell>
                      {FINISHES.map((name) => (
                        <TableCell key={name} className="text-right">{percent(wait.chances[name][day - 1])}</TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
