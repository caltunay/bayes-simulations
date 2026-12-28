import base64
import io

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

NUM_DRAWS = 50_000
HDI_PROB = 0.94
MIN_DAYS = 15


def hdi(samples, prob=HDI_PROB):
    """Shortest interval that holds `prob` of the samples."""
    ordered = np.sort(samples)
    window = int(np.floor(prob * len(ordered)))
    widths = ordered[window:] - ordered[:len(ordered) - window]
    start = int(np.argmin(widths))
    return ordered[start], ordered[start + window]


def classify(difference, rope_bounds, threshold=.95):
    """
    Name the result, if 95% of the posterior agrees on one.

    A low share in ROPE is not enough to call a difference. With little data the
    posterior is wide and most of it falls outside ROPE on both sides.
    """
    if np.mean(difference > rope_bounds[1]) >= threshold:
        return 'better'
    if np.mean(difference < rope_bounds[0]) >= threshold:
        return 'worse'
    if np.mean((difference > rope_bounds[0]) & (difference < rope_bounds[1])) >= threshold:
        return 'same'
    return 'inconclusive'


def plot_difference(fig, ax, difference, interval, rope_bounds, date):
    """Draw one day's posterior difference and return it as a base64 PNG."""
    ax.clear()
    ax.hist(difference, bins=60, histtype='stepfilled', color='#7594f5', alpha=.6)
    ax.axvspan(*rope_bounds, color='green', alpha=.12, label='ROPE')
    ax.axvline(0, color='darkorange', linewidth=1, label='No difference')
    ax.plot(interval, (0, 0), color='black', linewidth=4, label=f'{HDI_PROB:.0%} HDI')

    in_rope = np.mean((difference > rope_bounds[0]) & (difference < rope_bounds[1]))
    ax.set_title(
        f'Posterior Difference on {date:%Y-%m-%d} (mean {difference.mean():.4f}, {in_rope:.1%} in ROPE)',
        fontsize=6
    )
    ax.set_yticks([])
    ax.tick_params(axis='x', labelsize=5)
    ax.legend(fontsize=5, loc='upper right', frameon=False)

    buffer = io.BytesIO()
    fig.savefig(buffer, format='png', dpi=100)
    return base64.b64encode(buffer.getvalue()).decode()


def simulate_experiment(g, date_col='date', group_col='group', rope_bounds=(-0.02, 0.02), rng=None):
    """
    Update the posterior day by day and stop once the result is conclusive.

    A Beta(1, 1) prior with binomial data gives an exact Beta posterior:
    Beta(1 + conversions, 1 + non-conversions). No MCMC is needed. The difference
    between the two groups is summarised with independent draws from each posterior.
    """
    rng = np.random.default_rng() if rng is None else rng

    # running [conversions, observations] per group
    totals = {'control': np.zeros(2), 'treatment': np.zeros(2)}
    log = []
    daily_plots = []

    fig, ax = plt.subplots(figsize=(4, 2))
    fig.subplots_adjust(left=.04, right=.96, bottom=.12, top=.88)

    for i, date in enumerate(sorted(g[date_col].unique())):
        day = g[g[date_col] == date].set_index(group_col)
        if not {'control', 'treatment'} <= set(day.index):
            continue

        samples = {}
        for group, total in totals.items():
            total += day.loc[group, ['conversion', 'observation']].to_numpy(dtype=float)
            conversions, observations = total
            # totals already include every earlier day, so the prior stays Beta(1, 1)
            samples[group] = rng.beta(1 + conversions, 1 + observations - conversions, NUM_DRAWS)

        control, treatment = samples['control'], samples['treatment']
        difference = treatment - control
        in_rope_percentage = np.mean((difference > rope_bounds[0]) & (difference < rope_bounds[1]))
        hdi_control, hdi_treatment, hdi_difference = hdi(control), hdi(treatment), hdi(difference)

        log.append({
            'date': date,
            'mean_sample_size': day['observation'].mean(),
            'posterior_mean_control': control.mean(),
            'posterior_mean_treatment': treatment.mean(),
            'posterior_mean_difference': difference.mean(),
            'hdi_94_lower_control': hdi_control[0],
            'hdi_94_upper_control': hdi_control[1],
            'hdi_94_lower_treatment': hdi_treatment[0],
            'hdi_94_upper_treatment': hdi_treatment[1],
            'hdi_94_lower_difference': hdi_difference[0],
            'hdi_94_upper_difference': hdi_difference[1],
            'probability_treatment_better': np.mean(difference > 0),
            'in_rope_percentage': in_rope_percentage,
            'expected_loss_A': np.maximum(difference, 0).mean(),
            'expected_loss_B': np.maximum(-difference, 0).mean(),
        })

        daily_plots.append({
            'date': f'{date:%Y-%m-%d}',
            'day': i + 1,
            'plot': plot_difference(fig, ax, difference, hdi_difference, rope_bounds, date)
        })

        outcome = classify(difference, rope_bounds)
        if i >= MIN_DAYS and outcome != 'inconclusive':
            break

    plt.close(fig)

    log_df = pd.DataFrame(log)
    log_df['total_sample_size'] = log_df['mean_sample_size'].cumsum()
    log_df.attrs['daily_plots'] = daily_plots
    log_df.attrs['outcome'] = outcome
    return log_df
