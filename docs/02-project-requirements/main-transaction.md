# Main Transaction

This document describes the core order from start to finish when nothing goes wrong. Failure cases are covered in the Exception Paths document.

## Actors

- Customer
- System (website and server)
- Payment provider
- VClub employee
- Courier (delivery orders only)

## Main Flow

1. The customer opens the landing page and clicks the order button.
2. **Form 1, User Info:** The customer enters name, email, and phone number, chooses pickup or delivery, and enters a delivery address if delivery is chosen.
3. **Form 2, Phone Model:** The customer chooses a phone model.
4. The system checks that the model is in stock. It is, so the system locks one unit (the hold), creates the order record with the status Awaiting Payment, and starts the 15-minute hold timer.
5. **Form 3, Designing Case:** The customer uploads a design, crops it, and finalizes it.
6. **Form 4, Payment:** The customer chooses a payment method (QR Ph or online banking).
7. The system checks that the hold timer has not expired and that a payment attempt is left. It then creates a checkout session with the payment provider.
8. The customer is redirected to the payment provider's hosted checkout page and pays there. Bank details are entered only on the provider's page or in the customer's own banking app, never on VClub's site.
9. The payment provider sends a webhook to the system confirming the payment succeeded. The webhook, not the browser, is the proof of payment.
10. The system, in this order, converts the hold into a sale, records the transaction, deducts inventory, creates the order ID and confirmation number, sets the order status to Paid, and adds the order to the employee order queue.
11. The customer is returned to the confirmation page, which shows the confirmation number (copyable) once the system has received the webhook. The system also emails the confirmation number to the customer.
12. An employee starts the order (status Printing), makes the case at the vending machine, and marks print complete in the system.
13. **Pickup orders:** The status becomes Ready for Pickup. The customer picks up the case at the machine within 7 days of print complete. The status becomes Order Completed.
14. **Delivery orders:** The status becomes Awaiting Courier. An employee hands the case to the courier and marks it handed off in the system (status Out for Delivery). When the courier confirms the case was delivered, the employee marks it delivered in the system (status Order Completed).

## Result

The customer has the case, the order is Order Completed, and the record, payment and inventory change are stored.

## Related Documents

- [Workflow Diagram](../03-system-design/workflow-diagram.png)
- [State Diagram](../03-system-design/state-diagram.png)
- [Exception Paths](../03-system-design/exception-paths.md)