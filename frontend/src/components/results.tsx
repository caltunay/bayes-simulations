import { ChanceChart, DaysByLiftChart, ExampleChart, OutcomeDot, RopeChart } from "@/components/charts"
import { Panel } from "@/components/panel"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  FINISHES, OUTCOME_LABELS, dateOfDay, percent, sharesByDay, signedPercent, visitorsPerVariant, weeksLabel, wrongByDay,
  type Inputs, type Outcome, type Simulation, type Wait,
} from "@/lib/simulation"

const OUTCOMES: Outcome[] = [...FINISHES, "inconclusive"]

function Legend({ outcomes }: { outcomes: Outcome[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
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
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="measured text-lg whitespace-nowrap">{value}</dd>
    </div>
  )
}

/** The days needed for the target chance, or that a year is not enough. */
function daysNeeded({ target_day, max_days }: Wait) {
  return target_day ? `${target_day} days` : `Over ${max_days} days`
}

type Props = { simulation: Simulation; inputs: Inputs; maxWeeks: number }

/** The answer, and the curve it is read from. */
export function Lead({ simulation, inputs, maxWeeks }: Props) {
  const { wait } = simulation
  const { start_date, lift_known, expected_lift, typical_lift } = inputs
  const deadline = maxWeeks * 7

  return (
    <div>
      <div className="grid gap-x-10 gap-y-6 p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="grid content-start gap-3">
          <p className="measured -ml-1.5 text-7xl leading-none tracking-tighter sm:text-8xl">{percent(sharesByDay(wait, deadline).total)}</p>
          <h2 className="max-w-[44ch] text-xl leading-snug">
            chance of a clear result by {dateOfDay(start_date, deadline).replaceAll(" ", "\u00a0")}, if you wait {weeksLabel(maxWeeks)}
          </h2>
          <p className="max-w-[60ch] text-sm text-muted-foreground">
            {lift_known
              ? `This assumes the true lift is exactly ${signedPercent(expected_lift)}.`
              : `This assumes a typical change of ${typical_lift}%, up or down.`}{" "}
            A different size gives a different wait.
          </p>
        </div>
        <dl className="content-end divide-y border-y xl:self-end">
          <Stat label={`For an ${percent(wait.target_chance)} chance, wait`} value={daysNeeded(wait)} />
          <Stat label="Half finish by" value={wait.median_day ? `Day ${wait.median_day}` : "Not reached"} />
          <Stat label={`Visitors per variant in ${weeksLabel(maxWeeks)}`} value={Math.round(visitorsPerVariant(inputs) * deadline).toLocaleString("en-GB")} />
        </dl>
      </div>

      <Panel
        title="Chance of a clear result by day"
        description="The line is the total. The colours show how the tests ended."
        className="border-t"
      >
        <ChanceChart wait={wait} startDate={start_date} maxWeeks={maxWeeks} />
        <Legend outcomes={FINISHES.filter((name) => wait.chances[name][wait.max_days - 1] > 0)} />
      </Panel>
    </div>
  )
}

/** Everything behind the answer. */
export function Details({ simulation, inputs, maxWeeks }: Props) {
  const { wait, more_traffic, larger_mde, by_lift, num_sims, example, rope_lines, threshold } = simulation
  const { mde } = inputs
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
    <div className="grid grid-cols-[minmax(0,1fr)] gap-px bg-border xl:grid-cols-2">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-px xl:grid-rows-[auto_1fr]">
        <Panel
          title={`How ${num_sims.toLocaleString("en-GB")} tests stand after ${weeksLabel(maxWeeks)}`}
          description={
            wrong.total === null
              ? `No test has a clear result after ${weeksLabel(maxWeeks)}, so there is nothing to get wrong yet.`
              : "A result is wrong when the true change does not match it. Some are near misses, such as “better” when the lift is just under your smallest change that matters."
          }
        >
          <div aria-hidden className="flex h-3 gap-0.5">
            {seen.map((name) => (
              <div key={name} style={{ width: `${shares[name] * 100}%`, background: `var(--${name})` }} />
            ))}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Result</TableHead>
                <TableHead className="text-right">Tests</TableHead>
                <TableHead className="text-right">Wrong</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {FINISHES.map((name) => {
                const rate = wrong[name]
                return (
                  <TableRow key={name}>
                    <TableCell>
                      <span className="flex items-center gap-2"><OutcomeDot outcome={name} />{OUTCOME_LABELS[name]}</span>
                    </TableCell>
                    <TableCell className="measured text-right">{percent(shares[name])}</TableCell>
                    <TableCell className="measured text-right">{rate === null ? "None yet" : percent(rate)}</TableCell>
                  </TableRow>
                )
              })}
              <TableRow>
                <TableCell>
                  <span className="flex items-center gap-2"><OutcomeDot outcome="inconclusive" />{OUTCOME_LABELS.inconclusive}</span>
                </TableCell>
                <TableCell className="measured text-right">{percent(shares.inconclusive)}</TableCell>
                <TableCell />
              </TableRow>
              {wrong.total !== null && (
                <TableRow className="border-t border-t-border-strong">
                  <TableCell>Any clear result</TableCell>
                  <TableCell className="measured text-right">{percent(shares.total)}</TableCell>
                  <TableCell className="measured text-right">{percent(wrong.total)}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {wrong.total !== null && (
            <p className="text-sm text-muted-foreground">
              Wrong direction (better when worse, or reverse):{" "}
              <span className="measured text-foreground">{percent(wrong.opposite ?? 0)}</span>. A longer minimum run or more
              certainty lowers these numbers.
            </p>
          )}
        </Panel>

        <Panel title="Look closer">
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
              <span className="text-foreground">{OUTCOME_LABELS[example.outcome].toLowerCase()}</span>.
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
              <TableBody className="measured">
                {tableDays.map((day) => {
                  const row = sharesByDay(wait, day)
                  return (
                    <TableRow key={day}>
                      <TableCell>{day}</TableCell>
                      <TableCell className="text-right">{percent(row.total)}</TableCell>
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
        </Panel>
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-px xl:grid-rows-[auto_1fr]">
        <Panel
          title="What would change the wait"
          description="Each row changes one setting. A larger smallest change makes &ldquo;no real difference&rdquo; quicker to prove, but better and worse slower. In a short test that can lower your chance."
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Setting</TableHead>
                <TableHead className="text-right">In {weeksLabel(maxWeeks)}</TableHead>
                <TableHead className="text-right">Wait for {target}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {options.map((option) => (
                <TableRow key={option.label}>
                  <TableCell className="whitespace-normal">{option.label}</TableCell>
                  <TableCell className="measured text-right">{percent(sharesByDay(option.wait, deadline).total)}</TableCell>
                  <TableCell className="measured text-right">{daysNeeded(option.wait)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>

        <Panel
          title="Days needed for each lift"
          description={`The wait for an ${target} chance, if the true lift is exactly this size. Lifts close to ${mde}% up or down take longest, because they sit on the edge of what matters.`}
          className="xl:grid-rows-[auto_1fr]"
        >
          <DaysByLiftChart rows={by_lift} maxWeeks={maxWeeks} />
        </Panel>
      </div>
    </div>
  )
}
