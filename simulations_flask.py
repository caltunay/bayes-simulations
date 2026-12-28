import base64
import io
import math

import matplotlib.pyplot as plt
import numpy as np

NUM_DRAWS = 50_000
HDI_PROB = 0.94
MIN_DAYS = 15
THRESHOLD = .95
MAX_DAILY_CHARTS = 12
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


def simulate_experiments(data, rope_bounds):
    """
    Update every simulated test day by day and find where each one stops.

    A Beta(1, 1) prior with binomial data gives an exact Beta posterior:
    Beta(1 + conversions, 1 + non-conversions). No MCMC is needed.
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
    conclusive = np.maximum(np.maximum(better, worse), in_rope) >= THRESHOLD
    conclusive[:, :MIN_DAYS] = False
    finished = conclusive.any(axis=1)
    num_sims, num_days = in_rope.shape
    stop_day = np.where(finished, conclusive.argmax(axis=1) + 1, num_days)

    last = (np.arange(num_sims), stop_day - 1)
    outcome = np.select(
        [~finished, in_rope[last] >= THRESHOLD, better[last] >= THRESHOLD],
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


def figure_to_base64(fig, **kwargs):
    buffer = io.BytesIO()
    fig.savefig(buffer, format='png', **kwargs)
    return base64.b64encode(buffer.getvalue()).decode()


def plot_daily_differences(result, rope_bounds, dates, sim=0, rng=None):
    """Draw the posterior difference for each day of one simulated test."""
    rng = np.random.default_rng() if rng is None else rng
    fig, ax = plt.subplots(figsize=(4, 2))
    fig.subplots_adjust(left=.04, right=.96, bottom=.12, top=.88)
    plots = []
    stop_day = result['stop_day'][sim]
    days = np.unique(np.linspace(0, stop_day - 1, min(stop_day, MAX_DAILY_CHARTS)).round().astype(int))
    for day in days:
        control, treatment = (
            rng.beta(a[sim, day], b[sim, day], NUM_DRAWS)
            for a, b in (result['posterior']['control'], result['posterior']['treatment'])
        )
        difference = treatment - control

        ax.clear()
        ax.hist(difference, bins=60, histtype='stepfilled', color='#7594f5', alpha=.6)
        ax.axvspan(*rope_bounds, color='green', alpha=.12, label='ROPE')
        ax.axvline(0, color='darkorange', linewidth=1, label='No difference')
        ax.plot(hdi(difference), (0, 0), color='black', linewidth=4, label=f'{HDI_PROB:.0%} HDI')
        ax.set_title(
            f'Posterior Difference on {dates[day]:%Y-%m-%d} '
            f'(mean {difference.mean():.4f}, {result["in_rope"][sim, day]:.1%} in ROPE)',
            fontsize=6
        )
        ax.set_yticks([])
        ax.tick_params(axis='x', labelsize=5)
        ax.legend(fontsize=5, loc='upper right', frameon=False)
        plots.append({
            'date': f'{dates[day]:%Y-%m-%d}',
            'day': int(day) + 1,
            'plot': figure_to_base64(fig, dpi=100)
        })
    plt.close(fig)
    return plots


def chance_of_finishing(result):
    """Share of simulated tests that ended by each day, split by how they ended."""
    num_sims, num_days = result['in_rope'].shape
    return {
        name: np.bincount(result['stop_day'][result['outcome'] == name] - 1, minlength=num_days).cumsum() / num_sims
        for name in OUTCOMES if name != 'inconclusive'
    }


def first_day_reaching(total, chance):
    """First day (from 1) on which `total` reaches `chance`, or None."""
    reached = total >= chance
    return int(reached.argmax()) + 1 if reached.any() else None


def plot_chance(chances, target_day):
    """Draw the chance of a conclusive result by each day."""
    names = {'better': ('Better', '#2e9e6b'), 'worse': ('Worse', '#d1495b'), 'same': ('No real difference', '#7594f5')}
    total = sum(chances.values())
    # stop the axis a little after the curve flattens out
    end = min(len(total), max(30, int(1.1 * (np.argmax(total >= min(total[-1], .99)) + 1))))
    days = np.arange(1, end + 1)

    fig, ax = plt.subplots(figsize=(12, 6), layout='constrained')
    ax.stackplot(
        days, *(chances[name][:end] for name in names),
        labels=[label for label, _ in names.values()], colors=[color for _, color in names.values()], alpha=.75
    )
    ax.axhline(TARGET_CHANCE, color='black', linestyle=':', linewidth=1.5)
    if target_day:
        ax.axvline(target_day, color='black', linestyle=':', linewidth=1.5)
        ax.annotate(f'{TARGET_CHANCE:.0%} by day {target_day}', (target_day, TARGET_CHANCE),
                    xytext=(6, 6), textcoords='offset points', fontweight='bold')
    ax.set_xlim(1, end)
    ax.set_ylim(0, 1)
    ax.yaxis.set_major_formatter('{x:.0%}')
    ax.set_xlabel('Day')
    ax.set_title('Chance of a conclusive result by each day')
    ax.legend(loc='upper left')
    image = figure_to_base64(fig, dpi=110)
    plt.close(fig)
    return image


def plot_rope(result, max_lines=20):
    """Draw how the share in ROPE moves over time for a few simulated tests."""
    fig, ax = plt.subplots(figsize=(12, 6), layout='constrained')
    for in_rope, stop_day in zip(result['in_rope'][:max_lines], result['stop_day']):
        ax.plot(np.arange(1, stop_day + 1), in_rope[:stop_day], marker='s', markersize=3, linestyle='--', linewidth=1)
    ax.axhline(THRESHOLD, color='darkred', linestyle=':', linewidth=1.5, label=f'No real difference ({THRESHOLD:.0%})')
    ax.set_title(f'Share of the posterior in ROPE, first {min(max_lines, len(result["in_rope"]))} simulated tests')
    ax.set_xlabel('Day')
    ax.set_ylabel('In ROPE')
    ax.legend(loc='upper left')
    image = figure_to_base64(fig, dpi=110)
    plt.close(fig)
    return image
