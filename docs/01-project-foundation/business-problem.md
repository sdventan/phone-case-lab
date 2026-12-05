# Business Problem

## Background

VClub Vending operates three vending machines at three locations. Two machines sell food and beverages. The third sells custom phone cases that are printed on demand.

## The Problem

Today, a customer can only order a custom phone case by walking up to the phone case machine. This walk-in-only process has several costs for the business:

- Sales are limited to people who are physically at the machine at the moment they want a case.
- A customer cannot browse phone models, check availability, or prepare a design ahead of time, so the design step at the machine is slow.
- There is no way to reserve a case, so a customer can travel to the machine and find their phone model out of stock.
- VClub has no record of customers who wanted a case but could not get one.
- Customers who cannot get to the machine have no option to receive a case at home.

## The Solution

A web-based custom phone case ordering system that lets customers:

- Browse supported phone models and see whether a case is in stock
- Upload and finalize a custom design
- Pay online
- Receive a confirmation number
- Choose pickup at the vending machine or delivery to their address

The case is printed at the phone case vending machine after payment.

## Scope

### In Scope (Version 1)

- Online order placement in four steps: user info, phone model, design, and payment
- Stock check and a 15-minute stock hold while the customer completes the order
- Payment with multiple payment methods and limited retries
- Confirmation number shown on the payment page and emailed
- Order tracking through printing, pickup, or delivery
- Employee order queue with status updates, and an admin view for inventory
- Support contact (phone or email) for problems

### Out of Scope (Version 1)

- Refunds
- Customer accounts and login
- Order changes after payment
- Detailed courier tracking
- Marketing features such as discounts and promotions

## Success Criteria

- A customer can place an order from start to confirmation number without visiting the machine.
- No two customers can buy the same last unit of a phone model case.
- Every order has a clear status at all times.
- Every failure path ends in a clear message or a clear next step for the customer.