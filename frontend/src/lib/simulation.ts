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
  lift_known: boolean
  expected_lift: number // used when the lift is known
  typical_lift: number // used when it is not
  total_traffic: number
  test_share: number
  variants: number
  min_days: number
  certainty: number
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
  more_traffic: { wait: Wait }
  larger_mde: { value: number; wait: Wait }
  by_lift: { lift: number; wait: Wait }[]
  example: {
    outcome: Outcome
    points: { day: number; date: string; mean: number; low: number; high: number; in_rope: number }[]
  }
  rope_lines: { outcome: Outcome; in_rope: number[] }[]
  /** Share of all tests that ended with a false result, by day. */
  wrong: Record<Finish | "opposite", number[]>
  num_sims: number
  margin: number
  threshold: number
  hdi_prob: number
}

/** The first problem with the inputs, or null when they can be simulated. */
export function findProblem(inputs: Inputs): string | null {
  const { baseline_cr, mde, lift_known, expected_lift, typical_lift, total_traffic, test_share, variants, min_days, certainty, start_date, max_weeks } = inputs
  if (!(baseline_cr > 0 && baseline_cr < 100)) return "Baseline rate must be between 0% and 100%."
  if (!(mde > 0)) return "Smallest change that matters must be above 0%."
  if (lift_known) {
    if (Number.isNaN(expected_lift)) return "Enter the lift you want to detect."
    const treatment = treatmentRate(inputs)
    if (treatment < 0 || treatment > 100) {
      return `That lift gives a treatment rate of ${treatment.toFixed(1)}%. It must be between 0% and 100%.`
    }
  } else {
    if (!(typical_lift > 0)) return "Typical change must be above 0%."
    // The rate has to stay between 0% and 100% in both directions
    const largest = Math.min(100, (100 * (100 - baseline_cr)) / baseline_cr)
    if (typical_lift > largest) return `Typical change can be at most ${Math.floor(largest * 10) / 10}% for this baseline.`
  }
  if (!(total_traffic > 0)) return "Daily visitors must be above 0."
  if (!(test_share > 0 && test_share <= 100)) return "Share in the test must be above 0% and at most 100%."
  if (!(Number.isInteger(variants) && variants >= 2 && variants <= 10)) return "Variants must be a whole number, from 2 to 10."
  if (visitorsPerVariant(inputs) < 1) return "Each variant needs at least 1 visitor a day."
  if (!isValidWait(max_weeks)) return "Longest wait must be a whole number of weeks, from 1 to 52."
  if (!(Number.isInteger(min_days) && min_days >= 1)) return "Minimum run must be a whole number of days, 1 or more."
  if (min_days > max_weeks * 7) return "Minimum run is longer than the longest wait."
  if (!(certainty >= 80 && certainty <= 99)) return "Certainty must be between 80% and 99%."
  if (!start_date) return "Pick a start date."
  return null
}

export function treatmentRate({ baseline_cr, expected_lift }: Inputs) {
  return baseline_cr * (1 + expected_lift / 100)
}

/** A relative lift with its sign, such as +20%. */
export function signedPercent(lift: number) {
  return `${lift > 0 ? "+" : ""}${Number(lift.toFixed(1))}%`
}

/** Visitors each variant gets per day. Traffic is split evenly. */
export function visitorsPerVariant({ total_traffic, test_share, variants }: Inputs) {
  return (total_traffic * test_share) / 100 / variants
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

/** Of the results given by a day, the share that is false. Null when there are no results yet. */
export function wrongByDay({ wait, wrong }: Simulation, day: number) {
  const ended = sharesByDay(wait, day)
  const rate = (part: number, whole: number) => (whole > 0 ? part / whole : null)
  const at = (name: Finish | "opposite") => wrong[name][day - 1]
  return {
    better: rate(at("better"), ended.better),
    worse: rate(at("worse"), ended.worse),
    same: rate(at("same"), ended.same),
    total: rate(at("better") + at("worse") + at("same"), ended.total),
    opposite: rate(at("opposite"), ended.total),
  }
}

export function weeksLabel(weeks: number) {
  return weeks === 1 ? "1 week" : `${weeks} weeks`
}

/** Everything the server needs. The longest wait only changes how results are shown. */
export function simulationKey(inputs: Inputs) {
  const { baseline_cr, lift_known, expected_lift, typical_lift, mde, min_days, certainty, start_date } = inputs
  return JSON.stringify({
    baseline_cr, mde, min_days, certainty, start_date, lift_known,
    lift: lift_known ? expected_lift : typical_lift,
    daily_traffic: visitorsPerVariant(inputs),
  })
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
