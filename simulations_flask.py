import math

import numpy as np

NUM_DRAWS = 20_000
HDI_PROB = 0.94
MIN_DAYS = 14
THRESHOLD = .95
MAX_EXAMPLE_POINTS = 60
MAX_ROPE_LINES = 20
TARGET_CHANCE = .8
OUTCOMES = ('better', 'worse', 'same', 'inconclusive')

_erf = np.frompyfunc(math.erf, 1, 1)


def beta_cumulants(a, b):
    """Mean, variance and third cumulant of Beta(a, b)."""
    n = a + b
    mean = a / n
    variance = a * b / (n**2 * (n + 1))
    third = 2 * a * b * (b - a) / (n**3 * (n + 1) * (n + 2))
    return mean, variance, third


def difference_cdf(x, mean, variance, third):
    """P(difference < x): normal, corrected for skew (first Edgeworth term)."""
    sd = np.sqrt(variance)
    z = (x - mean) / sd
    normal_cdf = .5 * (1 + _erf(z / math.sqrt(2)).astype(float))
    density = np.exp(-z**2 / 2) / math.sqrt(2 * math.pi)
    return np.clip(normal_cdf - third / (6 * sd**3) * (z**2 - 1) * density, 0, 1)


def simulate_experiments(data, rope_bounds, min_days=MIN_DAYS, threshold=THRESHOLD):
    """
    Update every simulated test day by day and find where each one stops.

    A Beta(1, 1) prior with binomial data gives an exact Beta posterior:
    Beta(1 + conversions, 1 + non-conversions). No MCMC is needed.
    No test stops before day min_days. A result needs `threshold` of the posterior to agree.
    Returns arrays with one row per simulation. stop_day counts from 1.
    """
    posterior = {}
    for group, (conversions, observations) in data.items():
        converted = conversions.cumsum(axis=1)
        observed = observations.cumsum(axis=1)
        # floats, because the cumulants need powers that overflow int64
        posterior[group] = (1. + converted, 1. + observed - converted)

    mean_c, var_c, third_c = beta_cumulants(*posterior['control'])
    mean_t, var_t, third_t = beta_cumulants(*posterior['treatment'])
    shape = (mean_t - mean_c, var_c + var_t, third_t - third_c)
    worse = difference_cdf(rope_bounds[0], *shape)
    better = 1 - difference_cdf(rope_bounds[1], *shape)
    in_rope = 1 - worse - better

    # A low share in ROPE is not enough to call a difference. With little data the
    # posterior is wide and most of it falls outside ROPE on both sides.
    conclusive = np.maximum(np.maximum(better, worse), in_rope) >= threshold
    conclusive[:, :min_days - 1] = False
    finished = conclusive.any(axis=1)
    num_sims, num_days = in_rope.shape
    stop_day = np.where(finished, conclusive.argmax(axis=1) + 1, num_days)

    last = (np.arange(num_sims), stop_day - 1)
    outcome = np.select(
        [~finished, in_rope[last] >= threshold, better[last] >= threshold],
        ['inconclusive', 'same', 'better'],
        default='worse'
    )
    return {
        'posterior': posterior,
        'in_rope': in_rope,
        'finished': finished,
        'stop_day': stop_day,
        'outcome': outcome,
    }


def hdi(samples, prob=HDI_PROB):
    """Shortest interval that holds `prob` of the samples."""
    ordered = np.sort(samples)
    window = int(np.floor(prob * len(ordered)))
    widths = ordered[window:] - ordered[:len(ordered) - window]
    start = int(np.argmin(widths))
    return ordered[start], ordered[start + window]


def example_test(result, dates, sim=0, rng=None):
    """Posterior difference over time for one simulated test, on evenly spaced days."""
    rng = np.random.default_rng() if rng is None else rng
    stop_day = result['stop_day'][sim]
    days = np.unique(np.linspace(0, stop_day - 1, min(stop_day, MAX_EXAMPLE_POINTS)).round().astype(int))
    points = []
    for day in days:
        control, treatment = (
            rng.beta(a[sim, day], b[sim, day], NUM_DRAWS)
            for a, b in (result['posterior']['control'], result['posterior']['treatment'])
        )
        difference = treatment - control
        low, high = hdi(difference)
        points.append({
            'day': int(day) + 1,
            'date': dates[day].isoformat(),
            'mean': float(difference.mean()),
            'low': float(low),
            'high': float(high),
            'in_rope': float(result['in_rope'][sim, day])
        })
    return {'outcome': str(result['outcome'][sim]), 'points': points}


def rope_lines(result):
    """Share in ROPE by day for a few simulated tests, each up to the day it stopped."""
    return [
        {'outcome': str(outcome), 'in_rope': in_rope[:stop_day].round(4).tolist()}
        for in_rope, stop_day, outcome in zip(
            result['in_rope'][:MAX_ROPE_LINES], result['stop_day'], result['outcome']
        )
    ]


def chance_of_finishing(result):
    """Share of simulated tests that ended by each day, split by how they ended."""
    num_sims, num_days = result['in_rope'].shape
    return {
        name: np.bincount(result['stop_day'][result['outcome'] == name] - 1, minlength=num_days).cumsum() / num_sims
        for name in OUTCOMES if name != 'inconclusive'
    }


def wrong_calls(result, true_difference, margin):
    """
    Share of simulated tests that ended by each day with a result that is not true, split by result.

    "Better" is true only if the real difference is above the margin, "worse" only if it is
    below the negative margin, and "same" only if it is inside. "opposite" counts the worst
    mistakes: better when the treatment is really worse than control, or the reverse.
    """
    num_sims, num_days = result['in_rope'].shape
    difference = np.broadcast_to(true_difference, num_sims)
    outcome = result['outcome']
    edge = margin + 1e-12  # a difference of exactly the margin counts as the same
    wrong = {
        'better': (outcome == 'better') & (difference <= edge),
        'worse': (outcome == 'worse') & (difference >= -edge),
        'same': (outcome == 'same') & (np.abs(difference) > edge),
        'opposite': ((outcome == 'better') & (difference < 0)) | ((outcome == 'worse') & (difference > 0)),
    }
    return {
        name: np.bincount(result['stop_day'][tests] - 1, minlength=num_days).cumsum() / num_sims
        for name, tests in wrong.items()
    }


def first_day_reaching(total, chance):
    """First day (from 1) on which `total` reaches `chance`, or None."""
    reached = total >= chance
    return int(reached.argmax()) + 1 if reached.any() else None
