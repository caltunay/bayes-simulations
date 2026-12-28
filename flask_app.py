import datetime
import os

import matplotlib
matplotlib.use('Agg')  # Use non-interactive backend
import numpy as np
from flask import Flask, render_template, request, jsonify

from mock_data import create_mock_data
from simulations_flask import OUTCOMES, plot_daily_differences, plot_rope, simulate_experiments

NUM_SIMS = 1000
NUM_DAYS = 30

app = Flask(__name__)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/calculate', methods=['POST'])
def calculate():
    try:
        # Get form data
        data = request.get_json()
        baseline_cr = float(data.get('baseline_cr', 10))
        mde = float(data.get('mde', 10))
        expected_lift = float(data.get('expected_lift', 20))
        daily_traffic = int(data.get('daily_traffic', 100))
        start_date_str = data.get('start_date', datetime.date.today().isoformat())

        treatment_cr = baseline_cr * (1 + expected_lift/100)
        if not 0 <= treatment_cr <= 100:
            return jsonify({
                'success': False,
                'error': f'Expected lift gives a treatment rate of {treatment_cr:.1f}%. It must be between 0% and 100%.'
            }), 400

        start_date = datetime.date.fromisoformat(start_date_str)
        dates = [start_date + datetime.timedelta(days=day) for day in range(NUM_DAYS)]

        # mde is relative to the baseline: 10% on a 10% rate is a margin of 1 point
        margin = baseline_cr/100 * mde/100
        rope_bounds = (-margin, margin)

        experiments = create_mock_data(
            baseline_cr=baseline_cr/100,
            expected_lift=expected_lift/100,
            daily_sample_size=daily_traffic,
            num_days=NUM_DAYS,
            num_sims=NUM_SIMS
        )
        result = simulate_experiments(experiments, rope_bounds)

        return jsonify({
            'success': True,
            'plot_data': {'plot_image': plot_rope(result), **average_wait(experiments, result)},
            'daily_plots': plot_daily_differences(result, rope_bounds, dates),
            'outcomes': {name: int(np.sum(result['outcome'] == name)) for name in OUTCOMES},
            'message': 'Calculation completed!'
        })

    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

def average_wait(experiments, result):
    """Average days and sample size per variant, for the tests that finished."""
    finished = result['finished']
    if not finished.any():
        return {
            'avg_sample_size': 'No experiment reached a conclusive result within the given parameters.',
            'avg_num_days': 'N/A'
        }
    observed = np.mean([observations.cumsum(axis=1) for _, observations in experiments.values()], axis=0)
    stop_day = result['stop_day'][finished]
    return {
        'avg_sample_size': round(float(observed[finished, stop_day - 1].mean())),
        'avg_num_days': round(float(stop_day.mean()), 1)
    }

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5001))
    app.run(host='0.0.0.0', port=port)
