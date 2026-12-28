import numpy as np


def create_mock_data(baseline_cr=.1, expected_lift=.2, daily_sample_size=100, num_days=30, noise_level=5,
                     num_sims=1, rng=None):
    """
    Simulate daily traffic and conversions for both groups.

    expected_lift is relative: .2 turns a 10% rate into 12%.
    Returns {group: (conversions, observations)}, each an array of shape (num_sims, num_days).
    """
    rng = np.random.default_rng() if rng is None else rng
    rates = {'control': baseline_cr, 'treatment': baseline_cr * (1 + expected_lift)}
    data = {}
    for group, rate in rates.items():
        noisy_traffic = rng.normal(daily_sample_size, noise_level, (num_sims, num_days))
        observations = np.maximum(1, np.rint(noisy_traffic)).astype(int)
        data[group] = (rng.binomial(observations, rate), observations)
    return data
