import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import flask_app
from mock_data import create_mock_data, draw_lifts, max_lift
from simulations_flask import MIN_DAYS, chance_of_finishing, first_day_reaching, simulate_experiments, wrong_calls


class SimulationTest(unittest.TestCase):
    def run_sims(self, lift, margin=.01, traffic=2000, sims=300, days=30, **rules):
        rng = np.random.default_rng(1)
        data = create_mock_data(.1, lift, traffic, num_days=days, num_sims=sims, rng=rng)
        return data, simulate_experiments(data, (-margin, margin), **rules)

    def test_in_rope_matches_direct_draws(self):
        rng = np.random.default_rng(2)
        for baseline, margin, traffic in ((.1, .01, 100), (.01, .005, 100), (.5, .05, 20)):
            data = create_mock_data(baseline, .2, traffic, num_sims=1, rng=rng)
            result = simulate_experiments(data, (-margin, margin))
            for day in (MIN_DAYS, 29):
                control, treatment = (
                    rng.beta(a[0, day], b[0, day], 400_000) for a, b in result['posterior'].values()
                )
                drawn = np.mean(np.abs(treatment - control) < margin)
                self.assertAlmostEqual(result['in_rope'][0, day], drawn, delta=.01)

    def test_outcomes_follow_the_lift(self):
        for lift, expected in ((.4, 'better'), (-.4, 'worse'), (0, 'same')):
            _, result = self.run_sims(lift)
            self.assertGreater(np.mean(result['outcome'] == expected), .9)

    def test_better_and_worse_are_equally_likely(self):
        lifts = draw_lifts(.2, .1, 3000, np.random.default_rng(3))
        _, result = self.run_sims(lifts, traffic=1000, sims=3000, days=60)
        better, worse = (np.mean(result['outcome'] == name) for name in ('better', 'worse'))
        self.assertGreater(better, .2)
        self.assertAlmostEqual(better, worse, delta=.04)

    def test_lifts_keep_rates_possible(self):
        for baseline in (.1, .5, .9):
            limit = max_lift(baseline)
            lifts = draw_lifts(limit, baseline, 5000, np.random.default_rng(4))
            self.assertLessEqual(np.abs(lifts).max(), limit)
            self.assertAlmostEqual(np.mean(lifts > 0), .5, delta=.03)

    def test_little_data_is_not_conclusive(self):
        _, result = self.run_sims(.01, margin=.0001, traffic=100, min_days=16)
        self.assertGreater(np.mean(result['outcome'] == 'inconclusive'), .7)

    def test_no_test_stops_before_the_minimum(self):
        for min_days in (1, 7, 14):
            _, result = self.run_sims(3, min_days=min_days)
            self.assertEqual(result['stop_day'].min(), min_days)

    def test_more_certainty_takes_longer(self):
        waits = [self.run_sims(.2, threshold=threshold)[1]['stop_day'].mean() for threshold in (.8, .95, .99)]
        self.assertEqual(waits, sorted(waits))

    def test_chance_counts_tests_that_never_finish(self):
        _, result = self.run_sims(.1, traffic=100)
        total = sum(chance_of_finishing(result).values())
        self.assertAlmostEqual(total[-1], result['finished'].mean())
        self.assertLess(total[-1], .8)
        self.assertIsNone(first_day_reaching(total, .8))
        self.assertTrue(np.all(np.diff(total) >= -1e-9))

    def test_wrong_calls(self):
        result = {
            'in_rope': np.zeros((6, 3)),
            'stop_day': np.array([1, 2, 2, 3, 3, 3]),
            'outcome': np.array(['better', 'better', 'worse', 'same', 'same', 'inconclusive']),
        }
        # right, near miss, opposite, right, wrong, never finished
        wrong = wrong_calls(result, np.array([.02, .005, .02, .01, .02, .02]), .01)
        for name, tests in (('better', [0, 1, 1]), ('worse', [0, 1, 1]), ('same', [0, 0, 1]), ('opposite', [0, 1, 1])):
            np.testing.assert_allclose(wrong[name], np.array(tests) / 6)

    def test_longer_minimum_and_more_certainty_mean_fewer_wrong_calls(self):
        lifts = draw_lifts(.2, .1, 3000, np.random.default_rng(3))
        rates = []
        for rules in ({}, {'min_days': 21}, {'threshold': .99}):
            _, result = self.run_sims(lifts, traffic=100, sims=3000, **rules)
            wrong = wrong_calls(result, .1 * lifts, .01)
            rates.append(sum(wrong[name][-1] for name in ('better', 'worse', 'same')) / result['finished'].mean())
        self.assertLess(rates[1], rates[0])
        self.assertLess(rates[2], rates[0])

    def test_calculate(self):
        client = flask_app.app.test_client()
        response = client.post('/calculate', json={'baseline_cr': 10, 'lift': 30, 'daily_traffic': 500})
        self.assertEqual(response.status_code, 200)
        wait = response.json['wait']
        self.assertLess(wait['target_day'], flask_app.NUM_DAYS)
        for option in ('more_traffic', 'larger_mde'):
            self.assertLess(response.json[option]['wait']['target_day'], wait['target_day'])
        self.assertEqual(len(response.json['wait']['chances']['better']), flask_app.NUM_DAYS)
        self.assertEqual(len(response.json['rope_lines']), 20)
        for point in response.json['example']['points']:
            self.assertLess(point['low'], point['mean'])
            self.assertLess(point['mean'], point['high'])
        response = client.post('/calculate', json={'baseline_cr': 90, 'lift': 50})
        self.assertEqual(response.status_code, 400)
        for bad in ({'certainty': 50}, {'min_days': 0}, {'daily_traffic': 0}):
            self.assertEqual(client.post('/calculate', json=bad).status_code, 400)

    def test_known_lift(self):
        client = flask_app.app.test_client()
        body = {'lift_known': True, 'lift': 40, 'daily_traffic': 1000}
        response = client.post('/calculate', json=body)
        chances = response.json['wait']['chances']
        self.assertGreater(chances['better'][-1], .95)
        days = {row['lift']: row['wait']['target_day'] or flask_app.NUM_DAYS for row in response.json['by_lift']}
        # Lifts right at the edge of what matters are the slowest to call
        self.assertGreater(days[10], days[30])
        self.assertGreater(days[10], days[0])
        self.assertEqual(client.post('/calculate', json={**body, 'baseline_cr': 90}).status_code, 400)


if __name__ == '__main__':
    unittest.main()
