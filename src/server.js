// server.js: Starts the local web server and runs the scheduled jobs on timers (on AWS, lambda.js does this instead)
import { app } from './app.js';
import { runSweep, runEmailRetry, runPickupCheck } from './jobs.js';

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
    console.log(`The server is running at http://localhost:${PORT}`);
});

// The same schedules as the EventBridge rules in template.yaml
const SWEEP_INTERVAL_MS = 60 * 1000;
const EMAIL_RETRY_INTERVAL_MS = 15 * 60 * 1000;
const PICKUP_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

setInterval(runSweep, SWEEP_INTERVAL_MS);
setInterval(runEmailRetry, EMAIL_RETRY_INTERVAL_MS);

// The pickup check also runs once at startup, so a laptop that was off for days catches up
runPickupCheck();
setInterval(runPickupCheck, PICKUP_CHECK_INTERVAL_MS);
