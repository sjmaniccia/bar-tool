# Agave Pro billing (Stripe)

Pro is $49 a month, or $39 a month billed yearly ($468). Every new place
starts on Free, and its owner can try Pro for 30 days with no card ("Try Pro"). Payment happens on Stripe's own checkout page,
opened from the app in Safari. Card details never touch Agave.

How it fits together:

    OWNER taps Start Pro
        -> billing function makes a Stripe Checkout page (trial_end = our trial end)
        -> owner pays on Stripe
        -> Stripe calls stripe-webhook
        -> stripe-webhook writes bar_plans
        -> app reads my_plan() and unlocks

## 1. Stripe account

1. Sign up at https://dashboard.stripe.com and finish business details.
2. Stay in **Test mode** (toggle top right) until everything below works.

## 2. Product and prices

Product catalog -> Add product:

- Name: `Agave Pro`
- Price 1: Recurring, $49.00 USD, Monthly
- Price 2: Recurring, $468.00 USD, Yearly

Copy both price IDs (they start with `price_`).

## 3. Restricted key

Developers -> API keys -> Create restricted key. Give it Write on:
Customers, Checkout Sessions, Subscriptions, Customer portal. Read on Prices.
Copy the key (starts with `rk_test_`). It goes only into Supabase secrets.

## 4. Webhook

Developers -> Webhooks -> Add endpoint:

- URL: `https://vqzfshvnawcmifkzbrey.supabase.co/functions/v1/stripe-webhook`
- Events: `checkout.session.completed`, `customer.subscription.created`,
  `customer.subscription.updated`, `customer.subscription.deleted`

Copy the signing secret (starts with `whsec_`).

## 5. Customer portal

Settings -> Billing -> Customer portal -> turn on: update payment method,
cancel subscription (at end of period), switch between the two prices,
invoice history. Save.

## 6. Founding bars (optional)

Product catalog -> Coupons -> New: e.g. 30% off, duration Forever, name
`Founding bar`. Then add a promotion code `FOUNDING` with a max of 50
redemptions. Checkout already shows a promotion code box.

## 7. Supabase

SQL editor -> run `supabase/billing.sql`, then `supabase/try-pro.sql` (new places start on Free,
and the 30 days start when the owner taps Try Pro). If you ever run `billing.sql` again, run
`try-pro.sql` again after it.

Edge Functions -> Secrets -> add:

- `STRIPE_SECRET_KEY` (the rk_ key)
- `STRIPE_PRICE_MONTHLY`
- `STRIPE_PRICE_YEARLY`
- `STRIPE_WEBHOOK_SECRET`

Deploy: billing, stripe-webhook, place-deleted, delete-account, scan-invoice, scan-waste, toast, square, sevenshifts.

## 8. Test

Card `4242 4242 4242 4242`, any future date, any CVC. After paying, Settings ->
the place -> Plan should say "Pro, yearly". Stripe's webhook page should show
200s.

**Deleting stops payments.** Test it once: on a paid test location, Settings -> the place ->
Delete. In Stripe the subscription should say it cancels at the end of the period. Restore the
place, and that should go away. (`billing`, `place-deleted`, `delete-account` and `stripe-webhook`
each do a part of this, so deploy all four.)

## 9. Going live

Switch Stripe to Live mode, repeat steps 2 to 5 there (live has its own prices,
key and webhook), replace the four secrets, and redeploy billing, stripe-webhook,
place-deleted and delete-account.
