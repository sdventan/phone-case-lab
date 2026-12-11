# Phone Case Lab: Custom Phone Case Ordering

A full-stack ordering system for a custom phone case vending machine in the Philippines. Customers pick their phone, design and crop their case in the browser, and pay online. Staff print the case and hand it over at the machine or send it by courier.

Before this, a customer could only order by standing at the machine. This system lets them order from anywhere, while the business rules that keep stock and payments honest run on the server, not in the browser.

**Node.js · Express · PostgreSQL · plain HTML, CSS and JavaScript · AWS (S3, SES, Cognito, Lambda, API Gateway, CloudFront)**. It has 18 API endpoints, 8 tables, 17 business rules enforced on the server, 26 functional requirements, and a catalog of 58 phones.

---

![The landing page: "Your Case, Your Style", with a wheel of sample case designs](docs/screenshots/landing.webp)

<table>
<tr>
<td><img src="docs/screenshots/design-step.webp" alt="The design step: crop and edit a photo inside the phone's shape, with a live preview and the 15-minute hold timer"></td>
<td><img src="docs/screenshots/how-it-works.webp" alt="How it works: pick, design, crop and print, shown on a 3D case that turns as you scroll"></td>
</tr>
</table>

*Screenshots are from a local run with test data.*

---

## How An Order Works

1. The customer enters their details and chooses pickup or delivery.
2. They choose their phone. If the case is in stock, the server **holds one unit for 15 minutes** and creates the order.
3. They upload a photo and crop it inside their phone's exact shape. The image goes straight to a private S3 bucket.
4. They pay with QR Ph or online banking on PayCools' hosted checkout page, with up to 3 tries.
5. PayCools tells the server about the payment with a signed callback. Only then is stock taken, the order ID and confirmation number made, and the confirmation emailed.
6. Staff see the order in their console, print the case, and record each step until it's picked up or delivered.

If the customer doesn't pay in time, the hold is released and the order is kept as expired, with a reason. See the [workflow diagram](docs/03-system-design/workflow-diagram.png) and [state diagram](docs/03-system-design/state-diagram.png).

## Decisions Worth A Look

- **A stock hold that can't oversell.** Holding a case locks its stock row (`SELECT … FOR UPDATE`), so two customers can't both take the last one. The database also refuses to hold more units than are on hand (`CHECK (units_held <= units_on_hand)`), so even a bug in the app can't break the count.
- **Only the payment provider can mark an order paid.** Every request to PayCools is signed with an RSA key (SHA256withRSA). Incoming callbacks are checked with a timing-safe signature comparison, recorded once (`ON CONFLICT DO NOTHING`) so a repeated callback changes nothing, and checked against the amount that was charged.
- **A sweep that recovers lost callbacks.** Every minute, a job expires holds that are overdue. Before it does, it asks PayCools whether the order was really paid, and completes it if so. It uses `FOR UPDATE SKIP LOCKED`, so it never fights with a payment that is going through at the same moment.
- **Orders without customer accounts.** Each order gets a random 32-byte token that only the customer's browser has. The database stores just its SHA-256 hash, so a leaked database can't be used to open anyone's order.
- **Design files never pass through the server.** The browser uploads straight to private S3 with a short-lived pre-signed URL. The server then checks the file's real type, its size (10 MB at most) and its resolution (HD at least) before accepting it.
- **A staff console with real sign-in.** Staff sign in with Amazon Cognito's managed login and PKCE. The server checks the user's group (employee or admin) on every staff route. Status changes can only follow the [state diagram](docs/03-system-design/state-diagram.png), and each one records who made it.
- **Serverless on AWS from one template.** One AWS SAM template sets up Lambda behind API Gateway, the scheduled jobs in EventBridge Scheduler, and the DNS. A `Hosting` setting chooses how the pages are served: from a private S3 bucket behind CloudFront, or by the same Lambda behind an API Gateway custom domain, which needs no CloudFront. Switching is one line and a redeploy, and the address, the gate cookie and the payment callback stay the same. Secrets come from Parameter Store, staging sits behind a password gate that works in both modes, and `npm run deploy:staging` deploys everything.
- **Order Emails That Can't Be Abused.** The confirmation and expiry emails are HTML with a plain text copy, for pickup and delivery orders. Customers type their own name and address, so every value is escaped before it goes into the HTML, and it's tested with hostile input.
- **No front-end framework.** The pages are plain HTML, CSS and JavaScript with their own design system ([style guide page](public/styleguide.html)). They were reviewed for keyboard and screen reader use, Reduce Motion, and screens down to 320 pixels wide.

