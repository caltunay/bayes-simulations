import numpy as np


def draw_lifts(typical_lift, baseline_cr, num_sims, rng=None):
    """
    Draw a true relative lift for each simulated test: normal, centred on 0, with typical_lift as its SD.

    Lifts that would push a rate below 0% or above 100% are drawn again. The limit is the
    same on both sides, so better and worse stay equally likely.
    """
    rng = np.random.default_rng() if rng is None else rng
    limit = max_lift(baseline_cr)
    lifts = rng.normal(0, typical_lift, num_sims)
    while (outside := np.abs(lifts) > limit).any():
        lifts[outside] = rng.normal(0, typical_lift, outside.sum())
    return lifts


def max_lift(baseline_cr):
    """Largest relative change that keeps the rate between 0% and 100% in both directions."""
    return min(1, (1 - baseline_cr) / baseline_cr)


def create_mock_data(baseline_cr=.1, lift=.2, daily_sample_size=100, num_days=30, noise_level=5,
                     num_sims=1, rng=None):
    """
    Simulate daily traffic and conversions for both groups.

    lift is relative: .2 turns a 10% rate into 12%. Pass one number, or one per simulation.
    Returns {group: (conversions, observations)}, each an array of shape (num_sims, num_days).
    """
    rng = np.random.default_rng() if rng is None else rng
    rates = {'control': baseline_cr, 'treatment': baseline_cr * (1 + np.reshape(lift, (-1, 1)))}
    data = {}
    for group, rate in rates.items():
        noisy_traffic = rng.normal(daily_sample_size, noise_level, (num_sims, num_days))
        observations = np.maximum(1, np.rint(noisy_traffic)).astype(int)
        data[group] = (rng.binomial(observations, rate), observations)
    return data
