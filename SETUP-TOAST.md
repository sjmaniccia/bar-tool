# Connecting Toast

Toast sales come into Agave by themselves, one sales report per business day, matched to
your recipes. Agave only reads: it can't change anything in Toast.

A refund comes off the sales of the night the drink was sold, and the drink still counts as
poured. One made days later still comes off that night: each sync also asks Toast for new refunds.

Toast has no "approve Agave" page like Square. Each restaurant makes its own read-only
keys in Toast Web and pastes them into Agave once. Agave's server checks them with Toast
and keeps them locked away (`pos_connections`, which the app can't read).

## Once, for Agave (the developer)

1. In Supabase, **SQL Editor → New query**, paste all of `supabase/toast.sql`, press **Run**.
2. Deploy the server function (Terminal, in the project folder):

   ```
   npx supabase functions deploy toast --remote=vqzfshvnawcmifkzbrey --use-api
   ```

No secrets to set: every restaurant brings its own Toast keys.

## For each restaurant (the owner or GM)

What they need:
- A Toast plan with **Restaurant Management Suite Essentials or higher** (Toast's rule for API access).
- The **Manage Integrations** permission in Toast. Without it, the menu below isn't there.

Steps:
1. In **Toast Web**: **Integrations → Toast API access → Manage credentials**.
2. **Create new credentials → Standard API**. Name: `Agave`.
3. Scopes: tick only **orders:read** and **menus:read**. Nothing else, and never `guest.pi:read`.
4. Locations: pick the location, **Apply**, then **Confirm**.
5. On the credentials page, **Copy Client ID** and the **Client secret**.
6. Toast emails a confirmation with the **location's GUID** (looks like `a1b2c3d4-e5f6-…`).
7. In Agave **on a computer** (recommended: Toast Web is hard to use on a phone):
   **Numbers → Sales → Toast → Connect Toast**, paste the three, press **Connect**.
   On a phone or in the app, the card offers **Email me the link** / **Copy link** to open
   it on a computer, ready to connect (`#/sales?connect=toast`); "Set it up here anyway" still works.
   Leave "API address" blank unless Toast's credentials page shows a different one.

Agave then pulls the last 14 business days, and keeps up by itself whenever the Sales
page is opened (at most once an hour), or with **Sync now**.

## Good to know

- Days are Toast's **business days** (Toast closes the day at 4am unless changed), so a
  1am sale counts on the night before, the same as Toast's own reports.
- Money is Toast's net price: after discounts, with modifiers, before tax. Voided items
  and orders, gift card sales and house-account payments are left out.
- **Disconnect** forgets the keys in Agave. Also delete the credentials in Toast Web
  (Manage credentials), since Agave can't do that part.
- A late refund changes only the refund amount on that night's report, never what was sold.
  The first sync after this was added looks back a month. If Toast won't answer about refunds,
  sales still come in, and the sync message says refunds couldn't be checked.
