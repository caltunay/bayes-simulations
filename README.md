# Bayesian A/B Test Sample Size Simulation

This is a Bayesian A/B test sample size simulation to help you understand how long it takes to reach a conclusive experiment.

App running at: <add url>

### Input Parameters
- **Control/Variant A Conversion Rate**: Enter the baseline conversion rate for the control group or variant A.
- **Practical Significance**: Enter the smallest relative change you care about. 10% on a 10% baseline means 9% to 11% counts as the same.
- **Expected Lift**: Enter the relative lift you expect. 20% on a 10% baseline means 12%.
- **Daily Traffic Per Variant**: Enter the traffic per variant (control and treatment group).
- **Experiment Start Date**: Enter the start date of your experiment.

### Simulation Details
This simulation uses the lift you expect for the treatment. It will run 1,000 simulations over the course of a month but will stop early if conclusive results are found. However, it will always run for at least 14 days to ensure meaningful results.

Happy experimenting!


