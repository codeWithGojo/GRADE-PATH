# Plans for schools, organisations and CBT centres

Service: `server/institution-billing.mjs`. Student Plus stays in `server/billing.mjs` and its prices are unchanged.

## How a payment becomes a plan

1. The server makes an invoice with its own reference (`gpi-…`) and price, and opens Paystack.
2. The customer comes back, or Paystack calls the webhook (HMAC-SHA512 signature checked on the raw body).
3. The server asks Paystack directly. Reference, amount, currency and test or live mode must all match.
4. Only then does the plan start, once, however many times it is told. Nothing the browser says can start a plan.

| Case | What happens |
|---|---|
| Renew early | The new period starts when the current one ends |
| Upgrade | Unused days become credit on the invoice |
| Downgrade | Starts at the next payment |
| Cancel | Runs to the end of the paid period |
| Late | Grace period (`BILLING_GRACE_DAYS`, 3 by default), then free limits. Nothing is deleted. |
| Refund | Full refund ends the plan it paid for; part refund only changes the totals |
| Suspend | GradePath admin, with a reason the customer sees |

Limits per plan: school (students, staff, storage, School Boxes, CBT results a month), organisation (campuses, students, staff, storage),
centre (labs, computers, exams a month, attempts a month). One function checks them all on the server.

Revenue comes from verified payments less refunds. Monthly value spreads an annual plan over 12 months. Test payments are labelled.

## The owner decides

- **Prices and limits.** Every paid plan is off sale with no price. Set them in GradePath admin → Plans and prices.
- **Paystack keys**, and pointing Paystack's webhook at `/api/webhooks/paystack`. Test keys first.

## Known limits

- Renewal is an invoice the customer pays each time. Cards aren't charged automatically.
- Reminders go out when an admin presses "Send renewal reminders now". No daily job is set up.
- AI use has no separate limit for schools; a student's own AI limit applies.
- Student Plus payments store no amount, so revenue counts those subscribers but not their money.
- No VAT or tax line on invoices. Ask an accountant before charging.

## Organisations

An owner of several schools creates an organisation and gives each school's owner a one-time code. That owner sees what will be shared
before agreeing, and can leave at any time. The organisation sees totals only: students, staff, attendance and fees. It can't open a
student's record. A viewer can be limited to some campuses.
