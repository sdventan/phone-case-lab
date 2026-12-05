# Custom Phone Case Order System for VClub Vending

## I. Business Scenario

VClub Vending is a vending machine company that operates three machines at three locations. Two machines sell food and beverages, and the third sells custom phone cases. To drive up sales, VClub Vending is creating an online ordering system for custom phone cases. Customers can place an order from anywhere instead of at the machine: they upload their own design and pay online, and a VClub employee makes the case at the phone case vending machine. The customer then either picks up the case or has it delivered to their address.

To put it simply, this project designs and builds a web-based custom phone case ordering system that lets customers browse supported phone models, check whether a case is in stock, upload a custom design, choose pickup or delivery, place and pay for the order, and receive a confirmation number to keep for their order.

## II. Project Purpose

The goal of this system is to allow users to order custom phone cases through an online platform that:

- Displays all available phone models for custom designing
- Shows whether the phone case for each model is in stock
- Lets customers check out online in four steps: user info, phone model, design, and payment
- Lets customers choose either pickup or delivery to their address
- Checks every order against the business rules on the server before accepting it
- Saves each confirmed order and gives the customer a confirmation number for support

## III. Project Scope

**In scope (version 1)**

- Online ordering in four steps: user info, phone model, design, and payment
- Stock check and a 15-minute stock hold while the customer completes the order
- Payment by QR Ph or online banking (no e-wallets or credit and debit cards), with up to 3 attempts
- Confirmation number shown on the confirmation page and emailed
- Employee order queue for making the case and recording each step through pickup or delivery
- Admin inventory management

**Out of scope (version 1)**

- Refunds
- Customer accounts and login
- Order changes after payment
- A live connection to the vending machine (fulfillment is done by employees)
- Detailed courier tracking
- Discounts and promotions

See [Business Problem](docs/01-project-foundation/business-problem.md) for the full problem statement and success criteria.

## IV. How It Works

1. The customer enters their details and chooses pickup or delivery.
2. The customer chooses a phone model. If it is in stock, the system holds one unit for 15 minutes and creates the order.
3. The customer uploads and crops a design (HD minimum). The file is stored in a private Amazon S3 bucket.
4. The customer chooses a payment method and pays on PayCools' hosted checkout page.
5. PayCools confirms the payment to the server with a signed callback. The server then deducts inventory, creates the order ID and confirmation number, and emails the confirmation.
6. The order appears in the employee queue. An employee makes the case and records each step: printing, ready for pickup or handed to the courier, and completed.
7. If the customer does not pay within 15 minutes or uses all 3 payment attempts, the hold is released, the order is kept with the status Order Expired, and the customer is emailed that the order expired.

See the [Main Transaction](docs/02-project-requirements/main-transaction.md), [Workflow Diagram](docs/03-system-design/workflow-diagram.png), and [State Diagram](docs/03-system-design/state-diagram.png) for details.

## V. Business Rules

The server enforces 17 business rules in six categories: eligibility and authorization, limits and thresholds, timing and deadlines, capacity and availability, approval and routing, and state and sequence. Key examples:

- A unit of stock is held for 15 minutes; inventory is deducted only after payment succeeds.
- An order allows at most 3 payment attempts.
- Only a verified payment callback can mark an order Paid.
- An order may only move along the transitions in the state diagram.
- Only admins can change inventory.

See [Business Rules](docs/02-project-requirements/business-rules.md) for the full list.

## VI. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Plain HTML, CSS, and JavaScript (no framework), served by Express from `public/` on a laptop, and from a private S3 bucket through Amazon CloudFront when deployed |
| Server | Node.js with Express; on AWS, Lambda behind Amazon API Gateway, reached through CloudFront on the same address as the pages |
| Database | PostgreSQL 16 (Docker for local development; Neon, in AWS US East (Ohio), when deployed) |
| File Storage | Amazon S3 private bucket with pre-signed URLs |
| Payments | PayCools hosted checkout and signed payment callbacks, tested in the PayCools test (UAT) environment |
| Employee and Admin Sign-In | Amazon Cognito (groups: employee, admin) |
| Scheduled Jobs | Amazon EventBridge Scheduler (timers in `server.js` on a laptop) |
| Domain And Hosting | `phonecaselab.net` in Amazon Route 53, an ACM certificate, and one AWS SAM template (`template.yaml`) per stage |
| Email | Amazon SES |

See [Architecture](docs/03-system-design/architecture.md) for the reasoning behind each choice.

## VII. Project Documents

### Documents

| Document | Description |
|---|---|
| [Business Problem](docs/01-project-foundation/business-problem.md) | Background, problem, solution, scope, and success criteria |
| [Stakeholders](docs/02-project-requirements/stakeholders.md) | Who is affected by the system and what each group needs |
| [Main Transaction](docs/02-project-requirements/main-transaction.md) | The order from start to finish when nothing goes wrong |
| [Requirements](docs/02-project-requirements/requirements.md) | Functional and non-functional requirements and input validation |
| [Business Rules](docs/02-project-requirements/business-rules.md) | IF/THEN rules the server enforces |
| [Architecture](docs/03-system-design/architecture.md) | Technology decisions, components, key flows, and security notes |
| [Data Dictionary](docs/03-system-design/data-dictionary.md) | Every PostgreSQL table and column with types and constraints |
| [Exception Paths](docs/03-system-design/exception-paths.md) | Failure points and how the system recovers |

### Diagrams

| Diagram | Description |
|---|---|
| [Workflow Diagram](docs/03-system-design/workflow-diagram.png) | Order placement steps and decisions |
| [State Diagram](docs/03-system-design/state-diagram.png) | Every order status and the allowed transitions |
| [Use Case Diagram](docs/03-system-design/use-case-diagram.png) | Actors and what each one can do in the system |
| [Payment Sequence Diagram](docs/03-system-design/payment-sequence-diagram.png) | Messages between the customer, server, database, PayCools, and email during payment, including the signed callback |
| [Presentation Layer ERD](docs/03-system-design/presentation-erd.png) | Entities, relationships, and attributes |
| [Design-Specific ERD](docs/03-system-design/design-specific-erd.png) | Entities with minimum and maximum participation, ready for table design |

## VIII. Repository Structure

```
phone-case-lab/
├── README.md
├── .gitignore
├── .env.example                             # database, AWS, PayCools, SES, and Cognito settings to copy into .env
├── template.yaml                            # every AWS resource for one stage (AWS SAM): Lambda, API Gateway, S3, CloudFront, schedules, DNS
├── samconfig.example.toml                   # deploy settings for staging and live, to copy into samconfig.toml (git ignores the copy)
├── docker-compose.yml                       # PostgreSQL 16 container
├── package.json                             # Node.js dependencies and npm scripts
├── package-lock.json                        # exact dependency versions
├── design/
│   └── originals/                           # full-size logo and sample designs (not served; web copies are in public/images/)
├── db/                                      # SQL files that create the database
│   ├── 01_phone_model.sql
│   ├── 02_case_product.sql                  # one row per machine slot: a phone model and a case type (Normal or Magnetic)
│   ├── 03_inventory.sql
│   ├── 04_customer_order.sql
│   ├── 05_design.sql
│   ├── 06_payment.sql
│   ├── 07_webhook_event.sql
│   ├── 08_order_status_history.sql
│   └── seed/
│       ├── catalog.sql                      # the machine's 58 phone models and 80 case slots, from VClub's product database
│       └── dev_seed.sql                     # sample stock for local development only
├── public/                                  # customer pages, served by Express on the same address as the API
│   ├── index.html                           # landing page: case wheel, 3D "Build Your Case" scene, visit panel with map, FAQ
│   ├── order.html                           # the order steps: details, phone, design, payment, beside the Your Case panel
│   ├── payment.html                         # confirmation page after PayCools: the customer's case, confirmation number, progress, and pickup details
│   ├── legal.html                           # the Privacy Policy and Terms Of Service (also shown in a dialog on other pages)
│   ├── styleguide.html                      # the design system preview for the team (not linked, not indexed)
│   ├── css/
│   │   ├── styles.css                       # the Phone Case Lab design system: tokens, fonts, components, and motion
│   │   ├── landing.css                      # landing page only: hero wheel, 3D scene, visit panel, FAQ, closing band with floating cases, footer
│   │   ├── order.css                        # order page only: two-column layout, Your Case panel, phone picker, editing tools, payment tiles
│   │   ├── confirmation.css                 # confirmation page only: the case panel, the number card, progress, and the one-time celebration
│   │   ├── legal.css                        # the legal dialog and page, and the footer's legal links
│   │   └── console.css                      # staff pages only: header, count tiles, tables that become cards, the order page, inventory
│   ├── images/                              # the Phone Case Lab logo and tab icons (SVG, with PNG copies), the machine photo, and sample designs
│   │   ├── cases/                           # clear-case drawings for all 58 phone models, plus Magnetic versions (made by scripts/build-case-drawings.js)
│   │   └── pay/                             # payment logos shown in the FAQ and on Form 4 (QR Ph, BPI, UnionBank)
│   └── js/
│       ├── motion.js                        # fades sections in once as they scroll into view
│       ├── landing.js                       # landing page: the spring-driven case wheel, the scroll-driven 3D scene, open hours, the map, and line breaks
│       ├── api.js                           # helper for calling the server from the browser
│       ├── storage.js                       # keeps the order key and token in sessionStorage for both pages
│       ├── order.js                         # Forms 1–4 (details, brand-first phone picker, design editing and upload, payment method) and the hold countdown
│       ├── casePreview.js                   # the live case previews: the drawing for each phone, its shape, the flip, the design, and the print light
│       ├── caseShapes.js                    # each phone's case shape (made by scripts/build-case-drawings.js; do not edit by hand)
│       ├── text.js                          # keeps the last words of a paragraph together so no line ends with one word alone
│       ├── legal.js                         # opens the Privacy Policy and Terms in a dialog: tabs, contents, and #privacy / #terms links
│       └── payment.js                       # confirmation page: waits for the payment callback, then shows the order and the customer's case
│   └── console/                             # staff pages (employees and admins)
│       ├── index.html                       # order queue: count tiles that filter, and the orders that need work
│       ├── order.html                       # one order: next step, details, the design on its case, and the history
│       ├── inventory.html                   # one row per phone with its Normal and Magnetic slots; admin-only stock adjustments
│       ├── callback.html                    # where Cognito sends staff back after signing in
│       └── js/
│           ├── console.js                   # Cognito managed login with PKCE, sign-out, calls to the staff API, status badges, and time helpers
│           ├── callback.js                  # finishes signing in
│           ├── index.js                     # order queue: tiles, finished orders menu, waiting times, and refresh every 30 seconds
│           ├── orderPage.js                 # one order: status buttons with a confirm step, the case drawing, and the history timeline
│           └── inventoryPage.js             # stock by phone, tiles, search, brand chips, and the admin's add or remove stock dialog
├── src/                                     # Node.js server
│   ├── db.js                                # shared PostgreSQL connection pool (encrypted for Neon when DB_SSL=true)
│   ├── s3.js                                # shared Amazon S3 client
│   ├── paycools.js                          # PayCools client: signs requests and creates, looks up, and closes checkouts
│   ├── payments.js                          # starts payment attempts (up to 3 per order) with PayCools checkouts
│   ├── paymentMethods.js                    # payment types offered in Form 4, from PayCools' channel list
│   ├── webhooks.js                          # verifies PayCools payment callbacks and marks paid orders
│   ├── email.js                             # sends the order confirmation email (with retries) and the order expired email with Amazon SES
│   ├── phoneModels.js                       # phone models with their Normal and Magnetic cases, and stock queries
│   ├── orders.js                            # order validation, order creation with the stock hold, and order lookup
│   ├── orderToken.js                        # creates and hashes the secret per-order token
│   ├── designs.js                           # pre-signed upload links, and checking and saving designs
│   ├── auth.js                              # checks Cognito sign-in and group for employee and admin routes
│   ├── staffOrders.js                       # employee order queue and one order's details with a design download link
│   ├── orderStatus.js                       # staff status updates that follow the State Model
│   ├── pickupCheck.js                       # daily check that marks pickups not collected within 7 days as Pickup Unclaimed
│   ├── inventory.js                         # stock per machine slot for staff, and admin-only adjustments within each slot's 7
│   ├── expirySweep.js                       # expires unpaid orders after 15 minutes and emails the customer, closes their PayCools checkouts, and completes paid orders whose callback did not arrive
│   ├── app.js                               # web routes, and serving public/, Cropper.js, and the two fonts
│   ├── jobs.js                              # the three scheduled jobs, shared by server.js and lambda.js
│   ├── secrets.js                           # on AWS, loads the secret settings from SSM Parameter Store
│   ├── lambda.js                            # the entry points on AWS: the API and the three scheduled jobs
│   └── server.js                            # starts the local server and runs the jobs on timers
├── scripts/
│   ├── build-case-drawings.js               # draws every phone's case (sizes and camera layouts in mm) and writes caseShapes.js
│   ├── build-site.js                        # copies public/, Cropper.js, and the fonts into dist/site for the S3 site bucket
│   ├── build-lambda.js                      # bundles the server into dist/lambda/lambda.mjs with esbuild
│   ├── deploy.sh                            # deploys one stage: bundle, sam deploy, upload the site, clear CloudFront's cache
│   ├── check-db.js                          # confirms Node can reach the database
│   ├── check-s3.js                          # confirms Node can write, read, and delete in the design bucket
│   ├── check-paycools.js                    # confirms Node can create, look up, and close a PayCools test checkout
│   ├── check-ses.js                         # sends one test email to SES_FROM_EMAIL
│   ├── get-staff-token.js                   # signs in a test employee or admin and prints their access token (testing only)
│   ├── run-pickup-check.js                  # runs the daily pickup check once
│   └── run-sweep.js                         # runs the expiry sweep once
└── docs/
    ├── 01-project-foundation/               # docs on the foundation of the project
    │   └── business-problem.md
    ├── 02-project-requirements/             # docs on the requirements of the project
    │   ├── business-rules.md
    │   ├── main-transaction.md
    │   ├── requirements.md
    │   └── stakeholders.md
    └── 03-system-design/                    # docs on the system design of the project
        ├── architecture.md
        ├── data-dictionary.md
        ├── exception-paths.md
        ├── workflow-diagram.png
        ├── state-diagram.png
        ├── use-case-diagram.png
        ├── payment-sequence-diagram.png
        ├── presentation-erd.png
        └── design-specific-erd.png
```