## Tech Stack

| Layer | Technology |
|---|---|
| Pages | Plain HTML, CSS and JavaScript, with Cropper.js for the crop step |
| Server | Node.js and Express. On AWS, Lambda behind API Gateway |
| Database | PostgreSQL 16 (Docker locally, Neon when deployed) |
| Files | Amazon S3 with pre-signed URLs |
| Payments | PayCools hosted checkout (QR Ph and online banking), tested in its test environment |
| Staff sign-in | Amazon Cognito (employee and admin groups) |
| Email | Amazon SES |
| Hosting | API Gateway or CloudFront (one setting), Route 53 and ACM, in one AWS SAM template |

## Run It Locally

You need Node.js 22 or later and Docker.

1. Install the packages and make your settings file:
   ```bash
   npm install
   cp .env.example .env
   ```
2. In `.env`, set the database lines (`DB_HOST=localhost`, `DB_PORT=5432`, and any `DB_USER`, `DB_PASSWORD` and `DB_NAME`). Set `COGNITO_USER_POOL_ID` to a value in Cognito's shape, such as `us-east-2_EXAMPLE00`, because the server checks it when it starts.
3. Start the database and load the tables, the phone catalog and the test stock:
   ```bash
   docker compose up -d
   set -a; . ./.env; set +a
   until docker exec vclub_db pg_isready -U "$DB_USER" >/dev/null 2>&1; do sleep 1; done
   for f in db/0*.sql db/seed/catalog.sql db/seed/dev_seed.sql; do docker exec -i vclub_db psql -U "$DB_USER" -d "$DB_NAME" < "$f"; done
   ```
4. Start the server, and open http://localhost:3000:
   ```bash
   npm run dev
   ```

That's enough to browse the site and start an order, up to the design upload. Uploading designs, paying, emails and staff sign-in need your own AWS and PayCools test accounts. The [build and setup guide](docs/BUILD-GUIDE.md) covers each one, and every API endpoint.

## How The Code Is Laid Out

| Folder | What's in it |
|---|---|
| `src/` | The server: routes (`app.js`), orders and the stock hold, designs, payments, the PayCools client and callback, staff routes, email, the staging gate, and the scheduled jobs |
| `public/` | The customer pages (landing, order, payment and confirmation, legal) and the staff console in `public/console/` |
| `db/` | One SQL file per table, with its constraints, plus the phone catalog and test stock in `db/seed/` |
| `docs/` | Requirements, business rules, architecture, data dictionary, exception paths and diagrams |
| `scripts/` | The site and Lambda builds, the deploy, and connection checks for PayCools, S3 and SES |
| `template.yaml` | The whole AWS setup, one copy per stage |

## Project Documents

The project was designed before it was built:
- **Requirements:** the [business problem](docs/01-project-foundation/business-problem.md), [stakeholders](docs/02-project-requirements/stakeholders.md), [requirements](docs/02-project-requirements/requirements.md), [business rules](docs/02-project-requirements/business-rules.md) and the [main transaction](docs/02-project-requirements/main-transaction.md).
- **Design:** the [architecture](docs/03-system-design/architecture.md), [data dictionary](docs/03-system-design/data-dictionary.md) and [exception paths](docs/03-system-design/exception-paths.md).
- **Diagrams:** the [use case](docs/03-system-design/use-case-diagram.png), [workflow](docs/03-system-design/workflow-diagram.png), [state](docs/03-system-design/state-diagram.png) and [payment sequence](docs/03-system-design/payment-sequence-diagram.png) diagrams, and the [presentation](docs/03-system-design/presentation-erd.png) and [design-specific](docs/03-system-design/design-specific-erd.png) ERDs.

## Status

Every customer and staff feature is built, and the site is deployed to a staging stage on AWS at its own domain. A full order works there end to end: the design upload, a payment in PayCools' test environment with the signed callback, the confirmation page and email, and the order in the staff queue. The sweep's recovery of lost callbacks is tested too.

It runs without CloudFront for now, because AWS hasn't finished verifying the account for it. The `Hosting` setting switches it back with one line. Before a public launch, the remaining work is a separate database for live, PayCools' production credentials, SES production access, and the final legal text.

## About

I study Management Information Systems at the University of Houston and Data Science at the Asian Institute of Management in Manila, and I've worked on both sides of that line: research and strategy at KPMG and Cebu Pacific, and software for VClub Vending, a vending business in the Philippines. I'm happiest when messy data has to become something a coach, a manager or a customer can actually use.

Built by Stephen Ventanilla. The test data is made up; no customer records are part of this repository.
