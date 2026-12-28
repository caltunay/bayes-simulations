import datetime
import os

import numpy as np
from flask import Flask, jsonify, request, send_from_directory

from mock_data import create_mock_data, draw_lifts, max_lift
from simulations_flask import (
    HDI_PROB, OUTCOMES, TARGET_CHANCE, THRESHOLD, chance_of_finishing, example_test,
    first_day_reaching, rope_lines, simulate_experiments
)

NUM_SIMS = 1000
NUM_DAYS = 365
CHECKPOINTS = (30, 60, 90, 180, 365)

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
        typical_lift = float(data.get('typical_lift', 20))
        daily_traffic = int(data.get('daily_traffic', 100))
        start_date_str = data.get('start_date', datetime.date.today().isoformat())

        if not 0 < baseline_cr < 100:
            return jsonify({'success': False, 'error': 'Baseline rate must be between 0% and 100%.'}), 400
        largest = max_lift(baseline_cr/100)
        if not 0 < typical_lift/100 <= largest + 1e-9:  # allow for float rounding
            return jsonify({
                'success': False,
                'error': f'Typical change must be above 0% and at most {largest*100:.1f}% for this baseline.'
            }), 400

        start_date = datetime.date.fromisoformat(start_date_str)
        dates = [start_date + datetime.timedelta(days=day) for day in range(NUM_DAYS)]

        # mde is relative to the baseline: 10% on a 10% rate is a margin of 1 point
        margin = baseline_cr/100 * mde/100
        rope_bounds = (-margin, margin)

        experiments = create_mock_data(
            baseline_cr=baseline_cr/100,
            lift=draw_lifts(typical_lift/100, baseline_cr/100, NUM_SIMS),
            daily_sample_size=daily_traffic,
            num_days=NUM_DAYS,
            num_sims=NUM_SIMS
        )
        result = simulate_experiments(experiments, rope_bounds)

        return jsonify({
            'success': True,
            'wait': summarise_wait(experiments, result),
            'example': example_test(result, dates),
            'rope_lines': rope_lines(result),
            'outcomes': {name: int(np.sum(result['outcome'] == name)) for name in OUTCOMES},
            'margin': margin,
            'threshold': THRESHOLD,
            'hdi_prob': HDI_PROB
        })

    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

def summarise_wait(experiments, result):
    """Chance of finishing over time, counting the tests that never finish."""
    chances = chance_of_finishing(result)
    total = sum(chances.values())
    target_day = first_day_reaching(total, TARGET_CHANCE)
    observed = np.mean([observations.cumsum(axis=1) for _, observations in experiments.values()], axis=0)
    return {
        'chances': {name: chance.round(4).tolist() for name, chance in chances.items()},
        'target_chance': TARGET_CHANCE,
        'max_days': len(total),
        'median_day': first_day_reaching(total, .5),
        'target_day': target_day,
        'target_sample_size': round(float(observed[:, target_day - 1].mean())) if target_day else None,
        'chance_by_day': [
            {'day': day, 'chance': float(total[day - 1])} for day in CHECKPOINTS
        ]
    }

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5001))
    app.run(host='0.0.0.0', port=port)