## IX. How to Run Locally

The database runs locally in Docker, the Node.js server runs on your machine, and design files are stored in Amazon S3.

**Requirements:** [Docker Desktop](https://www.docker.com/products/docker-desktop/), [Node.js](https://nodejs.org/) 20 or newer, and an [AWS account](https://aws.amazon.com/)

### AWS Setup (Design Storage)

1. Create a private S3 bucket with **Block all public access** turned on. Note its name and region.
2. In IAM, create a policy that allows only `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject` on `arn:aws:s3:::<bucket-name>/designs/*`, and `s3:ListBucket` on the bucket limited to the `designs/` prefix.
3. Create an IAM user with no console access, attach only that policy, and create an access key for an application running outside AWS.
4. Put the region, access key, secret key, and bucket name in `.env` (step 2 below). Never commit `.env`; it is listed in `.gitignore`.
5. So the customer page can upload straight to the bucket, open the bucket's **Permissions → Cross-origin resource sharing (CORS)** and add:

   ```json
   [
       {
           "AllowedOrigins": ["http://localhost:3000"],
           "AllowedMethods": ["PUT"],
           "AllowedHeaders": ["content-type"],
           "MaxAgeSeconds": 3000
       }
   ]
   ```

   This only lets pages from `http://localhost:3000` upload with a pre-signed link; it does not make the bucket public. Add the real website address when the site is deployed.

On AWS Lambda, the server uses its function's IAM role instead of access keys (see Deployment To AWS). Add the deployed site's address (for example `https://staging.phonecaselab.net`) to the bucket's CORS `AllowedOrigins`, or uploads from it are refused.

### Amazon SES Setup (Order Emails)

1. In the Amazon SES console, in the same region as `AWS_REGION`, go to **Identities → Create identity → Email address** and verify the address that will send the emails. Skip the "Get set up" wizard's domain step; a domain is not needed for testing.
2. Add an inline policy to the same IAM user that allows only `ses:SendEmail` on `arn:aws:ses:<region>:<account-id>:identity/*`. The user can send through verified identities but cannot change SES settings.
3. Put the sender in `SES_FROM_EMAIL` and the support contact in `SUPPORT_EMAIL` (and optionally `SUPPORT_PHONE`) in `.env`.

New SES accounts start in the **sandbox**: emails can only be sent to verified addresses, up to 200 a day. To test the full flow, place orders with your own verified address as the customer email. Emails sent from a Gmail address through SES may land in spam; for production, VClub would verify its own domain with DKIM and request production access.

### Amazon Cognito Setup (Staff Sign-In)

1. In the Amazon Cognito console, in the same region as `AWS_REGION`, create a user pool with the application type **Single-page application (SPA)**, **Email** as the sign-in identifier, and self-registration turned **off** (only the admin creates staff accounts).
2. Under **Applications → App clients**, edit the app client and also check `ALLOW_USER_PASSWORD_AUTH`. Only the test token script uses this flow.
3. Under **User management → Groups**, create the groups `employee` and `admin`.
4. Under **User management → Users**, create test users with test-only passwords and add each one to a group. A user in no group is useful for testing the 403 response.
5. Put the **User pool ID** in `COGNITO_USER_POOL_ID` and the **Client ID** in `COGNITO_CLIENT_ID` in `.env`. The server will not start without them.
6. For the staff pages, under **Branding → Domain**, use the user pool's **Cognito domain** (the `…auth.<region>.amazoncognito.com` address, with **Managed login** as the branding version; no certificate is needed) and put it in `COGNITO_DOMAIN` in `.env`, with no slash at the end. Make sure **Branding → Managed login** has a style for the app client.
7. Under **Applications → App clients → Login pages**, set the allowed callback URL to `http://localhost:3000/console/callback.html`, the allowed sign-out URL to `http://localhost:3000/console/`, the grant type to **Authorization code grant**, and the scopes to **openid** and **email**.

### PayCools Setup (Test Environment)

Payments use PayCools, a Philippine payment provider, in its test (UAT) environment. Use UAT credentials only, never live ones. (PayMongo was the first plan, but its sign-ups were paused; the earlier PayMongo version and its local fake server are in the Git history.)

1. Get UAT access from PayCools, sign in to the UAT merchant dashboard, and change the temporary password first (nothing can be configured until you do).
2. Create an RSA 4096-bit key pair **outside the project folder**, readable only by you:

   ```bash
   mkdir -p ~/.vclub-keys && chmod 700 ~/.vclub-keys
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -out ~/.vclub-keys/paycools_uat_private.pem
   chmod 600 ~/.vclub-keys/paycools_uat_private.pem
   openssl pkey -in ~/.vclub-keys/paycools_uat_private.pem -pubout -out ~/.vclub-keys/paycools_uat_public.pem
   ```

3. Copy the public key as one line with no header lines, spaces, or line breaks, and paste it in the dashboard under **Developer → Setting**. Never upload or share the private key.

   ```bash
   grep -v '^-----' ~/.vclub-keys/paycools_uat_public.pem | tr -d '\n' | pbcopy
   ```

4. In `.env`, set `PAYCOOLS_APP_ID` and `PAYCOOLS_SECRET_KEY` from **Developer → Setting**, and `PAYCOOLS_PRIVATE_KEY_PATH` to the **full path** of the private key file (the output of `echo ~/.vclub-keys/paycools_uat_private.pem`; Node does not understand `~`). The path goes in `.env`, never the key itself. `PAYMENT_RETURN_URL` is the page PayCools sends the customer back to after checkout (`<PAYMENT_RETURN_URL>?order=<order key>`); it will be a front-end page that checks the order's status.

**Testing a payment on UAT.** The UAT dashboard has **Developer → Simulate Checkout Payment**, which fakes the result of a payment without real money:

1. Start a payment attempt (`POST /orders/:orderKey/payment`) and open the returned `checkout_url`.
2. On the checkout page, choose a method (for example QR Codes → QRPh) and click **Proceed to Payment**, but do not pay. The simulator only works for a checkout a customer has started; otherwise it answers "Pls create order via checkout link".
3. In the simulator, enter the attempt's **`mchOrderId`** (the payment's `idempotency_key` without dashes), not the `CH…` checkout ID, choose **Success**, and submit.

The simulator sends one Success per order; it cannot send a second callback or a Failed one.

**Receiving the payment callback locally.** PayCools runs on the internet and cannot reach `localhost`, so a free Cloudflare quick tunnel gives the local server a temporary public HTTPS address (no account needed):

```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:3000
```

1. Copy the `https://<random-words>.trycloudflare.com` address it prints and set `PAYCOOLS_NOTIFY_URL=https://<random-words>.trycloudflare.com/webhooks/paycools` in `.env` (the `/webhooks/paycools` path is required).
2. Restart the server, because `.env` is read only at startup.
3. Use a new order: the notify URL is saved in each checkout when it is created, so older checkouts keep sending to the old address.

The address changes every time the tunnel starts. While it runs, anyone with the address can reach the local server, so stop it (Ctrl+C) when you are done testing. Without a tunnel, a paid order is still completed by the expiry sweep's reconciliation once its hold ends.

**If the payment succeeded but the confirmation page says "We Haven't Received Your Payment Yet":** the callback did not reach the local server. The page waits about a minute for it, then shows this state. Usually the tunnel is not running, or `PAYCOOLS_NOTIFY_URL` still has an old tunnel address.

- **`zsh: command not found: cloudflared`** means the terminal cannot find Homebrew's folder, even though `cloudflared` is installed. Run it by its full path, `/opt/homebrew/bin/cloudflared tunnel --url http://localhost:3000`. To make Homebrew commands work by name, run this once and open a new terminal tab:

  ```bash
  echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
  ```

- **The order that missed its callback** does not need to be redone. Once its 15-minute hold ends, the expiry sweep asks PayCools for the result and marks it Paid. Then press **Keep Waiting** in the same tab to see the confirmation.
- **For the next test,** start the tunnel, update `PAYCOOLS_NOTIFY_URL`, restart the server, and place a new order, as in steps 1–3 above.

### Steps

1. Clone the repository and open the folder.
2. Copy `.env.example` to `.env`, choose your own database user, password, and database name, and add your AWS, PayCools, SES, and Cognito settings (see the setup sections above):

   ```bash
   cp .env.example .env
   ```
3. Start PostgreSQL:

   ```bash
   docker compose up -d
   ```
4. Wait until the database is ready (repeat until it says `accepting connections`):

   ```bash
   docker compose exec db pg_isready
   ```
5. Create all tables by running the SQL files in order:

   ```bash
   for f in db/*.sql; do echo "== $f"; docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < "$f" || break; done
   ```
6. Open the database and list the tables (you should see 8):

   ```bash
   docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"'
   ```
7. Load the machine's phone models and case slots, then the sample stock (run these once, in this order):

   ```bash
   docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < db/seed/catalog.sql
   ```

   ```bash
   docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < db/seed/dev_seed.sql
   ```
8. Install the Node.js dependencies:

   ```bash
   npm install
   ```
9. Check that Node can reach the database:

   ```bash
   node scripts/check-db.js
   ```
10. Check that Node can write, read, and delete a test file in the S3 bucket:

    ```bash
    node scripts/check-s3.js
    ```
11. Start the server (it restarts automatically when a file is saved):

    ```bash
    npm run dev
    ```
