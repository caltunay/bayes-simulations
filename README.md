# Bayesian A/B Test Sample Size Simulation

This is a Bayesian A/B test sample size simulation to help you understand how long it takes to reach a conclusive experiment.

App running at: https://bayes-simulations-production.up.railway.app

### Input Parameters
- **Control/Variant A Conversion Rate**: Enter the baseline conversion rate for the control group or variant A.
- **Smallest Change That Matters**: Enter the smallest relative change you care about. 10% on a 10% baseline means 9% to 11% counts as the same.
- **Lift Known or Unknown**: Pick "known" for a classic power analysis, and enter the lift you want to detect. Pick "unknown" if you can't assume a winner.
- **Typical Change** (lift unknown): Enter how big a change usually is, up or down. 20% on a 10% baseline means about two in three changes land between 8% and 12%.
- **Daily Visitors**: Enter everyone who could join the test each day.
- **Share in Test**: Enter the share of those visitors who join the test.
- **Variants**: Enter how many versions you test, including control. Visitors are split evenly, and each variant is compared with control on its own.
- **Minimum Run**: Enter the fewest days the test must run. The default is 14, which covers two full weeks.
- **Certainty Needed** (Advanced): Enter how sure the test must be before it ends. The default is 95%.
- **Longest Wait**: Enter how many weeks you can wait, from 1 to 52.
- **Experiment Start Date**: Enter the start date of your experiment.

### Simulation Details
If the lift is known, every simulated test has that true lift. If not, each one gets its own true change, drawn from a normal distribution centred on zero, so better and worse are equally likely. The typical change is its standard deviation, and it affects the wait. The simulation will run 1,000 simulations of up to a year each, but each one will stop early if conclusive results are found. However, it will always run for at least your minimum run time.

The main result is the chance of a clear result within your longest wait. The page also shows the wait for an 80% chance, and how more visitors or a larger smallest change would affect it, the days needed for each lift, and how often a clear result is wrong.

### Development
Flask runs the simulations and serves the front end, which is React with [shadcn/ui](https://ui.shadcn.com) in `frontend/`.

```sh
pip install -r requirements.txt && python flask_app.py  # API on port 5001
cd frontend && npm install && npm run dev               # UI, in a second terminal
python -m unittest discover tests
```

Add a component with `npx shadcn add <name>` in `frontend/`. The `Dockerfile` builds both parts for Railway.

The [Hallmark](https://github.com/nutlope/hallmark) design skill for Claude Code is in `.claude/skills/hallmark`. Run `/hallmark audit` or `/hallmark redesign` on `frontend/`. Update it with `npx skills update`.

Happy experimenting!
