// lambda.js: The entry points on AWS (template.yaml). server.js is the entry point on your laptop instead.
import serverless from 'serverless-http';
import { loadSecrets } from './secrets.js';

// The other files read their settings as they load, so the secrets must be in process.env before they're imported
await loadSecrets();
const { app } = await import('./app.js');
const jobs = await import('./jobs.js');

// Every request from API Gateway: only the API paths when CloudFront is in front, or the pages too when it is not
// (Hosting in template.yaml). Images and fonts must travel as base64, or they arrive broken
export const api = serverless(app, { binary: ['image/*', 'font/*', 'application/octet-stream'] });

// The scheduled jobs, run by EventBridge Scheduler
export const expireHolds = () => jobs.runSweep();
export const retryEmails = () => jobs.runEmailRetry();
export const pickupCheck = () => jobs.runPickupCheck();
