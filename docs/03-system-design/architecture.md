# Architecture

## Decisions Summary

| Area | Choice | Status |
|---|---|---|
| Frontend | HTML, CSS, JavaScript | Decided |
| Server | Node.js on AWS Lambda behind Amazon API Gateway | Decided |
| Database | PostgreSQL | Decided |
| Database Hosting | Docker on a laptop for local development; Neon (AWS US East (Ohio)) for deployment, chosen over Amazon RDS because Lambda can reach it without a VPC and NAT gateway | Decided |
| Design Storage | Amazon S3 private bucket with pre-signed upload and download URLs | Decided |
| Payments | PayCools hosted checkout ("cashier counter"), offering only QR Ph and online banking, confirmed by a signed payment callback. Chosen because VClub already has a PayCools merchant relationship; PayMongo was the first plan but its sign-ups were paused | Decided; built and tested in the PayCools test (UAT) environment |
| Employee and Admin Sign-In | Amazon Cognito with two groups: `employee` and `admin` | Decided |
| Scheduled Jobs | Amazon EventBridge schedules that run Lambda functions | Decided |
| Hold Timer | `hold_created_at` timestamp checked at payment submission, plus a one-minute EventBridge sweep. No automatic deletion (TTL) | Decided |
| Email | Amazon SES for confirmation and expiry emails | Decided |

## Three Tiers

| Tier | What It Is | Technology |
|---|---|---|
| Presentation | The customer website and the employee and admin pages | HTML, CSS, JavaScript |
| Application | The server that enforces the business rules, controls order states, talks to the payment provider, and sends email | Node.js on AWS Lambda and API Gateway, EventBridge, Cognito, SES |
| Data | The order database and the storage for design files | PostgreSQL and Amazon S3 |

## Components

| Component | Role |
|---|---|
| API Gateway | Single entry point for all requests from the website, the employee pages, and PayCools payment callbacks |
| Lambda functions | Run the Node.js code for each endpoint and each scheduled job |
| PostgreSQL | Stores phone models, inventory, orders, designs, payments, webhook events, and status history (see the [Data Dictionary](data-dictionary.md)) |
| S3 private bucket | Stores cropped design images. The bucket is never public; access is only through short-lived pre-signed URLs |
| Cognito user pool | Signs in employees and admins. Group membership decides what each user may do (BR2, BR17) |
| PayCools | Hosts the checkout page, collects bank details, and sends a signed payment callback with the result |
| EventBridge | Triggers the scheduled jobs below |
| SES | Sends the confirmation email and the order expired notice |

## Key Flows

### Design Upload

1. The browser asks the server for an upload link.
2. The server checks that the order is Awaiting Payment and returns a pre-signed S3 upload URL that expires after a few minutes.
3. The browser uploads the cropped image directly to S3 using that URL. The file never passes through Lambda.
4. The browser tells the server the upload is finished. The server checks the file type, size, and resolution and saves the design row.

### Payment

1. The customer chooses a payment method on Form 4.
2. The server locks the order row, checks the hold timer and attempts left (BR3, BR6), creates a payment row with an idempotency key, and asks PayCools for a checkout. Every request to PayCools is signed with VClub's RSA private key (SHA256withRSA), and the checkout expires when the 15-minute hold ends.
3. The browser is redirected to PayCools' hosted checkout page.
4. PayCools sends a payment callback to the server. The server verifies its SHA-1 signature made with the merchant secret key, stores it by event name and transaction ID (duplicates are ignored), checks the amount, and completes the BR14 steps in one database transaction.
5. The customer returns to the confirmation page, which checks with the server until the order is Paid and then shows the confirmation number.

### Scheduled Jobs

| Job | Runs | What It Does |
|---|---|---|
| Hold sweep | Every minute | Finds Awaiting Payment orders older than 15 minutes. If a payment is pending, asks PayCools for its result first: a completed payment is recorded even if the callback never arrived, and a payment still in progress is left to finish (BR7, E12). Otherwise releases the hold, sets Order Expired, and sends the expiry email (BR5, BR16) |
| Pickup check | Once a day | Moves Ready for Pickup orders older than 7 days after print complete to Pickup Unclaimed (BR8) |
| Email retry | Every 15 minutes | Resends confirmation emails that have not been sent (E14) |

### Employee and Admin Sign-In

1. Employees and admins sign in through Cognito and receive a token.
2. The browser sends the token with every request to the employee and admin endpoints.
3. API Gateway checks that the token is valid. The Lambda function checks the user's group: `employee` or `admin` for the order queue and status updates, `admin` only for inventory changes.
4. The design download link for employees is a short-lived pre-signed S3 URL.

## Responsibility Notes

### Presentation Tier

- **Owns:** The four order forms, status messages, the confirmation number, the support contact, and the employee and admin pages (order queue, status updates, inventory). Field-level input validation for a good user experience. A countdown display for the hold timer.
- **Does:** Sends the user's actions to the application tier and displays the results.
- **Must not:** Enforce business rules, decide whether stock is available, decide whether a payment succeeded, or handle raw card numbers. The countdown is only a display.

### Application Tier

- **Owns:** All business rules (stock check, hold and timer, payment attempts, order state changes), the payment integration, confirmation number creation, sending email, the scheduled jobs, and checking that employee and admin requests are signed in and in the right group.
- **Does:** Checks every order on the server, locks and releases stock, moves orders through the states, verifies payment callbacks, and records employee status updates.
- **Must not:** Trust data from the browser without checking it, trust a payment result that did not come from a verified callback or the provider's API, or store full card numbers.

### Data Tier

- **Owns:** Phone models, inventory, orders, designs, payments, webhook events, and status history in PostgreSQL, plus the design image files in S3.
- **Does:** Keeps stock counts accurate when two customers order at the same time, using transactions and row locking. Constraints (keys, unique values, and checks such as attempt number 1 to 3) act as a safety net behind the application's rules.
- **Must not:** Contain business decisions that belong in the application tier.

## Security Notes

- Secrets (database password, PayCools app ID and secret key, and the path to the RSA private key) are kept out of the code and out of Git, in environment variables locally and in AWS Systems Manager Parameter Store or Secrets Manager when deployed.
- The S3 bucket blocks all public access. Upload and download links are pre-signed and short-lived.
- Every payment callback's signature is verified before it is trusted.
- The RSA private key that signs requests to PayCools lives in a file outside the project folder, readable only by its owner, and is never committed or logged. Only its public key is uploaded to PayCools.
- Card and wallet details never reach VClub's servers (NFR2).
