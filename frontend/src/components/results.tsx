import { ChanceChart, DaysByLiftChart, ExampleChart, OutcomeDot, RopeChart } from "@/components/charts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  FINISHES, OUTCOME_LABELS, dateOfDay, percent, sharesByDay, signedPercent, visitorsPerVariant, weeksLabel, wrongByDay,
  type Inputs, type Outcome, type Simulation, type Wait,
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

/** The days needed for the target chance, or that a year is not enough. */
function daysNeeded({ target_day, max_days }: Wait) {
  return target_day ? `${target_day} days` : `Over ${max_days} days`
}

type Props = { simulation: Simulation; inputs: Inputs; maxWeeks: number }

export function Results({ simulation, inputs, maxWeeks }: Props) {
  const { wait, more_traffic, larger_mde, by_lift, num_sims, example, rope_lines, threshold } = simulation
  const { start_date, lift_known, expected_lift, typical_lift, mde } = inputs
  const deadline = maxWeeks * 7
  const shares = sharesByDay(wait, deadline)
  const wrong = wrongByDay(simulation, deadline)
  const seen = OUTCOMES.filter((name) => shares[name] > 0)
  const target = percent(wait.target_chance)
  const options = [
    { label: "Your settings", wait },
    { label: "Twice the visitors", wait: more_traffic.wait },
    { label: `Smallest change of ${Number(larger_mde.value.toFixed(1))}%, not ${mde}%`, wait: larger_mde.wait },
  ]
  const tableDays = [...new Set([deadline, 30, 60, 90, 180, 365])].sort((a, b) => a - b)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Card>
        <CardContent className="grid gap-6">
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">If you wait {weeksLabel(maxWeeks)}, you have a</p>
            <p className="text-5xl font-semibold tracking-tight sm:text-6xl">{percent(shares.total)} chance</p>
            <p className="text-muted-foreground">of a clear result by {dateOfDay(start_date, deadline)}.</p>
            <p className="text-sm text-muted-foreground">
              {lift_known
                ? `This assumes the true lift is exactly ${signedPercent(expected_lift)}.`
                : `This assumes a typical change of ${typical_lift}%, up or down.`}{" "}
              A different size gives a different wait.
            </p>
          </div>
          <dl className="grid gap-4 border-t pt-6 sm:grid-cols-3">
            <Stat label={`For an ${target} chance, wait`} value={daysNeeded(wait)} />
            <Stat label="Half finish by" value={wait.median_day ? `Day ${wait.median_day}` : "Not reached"} />
            <Stat label={`Visitors per variant in ${weeksLabel(maxWeeks)}`} value={Math.round(visitorsPerVariant(inputs) * deadline).toLocaleString("en-GB")} />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What would change the wait</CardTitle>
          <CardDescription>
            Each row changes one setting. A larger smallest change makes &ldquo;no real difference&rdquo; quicker to prove,
            but better and worse slower. In a short test that can lower your chance.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Setting</TableHead>
                <TableHead className="text-right">Chance in {weeksLabel(maxWeeks)}</TableHead>
                <TableHead className="text-right">Wait for {target}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="tabular-nums">
              {options.map((option) => (
                <TableRow key={option.label}>
                  <TableCell className="whitespace-normal">{option.label}</TableCell>
                  <TableCell className="text-right font-medium">{percent(sharesByDay(option.wait, deadline).total)}</TableCell>
                  <TableCell className="text-right">{daysNeeded(option.wait)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Days needed for each lift</CardTitle>
          <CardDescription>
            The wait for an {target} chance, if the true lift is exactly this size. Lifts close to {mde}% up or down take
            longest, because they sit on the edge of what matters.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DaysByLiftChart rows={by_lift} maxWeeks={maxWeeks} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Chance of a clear result by day</CardTitle>
          <CardDescription>The line is the total. The colours show how the tests ended.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ChanceChart wait={wait} startDate={start_date} maxWeeks={maxWeeks} />
          <Legend outcomes={FINISHES.filter((name) => wait.chances[name][wait.max_days - 1] > 0)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How {num_sims.toLocaleString("en-GB")} tests stand after {weeksLabel(maxWeeks)}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
            {seen.map((name) => (
              <div key={name} style={{ width: `${shares[name] * 100}%`, background: `var(--${name})` }} />
            ))}
          </div>
          <ul className="grid gap-3 text-sm sm:grid-cols-2 sm:gap-x-10">
            {OUTCOMES.map((name) => (
              <li key={name} className="flex items-center gap-2">
                <OutcomeDot outcome={name} />
                {OUTCOME_LABELS[name]}
                <span className="ml-auto font-semibold tabular-nums">{percent(shares[name])}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How often a clear result is wrong</CardTitle>
          <CardDescription>
            {wrong.total === null
              ? `No test has a clear result after ${weeksLabel(maxWeeks)}, so there is nothing to get wrong yet.`
              : "A result is wrong when the true change does not match it. Some are near misses, such as “better” when the lift is just under your smallest change that matters. A longer minimum run or more certainty lowers these numbers."}
          </CardDescription>
        </CardHeader>
        {wrong.total !== null && (
          <CardContent className="grid gap-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Stat label={`Wrong results within ${weeksLabel(maxWeeks)}`} value={percent(wrong.total)} />
              <Stat label="Wrong direction (better when worse, or reverse)" value={percent(wrong.opposite ?? 0)} />
            </dl>
            <ul className="grid gap-3 border-t pt-5 text-sm">
              {FINISHES.map((name) => {
                const rate = wrong[name]
                return (
                  <li key={name} className="flex items-center gap-2">
                    <OutcomeDot outcome={name} />
                    When it says &ldquo;{OUTCOME_LABELS[name].toLowerCase()}&rdquo;
                    <span className="ml-auto font-semibold tabular-nums">
                      {rate === null ? "No results yet" : `${percent(rate)} wrong`}
                    </span>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        )}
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
                  {tableDays.map((day) => {
                    const row = sharesByDay(wait, day)
                    return (
                      <TableRow key={day}>
                        <TableCell>{day}</TableCell>
                        <TableCell className="text-right font-medium">{percent(row.total)}</TableCell>
                        {FINISHES.map((name) => (
                          <TableCell key={name} className="text-right">{percent(row[name])}</TableCell>
                        ))}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
