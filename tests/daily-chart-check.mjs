// Includes the daily FX regression checks and the replacement stock-chart interaction.
process.env.CHART_TEST_URL='http://127.0.0.1:3201';
await import('./chart-interaction-check.mjs');
