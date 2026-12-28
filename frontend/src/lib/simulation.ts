export type Outcome = "better" | "worse" | "same" | "inconclusive"
export type Finish = Exclude<Outcome, "inconclusive">

export const FINISHES: Finish[] = ["better", "worse", "same"]

export const OUTCOME_LABELS: Record<Outcome, string> = {
  better: "Treatment is better",
  worse: "Treatment is worse",
  same: "No real difference",
  inconclusive: "Not conclusive in a year",
}

export type Inputs = {
  baseline_cr: number
  mde: number
  expected_lift: number
  daily_traffic: number
  start_date: string
}

export type Simulation = {
  wait: {
    chances: Record<Finish, number[]>
    chance_by_day: { day: number; chance: number }[]
    max_days: number
    median_day: number | null
    target_chance: number
    target_day: number | null
    target_sample_size: number | null
  }
  example: {
    outcome: Outcome
    points: { day: number; date: string; mean: number; low: number; high: number; in_rope: number }[]
  }
  rope_lines: { outcome: Outcome; in_rope: number[] }[]
  outcomes: Record<Outcome, number>
  margin: number
  threshold: number
  hdi_prob: number
}

/** The first problem with the inputs, or null when they can be simulated. */
export function findProblem(inputs: Inputs): string | null {
  const { baseline_cr, mde, expected_lift, daily_traffic, start_date } = inputs
  if (!(baseline_cr > 0 && baseline_cr < 100)) return "Baseline rate must be between 0% and 100%."
  if (!(mde > 0)) return "Smallest change that matters must be above 0%."
  if (Number.isNaN(expected_lift)) return "Enter an expected lift."
  const treatment = treatmentRate(inputs)
  if (treatment < 0 || treatment > 100) {
    return `That lift gives a treatment rate of ${treatment.toFixed(1)}%. It must be between 0% and 100%.`
  }
  if (!(Number.isInteger(daily_traffic) && daily_traffic >= 1)) return "Daily visitors must be a whole number, 1 or more."
  if (!start_date) return "Pick a start date."
  return null
}

export function treatmentRate({ baseline_cr, expected_lift }: Pick<Inputs, "baseline_cr" | "expected_lift">) {
  return baseline_cr * (1 + expected_lift / 100)
}

export async function simulate(inputs: Inputs): Promise<Simulation> {
  const response = await fetch("/calculate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(inputs),
  }).catch(() => {
    throw new Error("Could not reach the server. Check your connection and try again.")
  })
  const data = await response.json().catch(() => null)
  if (!data?.success) throw new Error(data?.error ?? "The simulation failed. Try again.")
  return data
}

/** Whole percent, but never rounds a real share to 0% or 100%. */
export function percent(share: number) {
  if (share > 0 && share < 0.005) return "<1%"
  if (share < 1 && share >= 0.995) return ">99%"
  return `${Math.round(share * 100)}%`
}

/** Difference between two rates, in percentage points. */
export function points(difference: number, digits = 1) {
  const value = (difference * 100).toFixed(digits)
  return `${Number(value) > 0 ? "+" : ""}${value} pts`
}

/** The date of a test day. Day 1 is the start date. */
export function dateOfDay(start: string, day: number) {
  const date = new Date(`${start}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + day - 1)
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
}
