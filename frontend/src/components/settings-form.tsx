import type { ReactNode } from "react"
import { Loader2 } from "lucide-react"

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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

  const numberInput = (key: NumberKey, step: number) => (
    <Input
      id={key}
      type="number"
      inputMode="decimal"
      step={step}
      value={Number.isNaN(inputs[key]) ? "" : inputs[key]}
      onChange={(event) => onChange({ ...inputs, [key]: event.target.valueAsNumber })}
      aria-describedby={`${key}_hint`}
      className="tabular-nums"
    />
  )

  const sliderField = (key: NumberKey, label: string, hint: ReactNode, min: number, max: number, step: number) => (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={key} className="leading-snug">{label}</Label>
        <div className="relative w-24 shrink-0 [&_input]:pr-7">
          {numberInput(key, step)}
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">%</span>
        </div>
      </div>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[Number.isNaN(inputs[key]) ? min : Math.min(max, Math.max(min, inputs[key]))]}
        onValueChange={([value]) => onChange({ ...inputs, [key]: value })}
      />
      <p id={`${key}_hint`} className="text-xs text-muted-foreground">{hint}</p>
    </div>
  )

  const smallField = (key: NumberKey, label: string, hint: string) => (
    <div className="grid content-start gap-2">
      <Label htmlFor={key}>{label}</Label>
      {numberInput(key, 1)}
      <p id={`${key}_hint`} className="text-xs text-muted-foreground">{hint}</p>
    </div>
  )

  return (
    <Card className="lg:sticky lg:top-6">
      <CardHeader>
        <CardTitle>Your test</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            if (!problem && !loading) onSubmit()
          }}
        >
          {sliderField("baseline_cr", "Baseline conversion rate", "Your conversion rate today.", 1, 99, 0.1)}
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
                problem ? "Relative to the baseline." : `Most changes land between ${(baseline_cr - spread).toFixed(1)}% and ${(baseline_cr + spread).toFixed(1)}%. Up and down are equally likely.`,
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
          <div className="grid grid-cols-2 gap-x-3 gap-y-5">
            {smallField("total_traffic", "Daily visitors", "All who could join.")}
            {smallField("test_share", "Share in test, %", "Of those visitors.")}
            {smallField("variants", "Variants", "Including control.")}
            <div className="grid content-start gap-2">
              <Label htmlFor="start_date">Start date</Label>
              <Input
                id="start_date"
                type="date"
                value={inputs.start_date}
                onChange={(event) => onChange({ ...inputs, start_date: event.target.value })}
              />
            </div>
            {!problem && (
              <p className="col-span-2 text-xs text-muted-foreground">
                Each variant gets about {Math.round(visitorsPerVariant(inputs)).toLocaleString("en-GB")} visitors a day.
              </p>
            )}
            {smallField("max_weeks", "Longest wait, weeks", "Updates results at once.")}
            {smallField("min_days", "Minimum run, days", "14 covers two full weeks.")}
          </div>
          <Accordion type="single" collapsible>
            <AccordionItem value="advanced">
              <AccordionTrigger className="py-0">Advanced</AccordionTrigger>
              <AccordionContent className="pt-5 pb-0">
                {sliderField("certainty", "Certainty needed", "Higher means fewer wrong calls, but a longer wait.", 80, 99, 1)}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <Button type="submit" size="lg" disabled={loading || problem !== null}>
            {loading && <Loader2 className="animate-spin" />}
            {loading ? "Simulating" : "Run simulation"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
