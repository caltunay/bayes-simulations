import datetime
import os

import numpy as np
from flask import Flask, jsonify, request, send_from_directory

from mock_data import create_mock_data, draw_lifts, max_lift
from simulations_flask import (
    HDI_PROB, MIN_DAYS, TARGET_CHANCE, THRESHOLD, chance_of_finishing, example_test,
    first_day_reaching, rope_lines, simulate_experiments, wrong_calls
)

NUM_SIMS = 1000
NUM_DAYS = 365
TRAFFIC_BOOST = 2
MDE_BOOST = 1.5
SIMS_PER_LIFT = 500
LIFT_STEPS = (-3, -2, -1.5, -1, -.5, 0, .5, 1, 1.5, 2, 3)  # in smallest changes that matter

DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'frontend', 'dist')

# Vite puts a content hash in every asset name, so browsers can keep them for a year
app = Flask(__name__, static_folder=os.path.join(DIST, 'assets'), static_url_path='/assets')
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = datetime.timedelta(days=365)

@app.route('/')
def index():
    return send_from_directory(DIST, 'index.html', max_age=0)

@app.route('/calculate', methods=['POST'])
def calculate():
    try:
        # Get form data
        data = request.get_json()
        baseline_cr = float(data.get('baseline_cr', 10))
        mde = float(data.get('mde', 10))
        lift_known = bool(data.get('lift_known', False))
        # The one true lift if it is known, otherwise the typical size of a change
        lift = float(data.get('lift', 20))
        daily_traffic = float(data.get('daily_traffic', 100))  # per variant
        min_days = int(data.get('min_days', MIN_DAYS))
        threshold = float(data.get('certainty', THRESHOLD*100)) / 100
        start_date_str = data.get('start_date', datetime.date.today().isoformat())

        if not 0 < baseline_cr < 100:
            return jsonify({'success': False, 'error': 'Baseline rate must be between 0% and 100%.'}), 400
        largest = max_lift(baseline_cr/100)
        if lift_known:
            treatment_cr = baseline_cr * (1 + lift/100)
            if not 0 <= treatment_cr <= 100:
                return jsonify({
                    'success': False,
                    'error': f'That lift gives a treatment rate of {treatment_cr:.1f}%. It must be between 0% and 100%.'
                }), 400
        elif not 0 < lift/100 <= largest + 1e-9:  # allow for float rounding
            return jsonify({
                'success': False,
                'error': f'Typical change must be above 0% and at most {largest*100:.1f}% for this baseline.'
            }), 400

        if not daily_traffic >= 1:
            return jsonify({'success': False, 'error': 'Each variant needs at least 1 visitor a day.'}), 400
        if not 1 <= min_days <= NUM_DAYS:
            return jsonify({'success': False, 'error': f'Minimum run must be 1 to {NUM_DAYS} days.'}), 400
        if not .8 <= threshold <= .99:
            return jsonify({'success': False, 'error': 'Certainty must be between 80% and 99%.'}), 400

        start_date = datetime.date.fromisoformat(start_date_str)
        dates = [start_date + datetime.timedelta(days=day) for day in range(NUM_DAYS)]

        # mde is relative to the baseline: 10% on a 10% rate is a margin of 1 point
        margin = baseline_cr/100 * mde/100

        def run(traffic, margin):
            # The same seed gives every scenario the same true lifts, so they compare fairly
            rng = np.random.default_rng(seed)
            lifts = lift/100 if lift_known else draw_lifts(lift/100, baseline_cr/100, NUM_SIMS, rng)
            return run_lifts(lifts, traffic, margin, NUM_SIMS, rng), lifts

        def run_lifts(lifts, traffic, margin, num_sims, rng):
            experiments = create_mock_data(
                baseline_cr=baseline_cr/100, lift=lifts, daily_sample_size=traffic,
                num_days=NUM_DAYS, num_sims=num_sims, rng=rng
            )
            return simulate_experiments(experiments, (-margin, margin), min_days, threshold)

        seed = np.random.SeedSequence().entropy
        result, true_lifts = run(daily_traffic, margin)
        wrong = wrong_calls(result, baseline_cr/100 * true_lifts, margin)
        larger_mde = mde * MDE_BOOST

        by_lift = []
        for true_lift in (step * mde for step in LIFT_STEPS):
            if 0 <= baseline_cr * (1 + true_lift/100) <= 100:
                tests = run_lifts(true_lift/100, daily_traffic, margin, SIMS_PER_LIFT, np.random.default_rng())
                by_lift.append({'lift': true_lift, 'wait': summarise_wait(tests)})

        return jsonify({
            'success': True,
            'wait': summarise_wait(result),
            'more_traffic': {'wait': summarise_wait(run(daily_traffic * TRAFFIC_BOOST, margin)[0])},
            'larger_mde': {'value': larger_mde, 'wait': summarise_wait(run(daily_traffic, margin * MDE_BOOST)[0])},
            'by_lift': by_lift,
            'wrong': {name: share.round(4).tolist() for name, share in wrong.items()},
            'example': example_test(result, dates),
            'rope_lines': rope_lines(result),
            'num_sims': NUM_SIMS,
            'margin': margin,
            'threshold': threshold,
            'hdi_prob': HDI_PROB
        })

    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

def summarise_wait(result):
    """Chance of finishing over time, counting the tests that never finish."""
    chances = chance_of_finishing(result)
    total = sum(chances.values())
    return {
        'chances': {name: chance.round(4).tolist() for name, chance in chances.items()},
        'target_chance': TARGET_CHANCE,
        'max_days': len(total),
        'median_day': first_day_reaching(total, .5),
        'target_day': first_day_reaching(total, TARGET_CHANCE)
    }

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5001))
    app.run(host='0.0.0.0', port=port)
