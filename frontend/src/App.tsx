import { useEffect, useRef, useState } from "react"
import { AlertCircle, Moon, Sun } from "lucide-react"

import { Results } from "@/components/results"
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
  const dark = document.documentElement.classList.toggle("dark")
  localStorage.setItem("theme", dark ? "dark" : "light")
}

export default function App() {
  const [inputs, setInputs] = useState(DEFAULTS)
  const [result, setResult] = useState<{ simulation: Simulation; inputs: Inputs } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const started = useRef(false)

  async function run() {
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

  // Show an example straight away, instead of an empty page
  useEffect(() => {
    if (started.current) return
    started.current = true
    void run()
  }, [])

  const stale = result !== null && simulationKey(result.inputs) !== simulationKey(inputs)

  const maxWeeks = isValidWait(inputs.max_weeks) ? inputs.max_weeks : DEFAULTS.max_weeks

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:py-12">
      <header className="flex items-start justify-between gap-4">
        <div className="grid gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">How long should your A/B test run?</h1>
          <p className="text-muted-foreground">We simulate 1,000 Bayesian tests like yours to find out.</p>
        </div>
        <Button variant="outline" size="icon" onClick={toggleTheme} aria-label="Switch between light and dark">
          <Sun className="hidden dark:block" />
          <Moon className="dark:hidden" />
        </Button>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <SettingsForm inputs={inputs} onChange={setInputs} onSubmit={run} loading={loading} />

        <main className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6" aria-busy={loading}>
          {error && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>The simulation did not run</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {stale && !loading && (
            <p role="status" className="text-sm text-muted-foreground">
              Your settings changed. Run the simulation again to update these results.
            </p>
          )}
          {result && (
            <div className={cn("transition-opacity", (loading || stale) && "opacity-50")}>
              <Results simulation={result.simulation} inputs={result.inputs} maxWeeks={maxWeeks} />
            </div>
          )}
          {!result && loading && (
            <>
              <Skeleton className="h-64 rounded-xl" />
              <Skeleton className="h-96 rounded-xl" />
            </>
          )}
          <Accordion type="single" collapsible>
            <AccordionItem value="how">
              <AccordionTrigger>How it works</AccordionTrigger>
              <AccordionContent>
                <ul className="grid list-disc gap-2 pl-5 text-muted-foreground">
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
        </main>
      </div>
    </div>
  )
}
