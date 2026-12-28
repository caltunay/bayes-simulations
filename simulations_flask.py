import base64
import io
import math

import matplotlib.pyplot as plt
import numpy as np

NUM_DRAWS = 50_000
HDI_PROB = 0.94
MIN_DAYS = 15
THRESHOLD = .95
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
    for day in range(result['stop_day'][sim]):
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
            'day': day + 1,
            'plot': figure_to_base64(fig, dpi=100)
        })
    plt.close(fig)
    return plots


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
