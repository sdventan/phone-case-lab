# Exception Paths

This document lists the known failure points, whether each one ends the transaction, and how the system recovers. It is built from the [Workflow Diagram](../03-system-design/workflow-diagram.png) and the [State Diagram](../03-system-design/state-diagram.png).

| ID | Failure Point | Ends the Transaction? | How the System Recovers |
|---|---|---|---|
| E1 | The chosen model is out of stock | No | Show an out of stock message and return the customer to Form 2 to choose another model |
| E2 | A form field is invalid (bad email, missing address) | No | Show an error on the field. The customer corrects it and continues |
| E3 | The design file is invalid (type, size, or resolution) | No | Show an error. The customer uploads a different file |
| E4 | Payment is declined, fewer than 3 attempts are used, and the hold timer has not expired | No | Return to Form 4 for another attempt. The hold timer keeps running |
| E5 | Payment is declined and all 3 attempts are used | Yes | Release the hold, notify the customer, mark the order Expired and keep the record |
| E6 | The 15-minute hold timer expires, including a payment that is declined after the timer has expired | Yes | Release the hold, notify the customer, mark the order Expired and keep the record |
| E7 | The customer abandons the order | Yes | The hold timer expires and the hold is released as in E6 |
| E8 | A print fails | No | The order moves to Print Failed. VClub reprints and the order returns to Printing |
| E9 | A pickup order is not picked up within 7 days of print complete | Yes | The order moves to Pickup Unclaimed. The customer contacts support |
| E10 | A delivery attempt fails | Yes | The order moves to Delivery Failed. The customer contacts support |
| E11 | The design upload to file storage fails (network error or expired upload link) | No | No design is saved and the order stays Awaiting Payment. Show an error and let the customer upload again. The hold timer keeps running |
| E12 | The payment provider's confirmation (webhook) is late or does not arrive | No | The confirmation page shows "Confirming your payment" and keeps checking with the server. The provider retries the webhook. Before expiring an order that has a pending payment, the system asks the provider for that payment's result and completes it if it succeeded (BR7) |
| E13 | The same payment confirmation (webhook) arrives more than once | No | The system records each confirmation by its event ID and ignores any it has already processed, so the order is never paid, deducted, or confirmed twice |
| E14 | The confirmation email fails to send | No | The order stays Paid and valid. The confirmation number is still shown on the confirmation page (NFR4). The missing send time marks the email for a retry |

## Notes

- Refunds are out of scope for version 1, so E9 and E10 are handled by support case by case.
- E11 to E14 come from the technical design (file storage, payment webhooks, and email) rather than the order workflow, so they do not appear as separate paths in the Workflow or State diagrams. None of them changes the order's state on its own.
- A payment submitted before the timer expires is a valid attempt, and the server completes it even if the timer runs out during processing. If it succeeds, the order stands. If it fails after the timer has expired, the hold is released (E6). See BR6 and BR7 in [Business Rules](../02-project-requirements/business-rules.md).