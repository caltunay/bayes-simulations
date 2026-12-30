import { useEffect, useRef, useState } from "react"
import { AlertCircle, Moon, Sun } from "lucide-react"

import { Details, Lead } from "@/components/results"
import { SettingsForm } from "@/components/settings-form"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { isValidWait, simulate, simulationKey, type Inputs, type Simulation } from "@/lib/simulation"
import { cn } from "cn"

const DEFAULTS: Inputs = {
  baseline_cr: 10,
  lift_known: false,
  expected_lift: 20,
  typical_lift: 20,
  mde: 10,
  total_traffic: 200,
  test_share: 100,
  variants: 2,
  min_days: 14,
  certainty: 95,
  max_weeks: 4,
  start_date: new Date().toLocaleDateString("en-CA"), // yyyy-mm-dd, in local time
}

function toggleTheme() {
  const root = document.documentElement
  root.dataset.mode = root.dataset.mode === "light" ? "dark" : "light"
  localStorage.setItem("theme", root.dataset.mode)
}

export default function App() {
  const [inputs, setInputs] = useState(DEFAULTS)
  const [result, setResult] = useState<{ simulation: Simulation; inputs: Inputs } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const started = useRef(false)
  const lead = useRef<HTMLDivElement>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setResult({ simulation: await simulate(inputs), inputs })
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setLoading(false)
    }
  }

  function run() {
    // On a phone the answer sits above the form, so bring it back into view
    if (lead.current && lead.current.getBoundingClientRect().bottom < 0) lead.current.scrollIntoView()
    void load()
  }

  // Show an example straight away, instead of an empty page
  useEffect(() => {
    if (started.current) return
    started.current = true
    void load()
  }, [])

  const stale = result !== null && simulationKey(result.inputs) !== simulationKey(inputs)

  const maxWeeks = isValidWait(inputs.max_weeks) ? inputs.max_weeks : DEFAULTS.max_weeks

  const dimmed = cn("transition-opacity", (loading || stale) && "opacity-50")

  return (
    <div className="mx-auto w-full max-w-[90rem] px-4 pb-12 sm:px-6">
      <header className="flex items-center justify-between gap-4 py-5">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-xl sm:text-2xl">How long should your A/B test run?</h1>
          <p className="text-sm text-muted-foreground">We simulate 1,000 Bayesian tests like yours to find out.</p>
        </div>
        <Button variant="outline" size="icon" onClick={toggleTheme} aria-label="Switch between light and dark">
          <Sun className="light:hidden" />
          <Moon className="hidden light:block" />
        </Button>
      </header>

      {/* One surface, cut into regions by 1px seams */}
      <main
        className="grid grid-cols-[minmax(0,1fr)] gap-px overflow-clip rounded-lg border bg-border lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]"
        aria-busy={loading}
      >
        <div ref={lead} className="min-w-0 scroll-mt-4 bg-card lg:col-start-2">
          {error && (
            <Alert variant="destructive" className="rounded-none border-0 border-b px-5 sm:px-6">
              <AlertCircle />
              <AlertTitle>The simulation did not run</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {stale && !loading && (
            <p role="status" className="border-b px-5 py-3 text-sm text-primary sm:px-6">
              Your settings changed. Run the simulation again to update these results.
            </p>
          )}
          {result && (
            <div className={dimmed}>
              <Lead simulation={result.simulation} inputs={result.inputs} maxWeeks={maxWeeks} />
            </div>
          )}
          {!result && loading && (
            <div className="grid gap-6 p-5 sm:p-6">
              <Skeleton className="h-24 w-56" />
              <Skeleton className="h-5 w-72 max-w-full" />
              <Skeleton className="h-80" />
            </div>
          )}
        </div>

        <div className="min-w-0 bg-card lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <SettingsForm inputs={inputs} onChange={setInputs} onSubmit={run} loading={loading} />
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-px bg-border lg:col-start-2 lg:grid-rows-[auto_1fr]">
          {result ? (
            <div className={cn("bg-card", dimmed)}>
              <Details simulation={result.simulation} inputs={result.inputs} maxWeeks={maxWeeks} />
            </div>
          ) : <div className="bg-card" />}
          <Accordion type="single" collapsible className="bg-card px-5 sm:px-6">
            <AccordionItem value="how">
              <AccordionTrigger>How it works</AccordionTrigger>
              <AccordionContent>
                <ul className="grid max-w-[75ch] list-disc gap-2 pl-5 text-muted-foreground">
                  <li>If you don&rsquo;t know the lift, each simulated test gets its own true change, drawn at random around zero. Better and worse are equally likely, and the typical change sets how big they are.</li>
                  <li>If you know the lift, every simulated test has that same true lift. This is a classic power analysis.</li>
                  <li>It runs for at least your minimum run time, and stops after a year at the latest.</li>
                  <li>It ends when it is certain enough (95% unless you change it) that the treatment is better, worse, or not different enough to matter.</li>
                  <li>Visitors are split evenly. With more than 2 variants, each one is compared with the control on its own.</li>
                  <li>Results change a little on every run because the data is random.</li>
                </ul>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </main>
    </div>
  )
}
