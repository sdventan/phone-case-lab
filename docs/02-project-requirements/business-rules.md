# Business Rules

Business rules translate VClub's policies into decisions the system must enforce on the server. They decide whether a transaction may proceed and what happens when it does.

### Eligibility and Authorization

| ID | Rule (IF / THEN) | Effect | System behavior or control |
|---|---|---|---|
| BR1 | IF a phone model is not supported by VClub, THEN it cannot be ordered. | Permission | Form 2 lists supported models only (FR1). The server rejects any other model (NFR3). |
| BR2 | IF a user is not signed in as an employee or admin, THEN they cannot view orders or change order statuses. | Permission | Sign-in required for the order queue; the user must be in the employee or admin Cognito group (FR24, FR26). |
| BR17 | IF a user is not signed in as an admin, THEN they cannot change inventory. | Permission | Inventory updates require the admin Cognito group; employees are refused (FR25, FR26). |

### Limits and Thresholds

| ID | Rule (IF / THEN) | Effect | System behavior or control |
|---|---|---|---|
| BR3 | IF a customer has used 3 payment attempts without success, THEN no further attempt is allowed and the order expires (see BR16). | Path, Status | Attempt counter; the "Attempts Left?" decision in the Workflow; Awaiting Payment to Order Expired in the State Model (FR13). |
| BR4 | IF a transaction is started, THEN it covers exactly one order for one phone case. | Outcome | One model and one design per order (FR8). More than one case requires a new transaction. |

### Timing and Deadlines

| ID | Rule (IF / THEN) | Effect | System behavior or control |
|---|---|---|---|
| BR5 | IF 15 minutes have passed since the stock was locked and payment has not succeeded, THEN the hold is released and the order expires (see BR16). The timer keeps running through payment retries and does not restart after a failed payment. | Status, Outcome | Hold timer; the timeout path in the Workflow; Awaiting Payment to Order Expired in the State Model (FR10). |
| BR6 | IF a payment is submitted before the hold timer expires, THEN it counts as a valid attempt. IF the timer has already expired, THEN no new attempt can be started. | Permission, Path | Server checks the timer at submission time (FR13). |
| BR7 | IF the timer expires while a submitted payment is being processed, THEN the server completes that payment. If it succeeds, the order stands. If it fails, the order expires even if attempts remain. | Outcome, Status | Server completes in-progress payments (FR13); see Exception Paths E6. |
| BR8 | IF a pickup order is not picked up within 7 days after printing is complete, THEN it is marked Pickup Unclaimed and the customer must contact support. | Status, Path | Pickup window timer starts at print complete; Ready for Pickup to Pickup Unclaimed in the State Model (FR22). |

### Capacity and Availability

| ID | Rule (IF / THEN) | Effect | System behavior or control |
|---|---|---|---|
| BR9 | IF units on hand minus units held is at least one, THEN the model can be ordered and one unit is held. IF it is zero, THEN the order is blocked, an out of stock message is shown, and the customer returns to Form 2. | Path, Permission | The "Model In Stock?" decision in the Workflow (FR2, FR8, FR11, NFR1). |
| BR10 | IF a unit is held for an order, THEN it is unavailable to other customers. Inventory is deducted only after payment succeeds. | Outcome | Held and on-hand counts in Inventory; hold converted to sale on payment success (FR8, FR14). |

### Approval and Routing

| ID | Rule (IF / THEN) | Effect | System behavior or control |
|---|---|---|---|
| BR11 | IF printing is complete and the customer chose pickup, THEN the order goes to Ready for Pickup. IF the customer chose delivery, THEN it goes to Awaiting Courier. | Path | Fulfillment choice from Form 1 decides the branch in the State Model (FR4, FR20). |
| BR12 | IF a print fails, THEN VClub reprints the case. The customer is not asked to do anything. | Path, Status | Printing to Print Failed to Printing in the State Model (FR21). |
| BR13 | IF a delivery attempt fails, THEN the order is marked Delivery Failed and the customer must contact support. | Status, Path | Out for Delivery to Delivery Failed in the State Model; support contact shown to the customer (FR18, FR23). |

### State and Sequence

| ID | Rule (IF / THEN) | Effect | System behavior or control |
|---|---|---|---|
| BR14 | IF payment succeeds, THEN the system, in this order, converts the hold to a sale, records the transaction, deducts inventory, creates the order ID and confirmation number, and only then adds the order to the employee queue. Before payment succeeds, none of these happen. | Status, Outcome | "Payment Success?" decision in the Workflow; Awaiting Payment to Paid in the State Model (FR14, FR15, FR19). |
| BR15 | IF an order is in a state, THEN it may only move along the transitions in the State Model. A paid order cannot return to Awaiting Payment. Order Completed, Order Expired, Pickup Unclaimed, and Delivery Failed are final. The only backward move allowed is Print Failed back to Printing for a reprint. | Status | Status field accepts only valid transitions (FR20, NFR7). |
| BR16 | IF the hold timer expires, the customer abandons the order, or 3 payment attempts are used up, THEN the system releases the hold, notifies the customer, and sets the order status to Order Expired. The order record is kept. | Status, Outcome | Release and notify steps in the Workflow; Order Expired in the State Model (FR10). |