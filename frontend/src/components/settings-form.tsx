import { cn } from "cn"
import { Loader2 } from "lucide-react"

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { findProblem, treatmentRate, visitorsPerVariant, type Inputs } from "@/lib/simulation"

type NumberKey = Exclude<keyof Inputs, "start_date" | "lift_known">

type Props = {
  inputs: Inputs
  onChange: (inputs: Inputs) => void
  onSubmit: () => void
  loading: boolean
}

export function SettingsForm({ inputs, onChange, onSubmit, loading }: Props) {
  const problem = findProblem(inputs)
  const { baseline_cr, mde, lift_known, typical_lift } = inputs
  const margin = (baseline_cr * mde) / 100
  const spread = (baseline_cr * typical_lift) / 100

  const numberInput = (key: NumberKey, step: number, unit?: string, hasHint = true) => (
    <div className={cn("relative shrink-0", unit ? "w-20" : "w-24")}>
      <Input
        id={key}
        type="number"
        inputMode="decimal"
        autoComplete="off"
        step={step}
        value={Number.isNaN(inputs[key]) ? "" : inputs[key]}
        onChange={(event) => onChange({ ...inputs, [key]: event.target.valueAsNumber })}
        aria-describedby={hasHint ? `${key}_hint` : undefined}
        className={unit && "pr-7"}
      />
      {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{unit}</span>}
    </div>
  )

  const sliderField = (key: NumberKey, label: string, hint: string | null, min: number, max: number, step: number) => (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={key} className="leading-snug">{label}</Label>
        {numberInput(key, step, "%", hint !== null)}
      </div>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[Number.isNaN(inputs[key]) ? min : Math.min(max, Math.max(min, inputs[key]))]}
        onValueChange={([value]) => onChange({ ...inputs, [key]: value })}
      />
      {hint && <p id={`${key}_hint`} className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  )

  const rowField = (key: NumberKey, label: string, hint?: string, unit?: string) => (
    <div className="flex items-center justify-between gap-3">
      <div className="grid gap-1">
        <Label htmlFor={key}>{label}</Label>
        {hint && <p id={`${key}_hint`} className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {numberInput(key, 1, unit, hint !== undefined)}
    </div>
  )

  return (
    <form
      noValidate
      aria-labelledby="settings_title"
      className="flex flex-col lg:sticky lg:top-0 lg:max-h-[calc(100dvh-5.5rem)]"
      onSubmit={(event) => {
        event.preventDefault()
        if (!problem && !loading) onSubmit()
      }}
    >
      <div className="grid min-h-0 gap-3.5 overflow-y-auto p-5 sm:px-6">
        <h2 id="settings_title" className="text-lg leading-snug">Your test</h2>
        {sliderField("baseline_cr", "Baseline conversion rate", null, 1, 99, 0.1)}
        <Tabs
          value={lift_known ? "known" : "unknown"}
          onValueChange={(value) => onChange({ ...inputs, lift_known: value === "known" })}
          className="gap-4"
        >
          <TabsList className="w-full">
            <TabsTrigger value="unknown">Lift unknown</TabsTrigger>
            <TabsTrigger value="known">Lift known</TabsTrigger>
          </TabsList>
          <TabsContent value="unknown">
            {sliderField(
              "typical_lift",
              "Typical change, up or down",
              problem ? "Relative to the baseline." : `Most land between ${(baseline_cr - spread).toFixed(1)}% and ${(baseline_cr + spread).toFixed(1)}%.`,
              1, 100, 1
            )}
          </TabsContent>
          <TabsContent value="known">
            {sliderField(
              "expected_lift",
              "Lift to detect",
              problem ? "Relative to the baseline." : `${baseline_cr}% becomes ${treatmentRate(inputs).toFixed(1)}%.`,
              -50, 100, 1
            )}
          </TabsContent>
        </Tabs>
        {sliderField(
          "mde",
          "Smallest change that matters",
          problem
            ? "Relative to the baseline."
            : `${(baseline_cr - margin).toFixed(2)}% to ${(baseline_cr + margin).toFixed(2)}% counts as the same.`,
          1, 50, 0.1
        )}

        <div className="grid gap-2.5 border-t pt-4">
          {rowField("total_traffic", "Daily visitors")}
          {rowField("test_share", "Share of them in the test", undefined, "%")}
          {rowField("variants", "Variants, including control")}
          {!problem && (
            <p className="text-sm text-muted-foreground">
              Each variant gets about{" "}
              <span className="measured text-foreground">{Math.round(visitorsPerVariant(inputs)).toLocaleString("en-GB")}</span>{" "}
              visitors a day.
            </p>
          )}
        </div>

        <div className="grid gap-2.5 border-t pt-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="start_date">Start date</Label>
            <Input
              id="start_date"
              type="date"
              value={inputs.start_date}
              onChange={(event) => onChange({ ...inputs, start_date: event.target.value })}
              className="w-40"
            />
          </div>
          {rowField("max_weeks", "Longest wait, weeks")}
          {rowField("min_days", "Minimum run, days", "14 covers two full weeks.")}
        </div>

        <Accordion type="single" collapsible className="border-t pt-3">
          <AccordionItem value="advanced">
            <AccordionTrigger className="py-1">Advanced</AccordionTrigger>
            <AccordionContent className="pt-4 pb-0">
              {sliderField("certainty", "Certainty needed", "Higher means fewer wrong calls, but a longer wait.", 80, 99, 1)}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>

      {/* Stays in view while the fields scroll */}
      <div className="grid gap-3 border-t px-5 py-3 sm:px-6">
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <Button type="submit" size="lg" disabled={loading || problem !== null}>
          {loading && <Loader2 className="motion-safe:animate-spin" />}
          {loading ? "Simulating" : "Run simulation"}
        </Button>
      </div>
    </form>
  )
}
