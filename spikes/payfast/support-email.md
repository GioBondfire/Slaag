# Draft: questions to PayFast (spike day 1, E5)

Send from the merchant's registered email to PayFast support / integrations.

---

**Subject:** Integration questions: Onsite Payments subscriptions and ITN behaviour

Hello PayFast team,

We are integrating monthly subscriptions through Onsite Payments with ITN notifications and the Subscriptions API (our sandbox merchant ID: <merchant ID>; we will go live on our production merchant). Before we finalise our billing logic, could you please confirm the following?

1. **Failed collections:** for a monthly subscription, how many times is a failed collection retried, over how many days, and is an **ITN sent for each failed attempt**? An example ITN payload for a failed attempt would help a lot.
2. **After the final retry:** what status does the subscription get (paused, cancelled or other), and **is an ITN sent** when that happens? Is the status visible through `GET /subscriptions/{token}/fetch`?
3. **Card expiry:** is there any notification or API field that tells us a buyer's card is about to expire?
4. **Card details:** can the ITN or the Subscriptions API return **masked card details** (last four digits, expiry)?
5. **Initial amount:** can a subscription be created with an **initial amount of R0.00**, with the first collection on `billing_date`? What is the **minimum amount** for the initial and the recurring payment?
6. **Notifications for changes:** is an ITN sent when the buyer **updates their card** (`/eng/recurring/update/{token}`), when we **cancel by API**, and when the **buyer cancels** the subscription themselves?
7. **Refunds:** is there a **refund API**, and does a refund produce an ITN?
8. **Amount changes:** does `PATCH /subscriptions/{token}/update` change the amount for the **next** collection if called a few days before the run date? Is there a cut-off?
9. **Several merchant accounts:** we plan one merchant account per brand under one company. Are there constraints we should know about?
10. **Sandbox:** can recurring collections and failures be simulated in the sandbox, and if so, how?

Thank you,
