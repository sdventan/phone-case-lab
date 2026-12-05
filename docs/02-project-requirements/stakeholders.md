# Stakeholders

This document lists everyone affected by the system and what each group needs from it.

| Stakeholder | Role | What They Need from System |
|---|---|---|
| Customer | Orders a custom phone case online | Clear model availability, an easy design step, safe payment, a confirmation number, a choice of pickup or delivery, and a way to get help |
| VClub Owner / Admin | Runs the business and the machines | Accurate inventory, a list of orders and their statuses, no oversold stock, and a record of failed or unclaimed orders |
| VClub Employee | Sees paid orders and makes each case at the vending machine | An order queue with the order details and the design file, and a way to record each step (started, print complete, print failed, picked up, handed to courier, delivered, delivery failed) |
| Payment Provider (external) | Processes card and other payments | Correct payment requests and a response the system can act on (success or declined) |
| Courier (external) | Delivers cases to customers who choose delivery | The delivery address and the finished case. The courier does not use the system; the employee records the handoff and the delivery result |
| Support (VClub Owner at first) | Handles problems the system cannot resolve | Customer contact details and the confirmation number to look up an order |

## Notes

- Refunds are out of scope for version 1, so support handles problems case by case.
- Support contact details (phone or email) appear on the payment page and in the confirmation email.