12. Open [http://localhost:3000/phone-models](http://localhost:3000/phone-models). You should see the phone models, each with its Normal and Magnetic cases and units available.
13. Check that SES can send email (it should print `SES connection works.`, and a test email should arrive at `SES_FROM_EMAIL`; check spam):

    ```bash
    node scripts/check-ses.js
    ```
14. Get an access token for a test employee or admin and check who is signed in (it should return their user ID and role). The script asks for a new password on the first sign-in. The token lasts 1 hour; do not print or share it:

    ```bash
    STAFF_TOKEN=$(node scripts/get-staff-token.js)
    curl -H "Authorization: Bearer $STAFF_TOKEN" localhost:3000/staff/me
    ```
15. Check that Node can create, look up, and close a PayCools test checkout (it should end with `PayCools connection works.`). Add `--keep` to leave the checkout open and look at the checkout page; it expires after 15 minutes. Do not pay it:

    ```bash
    node scripts/check-paycools.js
    ```

To delete the database and start over, run `docker compose down -v`, then repeat steps 3 to 7.

To try the customer pages, open [http://localhost:3000](http://localhost:3000) while the server is running and click **Order a custom case**.

### API Endpoints

| Method | URL | Returns |
|---|---|---|
| GET | `/phone-models` | Supported phone models, newest first within each brand, each with its series, drawing key, and `cases`: the Normal and Magnetic cases it has, each with its `product_id`, price, and units available (FR1, FR2) |
| GET | `/case-products/:id/stock` | One supported case (a machine slot) with its phone, type, price, units available, and whether it is in stock. 400 if the ID is not a positive whole number, 404 if the case or its phone does not exist or is not supported (FR2, FR11) |
| POST | `/orders` | Validates the customer details (Form 1) and the chosen case (`product_id`), holds one case in that slot for 15 minutes, and creates the order with status Awaiting Payment at the case's price. Returns 201 with the order key, hold expiry time, and the secret order token, 400 with every validation error, 404 if the case does not exist or is not supported, or 409 if it is out of stock (FR8, FR9, FR11, BR5, NFR1, NFR3) |
| GET | `/orders/:orderKey` | The customer's own order: status, phone and its drawing key, case type, price, fulfillment type, delivery address, and hold timer, the number of payment attempts used, plus the order ID, confirmation number, and paid time once paid. Requires the `X-Order-Token` header. 401 if the token is missing, 404 if the order does not exist or the token is wrong |
| POST | `/orders/:orderKey/design/upload-url` | A pre-signed S3 upload link that works for 5 minutes, plus the file's S3 key. Requires the order token. 400 if the file type is not PNG or JPEG or the size is over 10 MB, 409 if the order is no longer open or already has a design (FR6, BR4) |
| POST | `/orders/:orderKey/design` | Checks the uploaded file in S3 and saves the design. Requires the order token. 201 with the design, 400 if the file is missing, not a real PNG or JPEG, or below 1280 x 720, 409 if the order is no longer open or already has a design (FR6, BR4) |
| GET | `/payment-methods` | The payment types the customer can choose in Form 4, from PayCools' channel list, each with a `type` (`QR` or `ONLINE_BANKING`) and a friendly `label`. Only these two are offered (an allow list), so e-wallets (`EWALLET`), cards (`CARD`), over-the-counter payments (`OTC`), and any type PayCools adds later are left out, and the payment route refuses them too. Cached for 10 minutes. 503 if PayCools cannot be reached (FR7, FR12) |
| GET | `/console-config` | The public sign-in settings for the staff pages: the Cognito domain and app client ID (neither is secret) |
| GET | `/support` | The support contact (`SUPPORT_EMAIL` and `SUPPORT_PHONE`) shown on the payment pages (FR18) |
| POST | `/orders/:orderKey/payment` | Body: `channel_type`, one of the types from `/payment-methods`. Starts a payment attempt and returns 201 with the attempt number, attempts left, and the PayCools `checkout_url` to redirect the customer to. Requires the order token. 400 if no valid payment type was chosen, 409 if the order is no longer open, has no saved design, has used all 3 attempts, or the previous checkout was already paid or is being paid right now. 503 if PayCools cannot be reached (FR7, FR13, BR3) |
| POST | `/orders/:orderKey/release` | For an order whose 3 payment attempts are all used: ends it now, so its case goes back into stock instead of when the 15-minute hold ends (the customer is starting a new order). An open checkout is closed safely first, the same way the expiry sweep does. 200 with `released`, or `paid` if PayCools shows the last attempt went through. 409 if tries are left or the order already ended, 503 if PayCools cannot be reached. Requires the `X-Order-Token` header |
| POST | `/webhooks/paycools` | Called by PayCools, not the customer. Verifies the callback's `sign` and marks the order paid. 200 with `{"code":1000,"msg":"success"}` for every handled callback (including duplicates and failed payments), 401 if the signature is missing or wrong, 400 if the callback has no event name, transaction ID, or checkout ID, 500 if processing failed so PayCools retries (FR14, FR15, NFR1) |
| GET | `/staff/me` | The signed-in employee or admin: Cognito user ID and role. Requires `Authorization: Bearer <access token>`. 401 if the token is missing, invalid, or expired, 403 if the user is not in the `employee` or `admin` group (FR26, BR2) |
| GET | `/staff/orders` | The employee order queue: orders that still need work, oldest paid first, without contact details. Add `?status=` to list one status instead (any status except `awaiting_payment`). Requires a staff token (employee or admin). 400 if the status is not allowed (FR19, FR24, BR2) |
| GET | `/staff/orders/:orderKey` | One paid or expired order with the customer's contact and fulfillment details, the phone's drawing key, the design (size, crop settings, and a download link that works for 5 minutes), the full status history, and `allowed_next`: the statuses staff may move it to next, each with `note_required`. Requires a staff token. 400 if the key is not a positive whole number, 404 if the order does not exist or is still Awaiting Payment (FR19, FR24, BR2, BR14) |
| POST | `/staff/orders/:orderKey/status` | Moves an order to its next status. Body: `to_status` and an optional `note` (required for `print_failed` and `delivery_failed`, 500 characters max). Requires a staff token. Returns the order key with the old and new status, 400 if the body is invalid, 404 if the order does not exist or is still Awaiting Payment, 409 with `allowed_next` if the State Model does not allow the move (FR20, FR21, FR23, BR11, BR12, BR13, BR15) |
| GET | `/staff/inventory` | Every machine slot: its phone, case type, machine code, price, capacity (7), whether it is sold, and units on hand, held, and available (0 for a slot with no inventory row yet). Requires a staff token (employee or admin) (FR25, FR26) |
| POST | `/staff/inventory/:productId/adjust` | Adds or removes units in one slot. Body: `change` (a whole number from -1000 to 1000, not 0) and `reason` (required, 200 characters max). Requires an **admin** token; 403 for employees. Returns the new counts, 400 if the ID or body is invalid, 404 if the slot does not exist, 409 with the current counts if on hand would go below the units held or above the slot's capacity (FR25, BR17) |

The stock hold runs in one database transaction and locks the slot's inventory row (`SELECT … FOR UPDATE`), so two customers cannot hold the last unit at the same time.

### Customer Pages

The customer pages are plain HTML, CSS, and JavaScript in `public/`. Express serves them with `express.static`, so the pages and the API share one address and the browser needs no CORS. On AWS they are served from a private S3 bucket through CloudFront, which also sends the API paths to API Gateway, so they still share one address.

- **One page, four steps.** `order.html` holds a section for each step and `order.js` shows one at a time. Form 1 (name, email, mobile number, pickup or delivery, and the address for delivery) is only kept in memory. Form 2 lists the phone models by brand with their stock; out-of-stock models cannot be chosen (FR1, FR2). **Hold my case** sends both forms to `POST /orders`, which creates the order and the 15-minute hold (FR8, FR9).
- **Out of stock at the last moment.** If someone else took the last unit, the server answers 409, and the page shows the message with fresh stock and stays on Form 2 (FR11).
- **The order in the browser.** The order key, order token, and hold end time are kept in `sessionStorage`: they survive a reload or the trip to the payment page and back, but disappear when the tab is closed, and they are never put in the URL. After a reload, the page asks the server for the order: if it is still Awaiting Payment inside its hold, the page continues where the customer left off; if it is already paid (for example after pressing Back from PayCools), the page goes to `/payment` and shows the confirmation number; otherwise it starts again at Form 1. If the server cannot be reached, the order is kept and the page shows "We Can't Connect Right Now" with a **Try Again** button, instead of throwing the order away.
- **Hold countdown.** A banner counts down to the server's `hold_expires_at`. It is only a display: the expiry sweep, not the browser, really ends the hold. Screen readers are not told the time every second; a hidden announcer says how many minutes are left at 5 minutes and at 1 minute.
- **Checks in two places.** The forms check fields before sending, for a quicker experience, but the server still checks everything (NFR3). No account is needed (NFR5).
- **Safe display.** Anything from the server is put on the page with `textContent`, never `innerHTML`, so text such as a customer name can never run as code.
- **Mobile-first.** The layout is one column with large tap targets for phones. Above 48rem (tablets and computers), the order page becomes two columns: the steps on the left and the Your Case panel on the right (see Order Page).
- **Keyboard and screen readers.** Keyboard users see a clear blue focus ring (`:focus-visible`, so it does not appear on mouse clicks), and on the radio cards it surrounds the whole card. The chosen card is highlighted. When a step changes, focus moves to its heading so screen readers start reading there. Error lists use `role="alert"`, and the pages show a message if JavaScript is turned off.

### Design System

Step 12 redesigns the front end to match the Phone Case Lab machine: a glowing sky-blue panel fading to white, navy and royal blue, and colorful printed cases. The goal is clean and premium, with playful touches, for customers aged 20 and up. `public/styleguide.html` (opened at `/styleguide`, not linked from the site and marked `noindex`) shows every part of the system on one page so the team can approve the look before each page is redesigned.

- **Brand.** Customers see the name **Phone Case Lab** with the tagline "Your Case, Your Style". The company's legal name, VCLUB VENDING MACHINE OPC, appears only in the copyright and the legal documents.
- **Logo.** `public/images/logo.svg` is a square mark: a phone outline whose stroke runs from ink navy on the left into coral, golden yellow, green, blue, and violet on the right, like a plain case becoming a designed one, with the camera in ink. It sits beside the name in every header. The tab icon (`favicon.svg`, with a 48-pixel `favicon.png` copy) is the same outline, thicker and without the camera so it reads at 16 pixels, and `apple-touch-icon.png` (from `app-icon.svg`) puts it on white for phone home screens. The PNG copies were rendered from the SVGs with headless Chrome.
- **Colors.** Ink navy `#0F2A44` and royal blue `#3B63C9`, sky `#8CCBEA` and ice `#EAF6FC` from the machine's panel, and white. Muted coral, lilac, mint, and butter accents come from the printed cases and are used only for decoration, never neon. Text colors keep at least 4.5:1 contrast on white (since 12f, success green is `#1A7A50` and light grey text and placeholders are `#66788B`). A sky-to-white gradient with a soft glow (`.panel`) recreates the machine's backlit panel.
- **Fonts.** Outfit for headings and DM Sans for text, installed with npm (`@fontsource-variable`, pinned) and served by Express at `/vendor/fonts/`, so no font request goes to Google.
- **Tokens.** Every color, size, spacing step, corner, shadow, easing curve, and duration is a CSS custom property in `styles.css`, so pages share one set of values.
- **Components.** Buttons 48px tall with 12px rounded corners (primary, secondary, ghost, danger, and loading), 16px form fields so iPhones do not zoom in, choice cards whose check mark draws in when chosen, badges for stock and order status, the 4-step stepper (its bar darkens from light sky at Details to deep blue at Pay), the hold timer bar, and a dialog that fades and scales in. All earlier class names still work.
- **Phone-case mockups.** `.case-mockup` shows any design inside a case. For real models, `data-model` picks a clear-case overlay drawn as an SVG in `public/images/cases/` (iPhone 17, Galaxy S24, Honor 200, each with its own shape, corners, and camera layout, without brand logos). The design sits underneath, cut to the phone's shape. Models without an overlay get a generic case.
- **Motion** follows Emil Kowalski's animation guidelines: only `transform` and `opacity` animate; strong ease-out curves; presses scale to 97% in 140ms; hover effects only on devices with a mouse; delight (floating cases, sparkles, scroll reveals) only on rarely seen screens such as the landing and confirmation pages; groups move in short, uneven waves; and with **Reduce Motion** turned on, movement stops and only gentle fades remain. `motion.js` reveals sections once with `IntersectionObserver`, and hides nothing if the script does not run.
- **Phones.** No grey flash on tap, no tap delay (`touch-action: manipulation`), button labels that a long press cannot select, and zoom is never disabled.
- **Menus.** Every `<select>` uses our own brand-blue chevron instead of the browser's arrow, set in from the right edge as far as the text is from the left, so menus look the same in every browser.
- **Images.** The machine photo and six sample designs were resized for the web with macOS `sips` (for example 2.1 MB down to about 240 KB). The machine photo is cropped from the original to the "Phone Case Lab" sign, the screen, and the display of printed cases, leaving out the old VClub logos, and the customer service phone number on the machine is covered. The sample design originals are kept in `design/originals/`.

- **Not "AI-looking".** Following a list of 20 common signs of AI-generated design, the pages avoid small all-caps labels above titles, tightly squeezed headings, numbered step circles, pill-shaped buttons, icons in rounded tiles, borders around every card, extra dividers, gradients beyond the hero's glow, headlines ending with a period, and repeated text.
- **Copy rules.** Short phrases (headings, buttons, menu links, labels, badges) capitalize every word; sentences stay as they are. Copy is mostly English with some Taglish ("Tara, Design Na!", "Ready Na!"). Wrapped text never leaves one word alone on its last line, and the FAQ answers are written so lines fill naturally.

Checked in the browser on desktop and at 375 pixels wide: the fonts load from our own server, nothing scrolls sideways, the stepper colors change at each step, and the order page still works with the new styles.

### Motion And Accessibility Review

Step 12f checked every customer and staff page (landing, the order steps, the confirmation states, the order queue, one order, inventory, and staff sign-in) at 1280, 768, 375, and 320 pixels wide, with real Tab key presses for keyboard use.

**Already passing:** only `transform` and `opacity` animate while scrolling or turning, and nothing blurs or masks on scroll; looping motion pauses off screen; every animation respects Reduce Motion; every control shows a focus ring and the Tab order follows the reading order; every button and field has a name, every image has alt text, dialogs are named, and no ID repeats; every tap target is at least 24 × 24 pixels; and nothing scrolls sideways at 375 pixels.

**Fixed:**

| Problem | Fix |
|---|---|
| Success green was 4.33:1 on white and 3.88:1 on its light green | `--success` is now `#1A7A50` (5.33:1 and 4.77:1) |
| Light grey text and placeholders were 3.15:1 | Now `#66788B` (4.54:1) |
| The order page had no `<h1>` | A hidden "Design Your Case" heading for screen readers; each step keeps its visible heading |
| A long staff button pushed the page sideways at 320 pixels | Below 360 pixels the label wraps into two even lines, and the staff header keeps the logo picture (its name is still read out) so everything fits in two rows |
| Small movements still happened with Reduce Motion | The order page's address box only fades, the brand tile arrow does not nudge, and the drop area does not grow |
| Keyboard users pressed Tab about 18 times to reach the inventory table | A **Skip To Content** link on every staff page, like the landing page's, shown only when tabbed to |

A real screen reader (VoiceOver) and a live look with Reduce Motion switched on in the system are left for a manual check.

### Landing Page

`public/index.html` with `landing.css` and `landing.js`. Its job is to get people excited and tap **Design Your Case**.

- **Hero.** "Your Case, Your Style" (on phones it breaks only between "Your Case," and "Your Style"), a one-line lead on computers, the two buttons, and the location. Below it, the **case wheel**: six sample designs on drawn iPhone 17, Galaxy S24, and Honor 200 cases sit on a big circle that turns every 3.5 seconds; the front case is larger and upright. The whole wheel has one rotation, moved by a small spring in `landing.js`, and every case's place, fade, and size comes from it, so the cases always travel together: the left case rotates off and fades out while a new one rotates in from the right. A case only crosses from one end of the circle to the other at the very back, where it is fully faded out, so no case ever disappears or jumps on screen. Quick presses add up and the spring keeps its speed, so fast clicking spins the wheel smoothly (at most one full lap ahead), and the spring runs only while the wheel is moving. Arrows, swiping, and a **Pause** button control it (required for anything that moves on its own); it pauses on hover, keyboard focus, a hidden tab, when the hero is scrolled away, and always with Reduce Motion. Screen readers hear the design's name only after an arrow press. The bottom of the hero fades into the page, so the outer cases dissolve instead of being cut off.
- **Build Your Case: a scroll-driven 3D scene.** The section is four screens tall and its scene stays pinned while the page scrolls; the scroll position plays the scene forward and backward. The **3D case** is pure CSS: 12 thin outlines stacked behind the front give it a real side wall, and a gloss slides across as it turns. A soft floor shadow (a darker core inside a wide, faint halo) and the "Ready Na!" badge stay centered under the case as it looks on screen. `landing.js` works out where the turned and tilted case lands with the same turns and perspective as its CSS, using math instead of reading the page, so scrolling stays smooth. When the case lifts, its shadow spreads a little wider and lighter. The four steps:
  1. **Pick Your Phone:** the case rises in and spins through the three models, swapping at the moment it is edge-on so the swap is never seen, along a gentle arc.
  2. **Add Your Design:** the design arrives on an arc but lands too small, off-center, and tilted, with a little follow-through.
  3. **Crop To Fit:** the case turns to face you, a dashed crop frame snaps around the design, and both stretch until the design fits the case exactly.
  4. **We Print It:** a light sweeps across, the case lifts to a 3/4 view showing its depth, and "Ready Na!" pops in.

  The case eases toward the scroll position each frame (the same speed at any frame rate) and the loop stops when it catches up, so nothing runs while the page is still. Only `transform` and `opacity` change. Each step's text is centered on the same point, level with the middle of the case, which sits toward the right with its glow fully on the page. A rail (Pick · Design · Crop · Print) fills in the light-to-dark step blues and jumps to each step's key moment. With Reduce Motion, the steps only fade between still states; without JavaScript, the section is a simple list beside the finished case.
- **Pick It Up Or Get It Delivered.** Two cards with plain line icons.
- **Find Us.** The machine photo, as tall as the panel beside it, and a visit panel: the address, a live **Open Now / Closed** badge worked out in Philippine time (`Intl.DateTimeFormat` with `Asia/Manila`) so it is right whatever the visitor's time zone, today's hours highlighted, a **map**, and **Get Directions** / **Design Your Case** buttons that span the map's width. The Google map (about 1 MB from another site) loads only when someone taps **Show Map**, which keeps the page fast and means Google sees only visitors who open it.
- **Good To Know.** An FAQ built with `<details>`, so it works without JavaScript, as wide as the closing band below so their edges line up. On computers the questions are 22px and the answers 18px, and the answers use the whole row up to the chevron's column; each keeps its last 4 words together, so no line ends with fewer than 4 words. The payment answer names QR Ph and online banking, says cards aren't taken online, and shows the QR Ph, BPI, and UnionBank logos on one row. The logo SVGs were checked for scripts and outside links before use.
- **Closing band and footer.** A flat ice-blue "Tara, Design Na!" band with four printed cases peeking up from behind its bottom edge, two on each side of the words and mirrored: Starry Night on an iPhone 17, the cat on a Galaxy S24 **Magnetic**, the Ghibli sky on an Honor 200, and Abbey Road on an iPhone 17 **Magnetic**, so each side shows a Magnetic ring. They drift slowly at different speeds and a few pastel light dots twinkle; both pause when the band is off screen, and with Reduce Motion the cases stay still but keep their tilts. On phones the four cases fan out in a row under the button. Then a simple footer under one thin line, aligned with the band's edges: the copyright (VCLUB VENDING MACHINE OPC) on the left, the address and support email (from `GET /support`) on two lines centered on the page, and **Privacy Policy | Terms Of Service** on the right, with the side items level with the middle of the two lines. Below 1024 pixels it stacks, centered: the address and email, the links, then the copyright.
- **Spacing between sections.** Every section after the hero is the same distance from the one before it, and that distance grows with the screen (`--section-gap`): 64px on phones, about 96px on a 1280-pixel laptop, at most 112px. Build Your Case starts that far below the hero's fade, so its heading never looks like part of the hero.
- **Smooth scrolling.** Earlier versions lagged; the fixes were a solid header instead of a blurred one (a blur behind a sticky header is redrawn on every scroll frame), no masks, the wheel and sparkles pausing off screen, the wheel's cases kept on their own graphics layers, and below-the-fold images loading only when needed. `overflow-x: clip` keeps glows from widening the page on phones without breaking the pinned scene.

"Ready Within 3 Days!" is a placeholder (marked in the code) until VClub confirms the timing for online orders. Checked on desktop and at 375 pixels wide: no sideways scrolling, the scene's steps and model swaps, the rail, the open-hours badge, the map, and no console errors.

### Phone Catalog

The machine holds 80 case slots of 7 cases each: 58 phone models, with 57 Normal and 23 Magnetic slots. `db/seed/catalog.sql` loads them from VClub's product database with clean names ("Iphone 13PROMAX-c" became **iPhone 13 Pro Max**, and Honor phones are listed under Huawei).

- **`phone_model`** is one phone: its brand, name, series (for example "Galaxy S Series"), `sort_order` (newest first within each brand), and `drawing_key`, the name of its case drawing.
- **`case_product`** is one slot: the phone, the case type (`normal` or `magnetic`), the price (₱500 or ₱700), the slot's capacity (7), and the `machine_code` the machine itself uses (codes ending in `-c` or `-a` are Normal, `-d` is Magnetic), so staff can match it to the machine's screen.
- **Stock and orders are per slot.** `inventory` and `customer_order` point to `case_product`, so holding, paying, expiring, and restocking all count the right case type, and every order knows its type for the staff pages, PayCools (the slot's code is the item's SKU), and the emails ("Custom Magnetic Case - Galaxy S24").

**Case drawings.** `scripts/build-case-drawings.js` draws a clear case for every phone in one shared style, from each phone's official height and width in mm and its camera layout (island shape, lenses, and flash, measured from official photos and reviews; close, not exact print templates). Phones the machine sells Magnetic cases for also get a Magnetic drawing with the magnetic ring and its alignment line. The camera island is white when the phone comes in white; otherwise it uses the phone's lightest official color, or the island's own color when it is the same on every color (the gold Infinix modules, the dark Vivo X200 ring, and the Honor X9c's black center). The script also writes `public/js/caseShapes.js`, so the order page gives each phone its real case shape and crops the design to its printable back. To change a phone's drawing, edit its entry in the script and run:

```bash
node scripts/build-case-drawings.js
```

### Privacy Policy And Terms Of Service

Both documents live in `public/legal.html`, written from how the system actually works:

- **Privacy Policy:** what is collected, how it is used, payments, where it is stored, how long it is kept, how it is protected, the browser, your rights under the Data Privacy Act of 2012 (RA 10173), and contact.
  - **What is collected:** name, email, mobile, a delivery address only for delivery orders, the design, and the order.
  - **Payments:** wallet and bank details stay on PayCools' page, and cards are not accepted.
  - **Where it is stored:** AWS, with emails sent through Amazon SES.
  - **How long it is kept:** design files are deleted 90 days after the order is finished, and order records are kept for 5 years.
- **Terms Of Service:** ordering and the 15-minute hold, prices and payment, design rules, the design being final once paid, pickup within 7 days, delivery, reprints and refunds, responsibility, governing law, and contact.
  - **Reprints:** any problem found while the case is still with Phone Case Lab is reprinted before it is ready.
  - **Damaged on arrival:** a full reprint or refund needs a video of the package being opened that shows the damage.

The documents name the company as VCLUB VENDING MACHINE OPC, which runs Phone Case Lab ("Phone Case Lab", "we"). The "Last updated" date, the retention periods, "Ready within 3 days", and the contact email (now the support email) are marked as placeholders in the file, to confirm before launch.

**In a dialog, not a new page.** On the landing page (footer links) and the order page (consent line), `legal.js` opens the documents in a large dialog, so customers never lose their place:

- **Tabs and contents:** two tabs switch between the documents, and the Left and Right arrows move between them. An "On This Page" list on computers (a section menu on phones) jumps to each section.
- **Layout:** on phones the dialog fills the screen.
- **Closing:** Esc, the close button, or a click outside closes it and returns focus to the link that opened it. The page behind does not scroll while it is open.
- **Shareable links:** `/#privacy` and `/#terms` open the dialog directly.
- **Without JavaScript:** the links open `/legal.html` itself. The dialog reads its text from that same file, so there is only one copy to update.

**Consent.** Form 1 shows "By continuing, you agree to our Terms Of Service and Privacy Policy." above its button, before any personal details are sent.

Every paragraph, list item, and contents entry keeps at least 4 words on its last line. Checked at 1440, 1280, 1024, 768, 375, and 320 pixels wide, with these results:

- the footer lines up with the band
- the tabs work with the keyboard
- every contents and menu jump lands the section 8 pixels below the top
- closing restores focus and clears the address
- the order form still continues to Step 2 after the dialog closes
- there is no sideways scrolling and there are no console errors

### Order Page

`public/order.html` with `order.css`, `order.js`, `casePreview.js`, and `text.js` (Step 12c). The steps make the same server calls as before; the redesign shows the customer's case big and keeps every step quick.

- **Layout.** On computers the page is up to 76rem wide. The stepper and the current step sit in a 36rem column on the left, and the **Your Case** panel fills the rest on the right.
- **One set size.** The panel runs from the stepper's top to the bottom of the screen area and never grows or shrinks when the phone, the step, or the hold changes. Every phone is the full height of the panel, and only its width follows the phone's shape. The hold timer's space is kept from the start, so the case does not shrink when the hold begins.
- **Your Case.** The live case for the chosen phone: its drawn case, or a plain case for a model without a drawing yet. Before a phone is chosen it shows the iPhone 17 (`BASE_DRAWING` in `casePreview.js`), under the caption **Choose Your Phone**; the previews in `order.html` start as the iPhone 17 too, so the page doesn't change when the script runs. The panel also shows the phone's name and price, pickup or delivery, and the hold timer bar. When the phone changes, the case turns edge-on, swaps, and turns back (a fade with Reduce Motion). A small copy of the finished design is kept in `sessionStorage`, so the case still shows it after a reload.
- **Your Details.** Pickup ("Ayala Malls Fairview Terraces") and delivery are stacked cards with line icons, so each label fits on one line.
- **Your Phone.** Brand tiles come first, each with its number of models. A tile opens that brand's phones, newest first, with an **All Brands** link back. Brands with many phones (Apple and Samsung) group them under series headings such as "iPhone 16 Series" or "Galaxy A Series". **Find Your Phone** searches every brand at once; when nothing matches, a card repeats what was typed and offers **Browse All Brands**. The chosen phone stays chosen while the customer looks around. Phone tiles use a column count that never leaves one tile alone on a row, say which cases the phone has ("Normal & Magnetic", "Normal Only", or "Magnetic Only"), and show "Only N Left" or "Sold Out". Search also understands "plus" for "+" and "iPhone 17 Air" for the iPhone Air.
- **Normal or Magnetic.** Once a phone is chosen, two cards show the Normal (₱500) and Magnetic (₱700) cases with their own stock. A type the phone does not have shows "Not Available For This Phone" and cannot be chosen; a phone with only one type (such as the Galaxy S23 Ultra, Magnetic only) starts on it. The choice carries over when the customer switches phones, and the Your Case panel shows the price, the type, and the Magnetic drawing with its ring.
- **Payment.** An order summary (phone, pickup or delivery, total, and try number) and two full-width tiles, **QR Ph** and **Online Banking**, each with its name, a short line ("Scan with any bank or e-wallet app" and "BPI and UnionBank"), and its logos, which sit on the right when there is room and under the name on phones.
- **Moving between steps.** Each step slides in from the side it comes from (a fade with Reduce Motion), and focus moves to its heading. On small phones the stepper drops "Your" from each name so every name fits on one line; screen readers still hear the full name.
- **Phones.** Your Case becomes a compact sticky bar under the header, and each step's buttons stay at the bottom of the screen within thumb reach.
- **Text.** `text.js` keeps the last four words of a paragraph together, so no line ends with one word alone.

Checked on desktop (1440 × 900 and 1512 × 1100), at 900 pixels wide, and at 375 pixels:
- The panel keeps its size through every step, phone, and the hold.
- Its top and bottom line up with the stepper and the step's last button.
- Nothing scrolls sideways, and there are no console errors.

### Design Step

Form 3 lets the customer choose a picture, crop it, and save it as the final design (FR6, BR4).

- **Checks before uploading.** The browser checks the file type (PNG or JPEG), the size (10 MB or less), and that the picture is at least HD: 1280 × 720 either way up, the same rule as the server. Customers can drop a photo on the page or choose one. The server checks the uploaded file again (see Design Upload).
- **A crop in the phone's shape.** Cropping uses [Cropper.js](https://github.com/fengyuanchen/cropperjs) 1.6.2, installed with npm and served by Express from `node_modules` at `/vendor/cropperjs`, so the page does not depend on an outside website. The crop box has the shape of the chosen phone's printable back (for example 0.466 wide for every 1 tall on the Galaxy S24), so the live preview fills the whole case.
- **Free editing.** Once the photo is HD, nothing locks the customer's creativity:
  - They can drag and zoom the photo and move it past the box's edges; any empty space prints white.
  - The tools are Zoom Out, Zoom In, Rotate Left and Rotate Right (quarter turns), Flip, Narrower, Wider, Shorter, Taller, and Start Over.
  - A **Rotate** slider turns the photo to any angle from −180° to 180°, 1° at a time.
  - Stretching and flipping act on the side of the photo closest to left-right on screen, so Wider still means wider after the photo is turned.
  - There is no smallest crop size, and **Use This Design** is never disabled.
- **The file that is uploaded.** Always 2560 pixels tall, with the width set by the phone's shape (1193 for the Galaxy S24), on a white background, in the picture's own type. A PNG over 10 MB is saved as a JPEG instead. So the saved design always passes the server's HD check, however it was edited. Transparent parts of a PNG print white. The crop position, angle, stretch, and output size are saved as `crop_settings` for staff.
- **Layout.** On computers, the editing area stretches so **Use This Design** ends level with the bottom of the Your Case panel. On phones, the tools sit right under the photo, with the live case below them.
- **Final confirmation.** Before saving, a dialog showing the finished case asks "Is This Design Final?", because the design cannot be changed afterward, even after a failed payment attempt.
- **Saving** is the three calls described in Design Upload: get the upload link, upload straight to S3 (this needs the bucket's CORS setting from AWS Setup), and ask the server to check and save. Afterward the page remembers in `sessionStorage` that the design is saved, so a reload continues at Step 4. If the server answers that the order already has a design (for example after a reload in the middle of saving), the page treats it as saved.

### Payment and Confirmation Pages

**Form 4 (FR7, FR13).** The page shows the total, the try number ("Try 1 Of 3", from `attempts_used`), and one tile with logos for each payment type from `GET /payment-methods`: QR Ph and online banking. Only those two are offered, and only while PayCools has them open for the merchant. The owner dropped e-wallets because PayCools' e-wallet checkout kept failing (customers can still scan the QR Ph code with GCash or Maya), and cards are not accepted online. Over-the-counter payments (for example 7-Eleven) are left out because they can take hours to clear, longer than the 15-minute hold. **Pay** sends the choice to `POST /orders/:orderKey/payment` and takes the customer to PayCools' checkout page, which opens on that method. Bank details are entered only on PayCools' page or in the customer's own banking app (NFR2).

**Changing the payment method.** PayCools' page has no link back, but the browser's Back button returns to Form 4, where the customer can pick another method; the server closes the previous checkout first, so an order can never be paid twice. Each change uses one of the 3 tries, so after the first try the intro line says so: "Back from the payment page? Choose another way to pay, or the same one again. You can change it 1 more time." (or "This is your last try for this order."). Some browsers, such as Safari on iPhone, show the page from memory after Back, exactly as it was left; the page notices (`pageshow`) and checks the order again, so the step, timer, and tries left are always current.

**No tries left, or no time left.** When all 3 tries are used, Form 4 shows **You've Used All 3 Payment Tries** instead of the tiles, with **Start A New Order**, **Check My Payment** (the confirmation page, in case the last try went through), and **Back To Home**. **Start A New Order** first calls `POST /orders/:orderKey/release`, so the held case goes straight back into stock, and stops the old order's timer. If the 15 minutes are up, Form 4 and a reload both show **Your Hold Has Ended** right away, even before the server's once-a-minute sweep marks the order expired.

**Confirmation page (`/payment`, FR16, FR18, E12, Step 12d).** PayCools sends the customer back to `public/payment.html` (Express serves it at `/payment`), styled by `confirmation.css` on top of `order.css`. The page reads the order key and token from `sessionStorage`, which survives the trip to PayCools in the same tab, and asks the server for the order every 3 seconds. Only the payment callback (or the expiry sweep's reconciliation) marks an order Paid; the page never decides that.

The layout matches the order page: the same header, the state on the left, and a set-size case panel on the right (on phones, a smaller case above the state). The panel shows the customer's own case: their phone's drawing (with the Magnetic ring for a Magnetic case) and the design they approved, which the order page keeps in `sessionStorage`. If the design is not there, the plain drawing shows with the price and case type. The case stays hidden until the server says which phone it is, so it never shows the wrong shape first. On computers, the left column is as tall as the panel and the support line sits at its bottom, so both columns end on the same line.

- **Paid:** "Salamat! Your Case Is Confirmed", then:
  - the confirmation number on its own card with a **Copy** button (it says "Copied" for 2 seconds) and the order ID. The number comes from the database, so it shows even if the confirmation email failed (NFR4).
  - the case, the amount paid, how they get it, and the address for delivery orders.
  - a three-step progress rail (Paid, Printing, Ready For Pickup or Out For Delivery) that follows the order's status, in the stepper's colors.
  - where to pick it up, or a delivery note, with "Ready within 3 days" marked in the code as a placeholder until VClub confirms the timing.
  - **Design Another Case**, which clears the finished order from the tab first (otherwise the order page would send the customer back here), and **Get Directions** for pickup orders.
- **The celebration:** the first time a tab sees the order paid, the case swings in on its vertical axis and settles flat, a "Confirmed" badge pops in centered on its bottom edge, a few pastel sparkles fade out, and the details rise in a short wave. It uses only transform and opacity, plays once per order (not on every reload), and with **Reduce Motion** everything only fades in.
- **Checking:** "Confirming Your Payment", with a calm sliding bar.
- **Not paid after about a minute:** "We Haven't Received Your Payment Yet", with **Try Paying Again** (back to Form 4, only if attempts are left and the hold is still on) and **Keep Waiting**.
- **Expired:** "Your Hold Has Ended" and "No payment was taken", with the case faded.
- **Another browser or tab:** without the order's token, the page cannot look the order up, so it says "We Can't Find Your Order Here" and points to the confirmation email, showing the iPhone 17 base case, faded, and no order details.
- **Support contact** from `GET /support` is shown on every state (FR18).

The short states sit a third of the way down the column with a line icon, so the page doesn't look empty. Headings and paragraphs keep their last words together, and on phones the order ID and the pickup hint get a line each. Checked on desktop and at 375 pixels wide for every state, using fake server answers for the states a real payment is needed to reach, plus a real order lookup on the local server.

`public/js/storage.js` keeps the order in `sessionStorage` for both `order.js` and `payment.js`, so both pages read and write it the same way.

Tested on PayCools UAT: Form 4 listed QR Ph, e-wallet, online banking, and card (cards and then e-wallets were later removed at the owner's request); the checkout opened on QR only; and after a simulated payment the callback marked the order Paid and the return page showed the confirmation number.

### Order Token

Customers do not have accounts, so each order gets a secret token instead. When the order is created, the server makes a random 32-byte token, returns it to the browser once, and stores only its SHA-256 hash in `customer_order.access_token_hash`. Every later request about the order (lookup, design upload, payment) must send the token in the `X-Order-Token` header. A wrong token returns the same 404 as a missing order, so order numbers cannot be probed.

### Design Upload

The design file goes straight from the browser to the private S3 bucket, not through the server:

1. The browser sends the file type and size. The server checks them, checks that the order is still open and has no design, and returns a pre-signed upload link. The link works for 5 minutes, for one file name, and only with the content type it was signed for.
2. The browser uploads the file to S3 with that link.
3. The browser tells the server the upload is done. The server downloads the file from S3 and reads its real type and pixel size from the file itself, never from what the browser reported. It deletes files that are not a real PNG or JPEG or are below 1280 x 720, then saves the design row in a transaction that re-checks the order.

A saved design is final (FR6, BR4). The front end asks the customer to confirm before saving.

### Expiry Sweep

While the server is running, it runs the expiry sweep every minute. The sweep finds up to 100 orders still in Awaiting Payment whose 15-minute hold has run out and handles each one in its own transaction, so one slow PayCools call or one failure does not hold up or undo the others (FR10, FR13, BR3, BR5). For each order it:

1. Locks the order again and checks that it is still overdue and Awaiting Payment. If the payment endpoint or the payment callback is working on it right now (`FOR UPDATE SKIP LOCKED`), the order is left for the next sweep.
2. If the latest payment attempt is still pending, looks up its checkout in PayCools before doing anything else:
   - **Not paid:** closes the checkout so the customer cannot pay for an order that no longer exists, and marks the attempt `failed` with the reason `checkout_expired`.
   - **Already paid** (a transaction marked `COMPLETE`): the callback never arrived, so the sweep completes the order itself (see Reconciliation below).
   - **Being paid right now** (a transaction marked `PENDING`, for example the customer is inside their banking app): leaves the order alone and checks again on the next sweep, because a payment started before the hold ended is allowed to finish (BR7).
   - **PayCools cannot be reached:** leaves the order unchanged and tries again on the next sweep.
3. Sets the order to Order Expired with the reason `payment_attempts_used_up` if all 3 attempts were used, or `hold_timer_expired` otherwise.
4. Releases the held unit and records the change in the status history.
5. After the transaction commits, emails the customer that the order expired (see Order Expired Email below).

**Early release.** The same steps also run for one order before its hold is over, through `POST /orders/:orderKey/release`, but only when all 3 payment attempts are used (the customer chose to start a new order). The order expires with the reason `payment_attempts_used_up` and a note that it was released early, and the case is back in stock right away. If PayCools shows the last attempt was paid after all, the order is completed instead.

Expired orders are kept, not deleted. The server logs how many orders were expired, reconciled, or left for the next sweep. On AWS, EventBridge Scheduler runs the same code (`runSweep` in `src/jobs.js`) every minute.

**Reconciliation.** The payment callback is the normal way an order becomes Paid. If it never arrives (for example the server was down while PayCools retried), PayCools' record still lists a completed transaction. When the sweep finds one, it marks the order Paid with the same shared function the callback uses (`markOrderPaid` in `webhooks.js`), saves PayCools' `transactionId` as the payment's `provider_payment_id`, and adds the history note "Payment confirmed by the expiry sweep because the callback did not arrive." If the callback arrives later anyway, it finds the order already Paid and changes nothing. This was tested on PayCools UAT: a simulated payment with no callback was completed by the sweep. One known simplification: a reconciled order's `paid_at` is the time the sweep ran, not the time the customer paid; PayCools' own `returnTime` could be used instead.

To run the sweep once by hand:

```bash
node scripts/run-sweep.js
```

### PayCools Client

`src/paycools.js` talks to the PayCools checkout ("cashier counter") API. It is the only part of the app that talks to the payment provider (FR12): payment attempts and the expiry sweep call its functions instead of calling PayCools directly.

| Function | Does |
|---|---|
| `createCheckout(...)` | Creates a hosted checkout for one payment attempt (`mchOrderId`, amount in centavos, customer name, email, and mobile, expiry in seconds, notify and redirect URLs) and returns its `checkoutId`, `checkoutUrl`, status, and expiry time |
| `queryCheckout(id)` | Returns the checkout's status (`PENDING`, `CLOSED`, ...) and its list of transactions |
| `closeCheckout(id)` | Stops the checkout from accepting payment |
| `buildSignString(fields)` | Builds the text PayCools signs: drops `sign` and empty values, sorts the keys A to Z, and joins them as `key=value&key=value` |
| `pesosToCentavos(pesos)` | Turns a database amount such as `"599.00"` into `59900` |
| `findPaidTransaction(checkout)` | Returns the checkout's transaction marked `COMPLETE` or `COMPLETED` (the docs use both), or `null` |
| `hasPendingTransaction(checkout)` | True if a transaction is still `PENDING`, meaning the customer is paying right now |
| `toPaycoolsMobile(phone)` | Turns a phone number into a format PayCools accepts, for example `+63 917 555 0100` into `+639175550100` |

How a request works:

- Every request is a POST with the same body: `{ appId, sign, param }`, where `param` is the real request as one JSON string.
- `sign` is a **SHA256withRSA** signature, in base64, of `appId=<app id>&param=<that JSON string>`, made with the private key at `PAYCOOLS_PRIVATE_KEY_PATH`. PayCools checks it with the uploaded public key. This format was confirmed against PayCools UAT.
- The private key is read from its file once and is never logged. Neither is the signature.
- PayCools returns its own result code in the body. `1000` means success, and anything else throws a `PaycoolsError` with the code and message, for example `1003` (signature invalid) or `1012` (repeated `mchOrderId`). A status of `null` with the code `unreachable` means PayCools did not answer within 10 seconds.
- PayCools rejects a repeated `mchOrderId`, so the same checkout can never be created twice.

### Payment Attempts

One payment attempt is one PayCools checkout, and an order gets up to 3 (BR3). `POST /orders/:orderKey/payment` runs in one database transaction:

1. Lock the order row (`SELECT … FOR UPDATE`), so two clicks on Pay cannot start two attempts at once.
2. Check that the order is still Awaiting Payment inside its 15-minute hold and has a saved design.
3. Count the attempts used. Payment rows are never deleted, so the latest `attempt_number` is the count.
4. If the previous attempt is still pending, look up its checkout first. If the customer already paid it or is paying it right now, stop with 409 and wait for the result. Otherwise close the checkout and mark the attempt `failed` with the reason `checkout_replaced`.
5. Insert the new payment row (`provider = 'paycools'`, and `method` set to the chosen type, for example `qr`), so its idempotency key exists before PayCools is called. The callback later replaces `method` with the exact channel used, for example `qrph`.
6. Create the checkout and store its `CH…` ID in `payment.provider_checkout_id`.

PayCools details:

- **`mchOrderId`** is the payment's idempotency key without dashes: exactly 32 letters and numbers, unique for every attempt, even after the database is reset. PayCools rejects a repeated one, so an attempt can never create two checkouts.
- **The checkout ends with the hold.** `expireSeconds` is the time left on the 15-minute hold (at least 60 seconds), so the customer cannot pay after the held unit is released.
- **The chosen payment type** (FR7) is checked against `/payment-methods` and sent as `channelTypeList`, so the checkout page opens on that method only.
- **Customer details** go to PayCools as required: name, email, and the mobile number in PayCools' format (`toPaycoolsMobile`).
- **One return address.** PayCools has a single `redirectUrl`, so the customer always comes back to `<PAYMENT_RETURN_URL>` (`/payment`), and that page checks the order's status to show the result (see Payment and Confirmation Pages).
- **Notify URL.** `PAYCOOLS_NOTIFY_URL` is where PayCools sends the payment callback (`/webhooks/paycools`). If it is not set, a placeholder is used and paid orders are completed by the expiry sweep's reconciliation instead.

If PayCools cannot be reached, the whole transaction rolls back, so the customer does not lose an attempt to an outage. When the hold ends, the expiry sweep closes any attempt that is still pending.

### PayCools Payment Callback

When a payment succeeds, PayCools sends a callback to `POST /webhooks/paycools`: a flat JSON body with `eventName`, `mchOrderId`, `checkoutId`, `transactionId`, `transactionStatus`, `amount` in centavos, `channelCode`, and `sign`. Only a verified callback (or the expiry sweep's reconciliation) can mark an order Paid; the customer coming back to the return page proves nothing.

**Signature check (NFR1).** `sign` is the SHA-1, in hex, of the same sorted `key=value&...` string used for requests (without `sign` and empty values), followed by `&secret=<PAYCOOLS_SECRET_KEY>`. The server rebuilds it and compares in constant time. A missing or wrong signature returns 401 before anything touches the database. Only PayCools and the server know the secret, so a forged callback cannot pass. This format was confirmed with a real PayCools UAT callback.

**Processing** runs in one database transaction (`handlePaycoolsCallback` in `webhooks.js`):

1. Save the callback in `webhook_event`. PayCools callbacks have no event ID, so `<eventName>:<transactionId>` is used; a repeated callback is skipped and answered with `duplicate`.
2. Anything other than `checkout.payment.success` with status `COMPLETE` (for example `checkout.payment.failed`) is stored, marked processed, and answered with `ignored`. The attempt stays pending, so the customer can try again.
3. Find the payment attempt by `checkoutId`. The callback's `amount` must equal the attempt's price in centavos; if not, nothing changes and the server logs that the payment needs review.
4. Lock the order. If it is no longer Awaiting Payment (for example the sweep already completed it, or it expired), nothing changes, and a refund is logged if the payment was not already recorded.
5. Otherwise `markOrderPaid` turns the hold into a sale with PayCools' `transactionId`, and the channel the customer used (for example `qrph` or `bpi`) is saved in `payment.method`.

Every handled callback gets 200 with `{"code":1000,"msg":"success","data":{}}`, and the confirmation email is sent after that reply (NFR4). Only an unexpected error returns 500, which makes PayCools send the callback again. The server logs one line per callback (`PayCools callback: <event> -> <result>`) and never logs the body or signature.

Tested on PayCools UAT: a forged callback through the tunnel got 401, a real simulated payment was marked Paid within seconds, a replay of that real callback was answered `duplicate`, and a signed failed callback was `ignored`.

The hold timer is not checked in the callback: a payment that started before the hold expired is completed even if the callback arrives later (FR13).

**Order ID and confirmation number** are created only after payment succeeds (FR15). The order ID is `PCL-` (for Phone Case Lab) plus the order key padded to 6 digits (for example `PCL-000007`). Orders paid before the rename keep their `VC-` IDs. The confirmation number is 8 random characters from a set without look-alike characters (no `0`, `O`, `1`, `I`, or `L`), so customers can read it out without mistakes.

### Confirmation Email

Once an order is Paid, the customer gets a plain text email from Amazon SES with the order ID, confirmation number, phone model, total paid, fulfillment (pickup at 📍Ayala Malls Fairview Terraces, UG Floor, or delivery to their address), and the support contact (FR17, FR18).

The email never decides whether an order is valid (NFR4):

- It is sent only after the payment transaction has committed: by the payment callback route after it has answered PayCools, and by the expiry sweep after reconciling an order.
- `sendConfirmationEmail` never throws. If SES fails, it logs the error and the order stays Paid.
- A successful send is recorded in `customer_order.confirmation_email_sent_at`. An empty value means the email has not gone out yet.
- Every 15 minutes the server retries paid orders whose email has not been sent (E14). It skips orders paid in the last 5 minutes so it does not race the first send. On AWS, a second EventBridge Scheduler schedule runs it.
- Failure logs show the order key and the SES error type only, never the customer's email address.

### Order Expired Email

When the expiry sweep expires an order, the customer gets a plain text email from Amazon SES that names the phone model, explains why the order expired, says no payment was taken and the held case was released, invites them to order again, and gives the support contact (BR16, FR10, FR18). The reason comes from `customer_order.expiry_reason`:

| Reason | Shown in the email as |
|---|---|
| `hold_timer_expired` | the payment was not completed within 15 minutes |
| `payment_attempts_used_up` | all 3 payment attempts were used without a successful payment |

Like the confirmation email, `sendExpiryEmail` runs only after the expiry has committed, never throws, and logs only the order key and the SES error type. If the send fails, the order stays expired and the sweep moves on to the next order. The expiry email is sent once and not retried: the customer was not charged, so a missed notice is low risk, and the schema has no column to track it.

### Staff Sign-In

Employees and admins sign in with Amazon Cognito, not with an order token. Their accounts live in Cognito, not in the database (FR26).

1. Cognito signs the user in and returns an **access token**, a signed JWT that holds their user ID (`sub`) and groups (`cognito:groups`).
2. The browser sends it with every staff request as `Authorization: Bearer <token>`.
3. `requireStaff(groups)` in `auth.js` runs before each staff route. It checks Cognito's signature, the expiry time, and that the token was made for this app client (`aws-jwt-verify`), then checks the user's group.
4. **401** means not signed in or the token is not valid. **403** means signed in but not in an allowed group. The order queue and status updates allow `employee` and `admin` (BR2); inventory changes will allow `admin` only (BR17).
5. The route gets `req.staff` with the user ID and role. The user ID is what status updates will save in `order_status_history.changed_by_user_id`.

On AWS, the same check in Express protects the staff routes. A second check at API Gateway (a JWT authorizer) could be added to `template.yaml` later; the Express check stays either way.

**Staff pages sign-in.** The staff pages in `public/console/` (opened at `/console/`) sign staff in with Cognito **managed login**, using the Authorization Code flow with **PKCE**:

1. Before leaving the page, `console.js` makes a random `state` and a random `code_verifier`, keeps them in `sessionStorage`, and sends the browser to Cognito's sign-in page with the verifier's SHA-256 fingerprint (`code_challenge`).
2. The staff member signs in on Cognito's own page, so the staff pages never see the password. Cognito also handles first-time password changes and forgotten passwords.
3. Cognito sends the browser back to `/console/callback.html` with a one-time `code`. The page checks that `state` matches (a faked return link is refused), then trades the `code` and `code_verifier` for tokens. A stolen `code` is useless without the verifier, which never left the tab.
4. The tokens are kept in `sessionStorage` for that tab only and are treated as expired a minute before they really expire; after that, the page signs in again. Every staff API call sends the access token, and the server checks it exactly as above.
5. **Sign out** clears the tokens and goes through Cognito's logout page, which ends the Cognito session too.

The header shows the signed-in email (read from the ID token for display only) and the role from `GET /staff/me`. An account in neither group sees "does not have staff access." There is no client secret: the app client is a public single-page-app client, which is why PKCE is used.

### Order Queue

Employees and admins see orders in two views (FR19, FR24):

- **The queue** (`GET /staff/orders`) lists orders that still need work: Paid, Printing, Print Failed, Ready for Pickup, Awaiting Courier, and Out for Delivery. The oldest paid order comes first, so the earliest customers get their cases first. The list shows only what is needed to choose the next order (order ID, status, name, model, and pickup or delivery); contact details are left out until an order is opened. `?status=` lists finished or expired orders instead, for example when a customer contacts support.
- **One order** (`GET /staff/orders/:orderKey`) has everything needed to make and hand over the case: the customer's contact details, pickup or delivery address, the design with its crop settings, and every status change from `order_status_history`.

Orders still in Awaiting Payment never appear: an order joins the queue only after payment succeeds (BR14), so the details route returns 404 for them.

The design bucket stays private. Instead of the S3 key, staff get a pre-signed download link that works for 5 minutes and saves the file under the order ID (for example `PCL-000016.png`), so each file is easy to match to its order. On AWS, these links will be signed with the Lambda function's temporary role credentials instead of the IAM user's keys.

### Staff Queue and Order Pages

The staff pages at `/console/` use the API above after the staff member signs in. Step 12e redesigned them in the Phone Case Lab look (`console.css`), kept calm for all-day use: quick presses and a short fade when a filter changes, nothing more.

- **Header.** The logo with "Staff Console", **Order Queue** and **Inventory** tabs (the current page underlined in brand blue, `aria-current="page"`), the signed-in email, a small **Admin** or **Employee** badge, and **Sign Out**. On phones and tablets the email is hidden so everything fits; the badge stays.
- **Queue (`/console/`).** Six count tiles show what the orders need next and filter the list: **Needs Work** (all of them), **To Print** (Paid), **Printing**, **Print Failed**, **Ready For Pickup**, and **Delivery** (Awaiting Courier and Out For Delivery). The **Finished Orders** menu shows Order Completed, Pickup Unclaimed, Delivery Failed, or Order Expired, for support calls. Each row shows the order ID, the case (phone, Normal or Magnetic, and machine code), the customer, pickup or delivery, a colored status badge, and **Waiting**: the time since payment (or since printing finished, once it has). An order still waiting to print after 2 hours turns amber with "Over 2 hours". The whole row opens the order. An empty list shows "All Caught Up". The page refreshes every 30 seconds, but not while the tab is hidden, so new paid orders appear without reloading.
- **Status colors.** Blue for work to do (Paid, Printing), green for ready or done, red for problems (Print Failed, Delivery Failed, Pickup Unclaimed), lilac for delivery steps, and grey for closed orders.
- **One order (`/console/order.html?key=…`).** The order ID with its status badge and paid time, a **Next Step** card with the status buttons, and a **Customer And Order** card with the contact and fulfillment details, the case and machine code, the price, the confirmation number, and the times. On the right, the customer's design is shown **on the phone's own case drawing** (with the Magnetic ring for a Magnetic case), with its size and a **Download Design** button (the link works for 5 minutes), so staff can check it matches the slot before printing. The case panel starts level with the order ID and ends exactly at the bottom of the Customer And Order card. **Status History** runs full width underneath as a timeline: each change with its time, who made it, where it came from, and any note.
- **Next step buttons.** The page shows a button only for each move in `allowed_next`, with plain labels such as "Start Printing", "Print Complete: Ready For Pickup", "Handed To Courier", or "Delivered". Failure buttons are red. `allowed_next` comes from the same rules the server uses to check every change (`allowedNextSteps` in `orderStatus.js`), so the buttons and the server cannot disagree, and the server still checks every change (BR15).
- **Confirm first.** Every button opens a small dialog before anything changes. Print Failed and Delivery Failed require a note. For "Customer Picked Up", the dialog shows the confirmation number so staff can check it before handing over the case.
- **Two people at once.** If someone else changed the order a moment earlier, the server answers 409; the page reloads the order and explains what happened, so a step is never recorded twice.
- **Times** are shown in Philippine time (`Asia/Manila`), where the business works. Everything from the server is put on the page with `textContent`.

Tested: the queue and its filters, a full pickup from Paid to Order Completed, and two tabs changing the same order (the second got the 409 and refreshed).

**Polish (keyboard and screen readers, phones, dropped connections):**

- **The filter is kept.** The queue keeps the chosen tile or finished status in the address (for example `/console/?status=print_failed`), and **Back To The Queue** returns to it, so reloading or going back shows the same list.
- **The newest answer wins.** Each queue request is numbered, and an older answer that arrives late is ignored, so a slow refresh can never show the wrong list under a new filter.
- **Focus after a change.** The clicked button disappears once the order moves on, so the page says what changed (for example "Changed to Printing.") in a status line that screen readers read, and moves focus to the order heading. The next Tab goes to the new next-step button.
- **Design link refreshed.** The design link works for 5 minutes. If staff click **Download Design** on an older link, the page first gets a fresh one and then downloads.
- **Old tabs catch up.** When staff come back to an order tab after more than a minute, the page reloads the order (but not while the confirm dialog is open, so a note being typed is not lost).
- **Dropped connection.** If a refresh fails, the old rows or order stay on screen with "may be out of date", and every staff page reloads by itself when the connection comes back.
- **Phones and tablets.** Below 1024 pixels, each table row becomes a card, so nothing scrolls sideways: a queue card shows the order ID and status, then the case and waiting time, then the customer and pickup or delivery. The tiles go to 2 or 3 per row, the order page stacks (heading, next step, case, details, history), its Next Step buttons go full width one per row on phones, and the dialogs fit the screen.
- **Visible focus.** Links, tiles, and buttons get the blue focus ring, and a focused queue row is outlined as a whole.

Tested: a fast filter change on a slow network, the filter kept after Back and reload, focus on the heading after a change (checked with `document.activeElement`) and Tab reaching the next button, a download after more than 4½ minutes, a second tab catching up, the queue offline and back online, and the queue and inventory pages at 375 pixels wide.

### Staff Inventory Page

`/console/inventory.html` shows the stock in every machine slot, using the inventory API below, with **one row per phone** and its **Normal Case** and **Magnetic Case** slots side by side (58 rows for the 80 slots).

- **Everyone can view.** Each slot shows a meter that fills up to its capacity with "5 of 7" (plus "· 1 held" when cases are held for customers who are paying), what is left (a red **Sold Out** badge, an amber badge for 1 or 2 left, or the plain count), and a small line with its machine code, price, "Not Offered" if customers cannot order it, and when the stock last changed. A phone without one of the case types says "No Magnetic Slot" or "No Normal Slot". Brands are grouped with a heading row such as "Apple · 22 Phones · 38 Slots".
- **Finding slots.** Three tiles count slots and filter the table: **All Slots**, **Sold Out**, and **Low Stock** (1 or 2 left). With Sold Out or Low Stock chosen, a phone shows when either of its slots matches, and the other slot fades back. A search box finds a phone by name or machine code ("+" can be typed as "plus"), and brand chips narrow it to one brand. On phones, the chips scroll sideways in one row, and each phone becomes a card with its two slots stacked.
- **Only the admin can change stock (BR17).** Admins see an **Adjust** button on each slot; employees see the table with a note that only the admin can change stock. Hiding the button is only for clarity: the server still refuses an employee's change with 403.
- **Add or remove, with a reason.** The dialog takes an amount from −1000 to 1000 (not 0), such as `+10` for a new shipment or `-1` for a blank case used in a reprint, and a required reason of up to 200 characters. After saving, the page shows the change, for example "Galaxy S24, Magnetic: 0 → 3 in the slot.", and reloads the table.
- **Never below held units.** If a change would leave fewer units on hand than are held, the server answers 409; the page shows its message, reloads the table, and updates the counts in the dialog that is still open, so the admin can try a valid amount.
- **Keyboard.** After a save, the table is rebuilt and focus goes back to the same slot's **Adjust** button.

Tested: the employee view is read-only, empty input shows both errors, +3 took a model from 0 to 3 on hand and was logged, and with 1 unit held, −3 was refused with the 409 message while −2 saved (3 → 1, now 0 available in red).

**Step 12e testing.** The redesigned staff pages were checked with fake staff data at 1440, 1024, and 768 pixels wide and at 375 pixels (the real Cognito sign-in can only be tested by a staff member): the tiles, the Finished Orders menu, the waiting times, the order page panel lining up with the details card, the Sold Out and Low Stock filters, search, brand chips, the employee's read-only view, the Adjust dialog, and no sideways scrolling or console errors.

### Order Status Updates

Staff move an order through the State Model one step at a time. `orderStatus.js` keeps the allowed moves in a transition map, and the server refuses every other move with 409 (BR15):

| From | Staff may move it to |
|---|---|
| Paid | Printing |
| Printing | Print Failed, or print complete: Ready for Pickup (pickup orders) or Awaiting Courier (delivery orders) (BR11) |
| Print Failed | Printing (the reprint, the only backward move) (BR12) |
| Ready for Pickup | Order Completed |
| Awaiting Courier | Out for Delivery |
| Out for Delivery | Order Completed, or Delivery Failed (BR13) |

- **System-only statuses:** Paid and Order Expired are set by the payment callback and the expiry sweep, and Pickup Unclaimed only by the daily pickup check. Final statuses have no moves at all.
- **Timestamps:** print complete sets `print_completed_at`, which starts the 7-day pickup window (BR8), and Order Completed sets `completed_at`.
- **Who made the change:** every move adds a row to `order_status_history` with `changed_by_type` (`employee` or `admin`) and the Cognito user ID (NFR7). Print Failed and Delivery Failed need a note so support knows what happened.
- **Two employees at once:** the order row is locked before its status is checked, so if two people click at the same time, the second request sees the new status and gets 409 instead of recording the move twice. The 409 lists `allowed_next`, so a page can show only the buttons that work.
- **Inventory:** status updates do not change stock; the unit already left `units_on_hand` at payment. A reprint that uses an extra blank case is an inventory adjustment by the admin.

### Daily Pickup Check

A pickup order that is not collected within 7 days of print complete becomes Pickup Unclaimed, a final status, and the customer must contact support (FR22, BR8, E9). While the server is running, the check runs once at startup and then every 24 hours, so it is not skipped when the local server is not up for a full day. On AWS, a daily EventBridge Scheduler schedule runs it.

The whole check is one SQL statement (a data-modifying CTE), so every change happens together or not at all:

1. **due:** finds up to 100 Ready for Pickup orders whose `print_completed_at` is more than 7 days ago and locks them. `FOR UPDATE SKIP LOCKED` skips an order an employee is updating at that moment, for example marking it picked up.
2. **moved:** sets those orders to Pickup Unclaimed and returns their keys.
3. **INSERT:** adds one `system` row per order to `order_status_history` with the note "Not picked up within 7 days of print complete."

If the check locks an order first, an employee's update waits, then sees Pickup Unclaimed and gets 409, because the status is final. The server logs how many orders were marked.

To run the check once by hand:

```bash
node scripts/run-pickup-check.js
```

### Inventory Admin

Employees and the admin can view stock (`GET /staff/inventory`), but only the admin can change it (BR17). This is the one staff route that allows the `admin` group alone, so an employee gets 403 (FR25).

- **Add or remove, never set.** The admin sends a change such as `+10` for a new shipment or `-1` for a blank case used in a reprint, not a new total. The database applies it as `units_on_hand = units_on_hand + change`, so a sale that lowers stock while the admin is typing is never overwritten.
- **Per slot, never below held units or above the slot.** Stock is counted per machine slot (one phone and one case type). The UPDATE only matches if `units_on_hand + change >= units_held` and the result fits the slot's capacity of 7, checked in the same statement that saves it. A case held for a customer who is paying right now can never be removed, on hand can never go below 0, and a slot can never be loaded with more than it holds. If nothing is updated, the server returns 409 with the current counts and the capacity; a slot that does not exist returns 404.
- **Slots without stock yet.** A slot can exist before it has an inventory row (for example a newly added one, like the iPhone Air Magnetic slot in the sample data). The stock list uses a `LEFT JOIN` so such a slot still appears, with 0 on hand, 0 held, and 0 available. On the first adjustment, the server creates its empty row (`INSERT … ON CONFLICT (product_id) DO NOTHING`, so two admins at once cannot create two rows) and then applies the change, so every slot ends up with exactly one inventory row, as the data dictionary requires.
- **A reason for every change.** The schema has no inventory history table, so each change is written to the server log with the amount, the new on-hand count, the admin's Cognito user ID, and the reason. On AWS these logs go to CloudWatch. An inventory history table is a possible future improvement.

## X. Deployment To AWS

The site runs as two copies (stages) from the same code: **staging** at `staging.phonecaselab.net`, hidden behind a gate for testing, and **live** at `phonecaselab.net` and `www.phonecaselab.net`. Each stage is one AWS SAM stack described by `template.yaml`, in **US East (Ohio) us-east-2**.

### How It Fits Together

```
Browser ──► CloudFront (the site's address, HTTPS)
              ├── pages, CSS, JS, images, fonts ──► private S3 site bucket
              └── /orders*, /phone-models, /case-products/*, /payment-methods,
                  /support, /console-config, /staff/*, /webhooks/* ──► API Gateway ──► Lambda (the Express app)
EventBridge Scheduler ──► Lambda: hold sweep (every minute), email retry (every 15 minutes), pickup check (daily)
Lambda ──► Neon (Postgres) · designs bucket · SES · Cognito · PayCools
```

- **Same code as the laptop.** `src/lambda.js` wraps the Express app with `serverless-http`, and the three jobs live in `src/jobs.js`, which `server.js` also uses. `npm run dev` works as before.
- **Secrets.** The database password and the PayCools app ID, secret key, and private key (its text) are encrypted parameters in SSM Parameter Store under `/phone-case-lab/<stage>/`. `src/secrets.js` loads them at a cold start, before the rest of the app loads. Nothing secret is in `template.yaml` or `samconfig.toml`.
- **Two regions on purpose.** Lambda and Neon are in Ohio. Cognito, SES, and the designs bucket are also in Ohio (`SERVICES_REGION`). The CloudFront certificate must be in **us-east-1**, as CloudFront requires.
- **Pages are cached, the API never is.** The pages use CloudFront's standard cache, and every deploy clears it. The API paths use their own policy (`ApiCachePolicy`) that caches nothing and passes the staff sign-in token (`Authorization`) through.
- **Clean URLs.** A CloudFront function maps `/payment` to `payment.html` and `/console/` to `console/index.html`, like Express's `extensions: ['html']`.
- **The staging gate.** The same CloudFront functions refuse every request without the gate cookie. Opening `https://staging.phonecaselab.net/?unlock=<GateSecret>` once sets it for 30 days. `/webhooks/*` skips the gate so PayCools can reach the callback, and staging sends `X-Robots-Tag: noindex`. A password prompt (basic auth) wasn't used because it shares the `Authorization` header with the staff sign-in. The live stage leaves `GateSecret` blank, which turns the gate off.

### One-Time Setup

1. **Domain.** `phonecaselab.net` is registered at GoDaddy, with its nameservers pointed at a Route 53 hosted zone in the Vclub Case Orders account. Renewals stay at GoDaddy.
2. **Certificate.** In ACM, region **us-east-1**, a public certificate for `phonecaselab.net` and `*.phonecaselab.net`, validated with DNS records in Route 53.
3. **Email.** In SES (Ohio), the domain `phonecaselab.net` is verified with Easy DKIM, plus a `_dmarc` TXT record (`"v=DMARC1; p=none; rua=mailto:<support email>"`). Emails are sent from `Phone Case Lab <orders@phonecaselab.net>`. Before launch, SES needs **production access**; until then it only sends to verified addresses.
4. **Database.** A Neon project in **AWS US East (Ohio)**, Postgres 16. Its default branch is the live database; a `staging` branch holds the test stock. Load them from the project folder with Docker running, using each branch's **pooled** connection string (it contains `-pooler`). The first command waits for the string to be pasted, without showing it:

   ```bash
   read -s NEON_URL && export NEON_URL
   ```

   ```bash
   for f in db/*.sql db/seed/catalog.sql; do echo "== $f"; docker compose exec -T -e NEON_URL db sh -c 'psql "$NEON_URL" -v ON_ERROR_STOP=1' < "$f" || break; done
   ```

   Create the `staging` branch in Neon after that, then load the sample stock into staging only:

   ```bash
   docker compose exec -T -e NEON_URL db sh -c 'psql "$NEON_URL" -v ON_ERROR_STOP=1' < db/seed/dev_seed.sql
   ```
5. **Secrets.** In Systems Manager Parameter Store (Ohio), four **SecureString** parameters under `/phone-case-lab/staging/` (and later `/phone-case-lab/live/`): `DB_PASSWORD`, `PAYCOOLS_APP_ID`, `PAYCOOLS_SECRET_KEY`, and `PAYCOOLS_PRIVATE_KEY` (the whole key file, which `pbcopy < ~/.vclub-keys/paycools_uat_private.pem` copies without showing it).
6. **Tools.** Install the AWS CLI and SAM, then sign in with the console session for the Vclub Case Orders account (`aws login --region us-east-2`) and check that `aws sts get-caller-identity` shows that account:

   ```bash
   brew install awscli aws-sam-cli
   ```
7. **Deploy settings.** Copy `samconfig.example.toml` to `samconfig.toml` and fill in the blanks for the stage. Each line says where its value comes from. A value with spaces needs single quotes inside the double quotes, like `"SupportPhone='0917 123 4567'"`.

### Deploy

```bash
npm run deploy:staging
```

`scripts/deploy.sh` bundles the server (`npm run build:lambda`), runs `sam deploy` (it lists the changes and asks before creating anything), builds and uploads the site (`npm run build:site` and `aws s3 sync`), and clears CloudFront's cache. The first deploy takes about 5 to 15 minutes, mostly for CloudFront. `npm run deploy:live` does the same for the live stage.

**After the first deploy of a stage:**
- In Cognito, add the stage's `https://<domain>/console/callback.html` as an allowed callback URL and `https://<domain>/console/` as an allowed sign-out URL.
- In PayCools, use the stage's `https://<domain>/webhooks/paycools` as the callback address (the template already sends it with each checkout).
- In the designs bucket's CORS settings, add `https://<domain>` to `AllowedOrigins`.

**If a first deploy fails:** CloudFormation rolls back, and the stack stays in `ROLLBACK_COMPLETE` (or `ROLLBACK_FAILED`). Delete it before trying again:

```bash
aws cloudformation delete-stack --stack-name phone-case-lab-staging --region us-east-2
```

```bash
aws cloudformation wait stack-delete-complete --stack-name phone-case-lab-staging --region us-east-2
```

### Good To Know

- **The account's organization rules.** The account belongs to an AWS Organization set up through AWS Settings. Its service control policy (`AdvancedModeRegionRestrictionSecurityControlPolicy`) allows only Ohio, us-west-2, and global services in us-east-1, which is why everything is in Ohio. The `BudgetsSpendLimit…` policies from the old Free plan spend limit exist but aren't attached.
- **Neon and the per-minute sweep.** The hold sweep queries the database every minute, so the database never sleeps. That likely uses more compute than Neon's free plan includes. Before launch, either pay for Neon or change the sweep to run only while orders are on hold (`SweepSchedule` in `template.yaml` already sets how often it runs).
- **Costs.** At this traffic the site should cost about a dollar or two a month, mostly the Route 53 hosted zone, plus SES at about $0.10 per 1,000 emails. A monthly budget alert in Billing sends an email if spending gets close to the limit.

## XI. Current Status

- **Initial files (done):** Business problem, stakeholders, requirements, business rules, main transaction, exception paths, architecture, data dictionary, all design diagrams, PostgreSQL in Docker with all 7 tables and their constraints, and each business rule tested, Node.js server with Express, the phone model list and stock check endpoints, order creation with the 15-minute stock hold and row locking, the connection to a private Amazon S3 bucket through a least-privilege IAM user, the secret per-order token with the order lookup endpoint, design upload through pre-signed S3 URLs with server-side image checks, the PayCools client that signs requests with an RSA key, the payment endpoint that starts up to 3 PayCools checkout attempts per order, the PayCools payment callback that verifies its signature, ignores duplicates, checks the amount, and marks the order paid with its order ID and confirmation number, and the expiry sweep that closes unpaid checkouts, expires orders with the right reason, releases their stock, and completes paid orders whose callback did not arrive, the confirmation email through Amazon SES with a retry for failed sends, the order expired email sent by the expiry sweep, staff sign-in with Amazon Cognito that checks the user's group on every staff route, the employee order queue with order details and a short-lived design download link, staff status updates that allow only the moves in the State Model and record who made each change, the daily pickup check that marks orders not picked up within 7 days as Pickup Unclaimed, and inventory admin with a stock view for staff and admin-only stock adjustments that never go below held units. Every server requirement (FR1–FR26) is built, apart from the browser parts of FR6 and FR16
- **Payments:** PayCools in its test (UAT) environment, tested end to end: checkout links, closing and expiring checkouts, the signed callback, and reconciliation by the expiry sweep. Going live needs PayCools production credentials, VClub's AML questionnaire, and a deployed HTTPS callback address.
- **Customer front end (done):** the landing page, Forms 1 and 2 with the 15-minute hold countdown, Form 3 with the phone-shaped crop and free editing tools, final-design confirmation, and direct upload to S3, and Form 4 with the payment method choice and the confirmation page with the copyable confirmation number. A customer can complete a whole order in the browser, and the Privacy Policy and Terms Of Service open in a dialog from the footer and the order form. Polished for keyboard and screen reader use, wider screens, and a dropped connection
- **Employee and admin pages (done):** sign-in and sign-out with Cognito managed login and PKCE, the page header with the signed-in role, the order queue with count tiles, the order page with confirm-first status buttons, the design on its case drawing, and a history timeline, and the inventory page with each phone's Normal and Magnetic slots and admin-only stock adjustments. Polished for keyboard and screen reader use, phones and tablets, and a dropped connection
- **Front-end redesign (done):** the design system, fonts, phone-case mockups, the style guide page, the landing page with the case wheel, the scroll-driven 3D scene, the visit panel with live hours and a map, the FAQ, the order page layout with the set-size, your Case panel, the brand-first phone picker with search, free design editing with a phone-shaped crop, same-size payment tiles, the machine's full catalog (58 phones in 80 slots) with series, Normal (₱500) and Magnetic (₱700) cases with their own stock, the case type on every order, a case drawing for every phone, the confirmation page with the customer's own case, the confirmation number card, the order's progress, pickup or delivery details, a one-time celebration, the staff console with a light header, count tiles that filter, tables that become cards on phones and tablets, the design on its case drawing, a history timeline, inventory by phone, the brand chevron on menus, the motion and accessibility review and its fixes (contrast, a page heading, skip links, Reduce Motion, and 320-pixel layouts), the spring-driven case wheel, the wider FAQ, the closing band's floating cases, and even spacing between landing sections.
- **Privacy Policy and Terms Of Service (done):** both documents in a dialog from the footer and the order form's consent line. Before launch: confirm the placeholders (date, retention periods, ready time, and the company email) and have them reviewed.
- **Rebrand to Phone Case Lab (done):** the new outline logo and tab icons, "Phone Case Lab / Your Case, Your Style" in every header, every page title and email, a cropped machine photo, and `PCL-` order IDs. Cards and then e-wallets were removed from payments, leaving two full-width payment tiles (QR Ph and online banking), the order page shows the iPhone 17 before a phone is chosen, and Form 4 now handles used-up tries, the end of the hold, and the Back button from PayCools. The company's legal name stays in the copyright and legal documents.
- **Deployment to AWS (in progress):** the domain, certificate, SES domain, Neon database, and secrets are set up, and the code is ready to deploy with one command (`npm run deploy:staging`): Lambda entry points, shared scheduled jobs, secrets from Parameter Store, site and Lambda build scripts, and a SAM template with CloudFront, the staging gate, and DNS. The first staging deploy waits on AWS turning on CloudFront for the account.
- **Next:** Deploy staging and test it end to end, then SES production access, PayCools production credentials, the owner's answers for the legal placeholders, and the live site