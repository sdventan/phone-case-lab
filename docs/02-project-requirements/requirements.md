# Requirements

## Functional Requirements

### Ordering

- FR1. The system shall display the phone models that are supported for custom cases.
- FR2. The system shall show whether the case for a chosen phone model is in stock.
- FR3. The system shall collect customer information (name, email, phone number) in Form 1.
- FR4. The system shall let the customer choose pickup or delivery in Form 1.
- FR5. The system shall collect a delivery address when the customer chooses delivery.
- FR6. The system shall let the customer upload, crop, and finalize a design. Choosing and cropping happen in the browser and can be repeated freely. Before the design is saved, the system shall ask the customer to confirm that it cannot be changed. Once saved, the design is final for that order, including after a failed payment attempt.
- FR7. The system shall collect the customer's choice of payment method and redirect the customer to the payment provider's hosted checkout page, where the provider collects card or wallet details and any billing information.

### Stock and Hold

- FR8. The system shall lock one unit of the chosen model when the stock check passes.
- FR9. The system shall create the order record at the moment the stock is locked.
- FR10. The system shall release the held unit, notify the customer, and set the order status to Order Expired when the hold timer expires, the customer abandons the order, or payment attempts are used up. The order record is kept for analytics.
- FR11. The system shall show an out of stock message and return the customer to Form 2 when the chosen model is not in stock.

### Payment

- FR12. The system shall support more than one payment method behind a common payment interface.
- FR13. The system shall allow up to 3 payment attempts per order. A payment attempt is valid if it is submitted before the hold timer expires, and the server shall complete a payment already in progress even if the timer expires during processing.
- FR14. The system shall convert the hold into a sale, record the transaction, and update inventory only after payment succeeds.

### Confirmation

- FR15. The system shall create a unique order ID and a confirmation number only after payment succeeds.
- FR16. The system shall show the confirmation number on the payment page so the customer can copy it.
- FR17. The system shall email the confirmation number to the customer.
- FR18. The system shall show a support contact (phone or email) on the payment page and in the confirmation email.

### Fulfillment

- FR19. The system shall add each paid order to an employee order queue with the order details and the design file.
- FR20. The system shall track the order status through printing, pickup or delivery, and completion.
- FR21. The system shall let an employee mark a print as failed and reprint the case.
- FR22. The system shall mark a pickup order as unclaimed when it is not picked up within 7 days of print complete.
- FR23. The system shall mark a delivery order as failed when a delivery attempt fails.

### Admin

- FR24. The system shall let employees and the admin view orders and their statuses, and let employees update an order's status.
- FR25. The system shall let the admin view and update inventory.
- FR26. The system shall require employees and the admin to sign in before using the order queue or inventory pages.

## Non-Functional Requirements

- NFR1. **Data Integrity:** The system shall never sell the same unit twice. Stock locking must be reliable even when two customers order at the same time.
- NFR2. **Security:** The system shall not store full card numbers. Card handling shall be done by the payment provider.
- NFR3. **Security:** The system shall validate and check every order on the server, not only in the browser.
- NFR4. **Reliability:** If a confirmation email fails to send, the order shall still be valid and the confirmation number shall still be visible on the payment page.
- NFR5. **Usability:** A customer shall be able to finish the four steps without creating an account.
- NFR6. **Performance:** Page loads and stock checks should feel immediate. Target values to be finalized.
- NFR7. **Traceability:** Every order shall have a status at all times, and each status change shall be stored.

## Input Validation

Each form validates its own fields before the customer can continue. Validation does not change the order state, so it is not shown as a decision in the workflow diagram.

| Field | Rule |
|---|---|
| Name | Required |
| Email | Required, valid email format |
| Phone Number | Required, valid phone format |
| Fulfillment Choice | Required (pickup or delivery) |
| Delivery Address | Required when delivery is chosen |
| Design File Type | PNG or JPEG only (.png, .jpg, or .jpeg files) |
| Design File Size | Maximum 10 MB |
| Design Resolution | At least 1280 x 720 pixels (HD) in either orientation. Images with resolutions lower than HD are rejected with an error message |
| Quantity | Fixed at one phone case per order |
| Card Details | Format checked by the payment provider |

## Related Documents

- [Business Rules](../02-project-requirements/business-rules.md)
- [Exception Paths](../03-system-design/exception-paths.md)