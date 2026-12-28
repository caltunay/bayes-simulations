export type Outcome = "better" | "worse" | "same" | "inconclusive"
export type Finish = Exclude<Outcome, "inconclusive">

export const FINISHES: Finish[] = ["better", "worse", "same"]

export const OUTCOME_LABELS: Record<Outcome, string> = {
  better: "Treatment is better",
  worse: "Treatment is worse",
  same: "No real difference",
  inconclusive: "No clear result",
}

export type Inputs = {
  baseline_cr: number
  mde: number
  typical_lift: number
  daily_traffic: number
  start_date: string
  max_weeks: number
}

export type Wait = {
  chances: Record<Finish, number[]>
  max_days: number
  median_day: number | null
  target_chance: number
  target_day: number | null
}

export type Simulation = {
  wait: Wait
  more_traffic: { value: number; wait: Wait }
  larger_mde: { value: number; wait: Wait }
  example: {
    outcome: Outcome
    points: { day: number; date: string; mean: number; low: number; high: number; in_rope: number }[]
  }
  rope_lines: { outcome: Outcome; in_rope: number[] }[]
  num_sims: number
  margin: number
  threshold: number
  hdi_prob: number
}

/** The first problem with the inputs, or null when they can be simulated. */
export function findProblem(inputs: Inputs): string | null {
  const { baseline_cr, mde, typical_lift, daily_traffic, start_date, max_weeks } = inputs
  if (!(baseline_cr > 0 && baseline_cr < 100)) return "Baseline rate must be between 0% and 100%."
  if (!(mde > 0)) return "Smallest change that matters must be above 0%."
  if (!(typical_lift > 0)) return "Typical change must be above 0%."
  // The rate has to stay between 0% and 100% in both directions
  const largest = Math.min(100, (100 * (100 - baseline_cr)) / baseline_cr)
  if (typical_lift > largest) return `Typical change can be at most ${Math.floor(largest * 10) / 10}% for this baseline.`
  if (!(Number.isInteger(daily_traffic) && daily_traffic >= 1)) return "Daily visitors must be a whole number, 1 or more."
  if (!isValidWait(max_weeks)) return "Longest wait must be a whole number of weeks, from 1 to 52."
  if (!start_date) return "Pick a start date."
  return null
}

export function isValidWait(weeks: number) {
  return Number.isInteger(weeks) && weeks >= 1 && weeks <= 52
}

/** Share of simulated tests that ended by a day, in total and by how they ended. */
export function sharesByDay({ chances }: Wait, day: number) {
  const better = chances.better[day - 1]
  const worse = chances.worse[day - 1]
  const same = chances.same[day - 1]
  const total = better + worse + same
  return { better, worse, same, total, inconclusive: Math.max(0, 1 - total) }
}

export function weeksLabel(weeks: number) {
  return weeks === 1 ? "1 week" : `${weeks} weeks`
}

/** Everything the server needs. The longest wait only changes how results are shown. */
export function simulationKey({ max_weeks: _, ...rest }: Inputs) {
  return JSON.stringify(rest)
}

export async function simulate(inputs: Inputs): Promise<Simulation> {
  const response = await fetch("/calculate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: simulationKey(inputs),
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
