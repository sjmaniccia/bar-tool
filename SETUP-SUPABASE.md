# Setting up accounts (Supabase)

Agave runs without this: with no Supabase project connected, it keeps data in
each visitor's browser, like before. These steps turn on accounts, teams and
syncing between devices. It takes about 15 minutes and costs nothing.

## 1. Make the project

1. Sign up at [supabase.com](https://supabase.com) (GitHub sign-in is easiest).
2. **New project**. Name it `agave`, pick the region closest to Chattanooga
   (East US), and let it generate a database password. Save that password in your
   password manager. The app never uses it, but you'll want it someday.
3. Wait a minute or two while it starts.

## 2. Create the tables

1. In the left sidebar, open **SQL Editor** → **New query**.
2. Open `supabase/schema.sql` from this repo, copy all of it, paste it in, press **Run**.
3. You should see "Success. No rows returned." Under **Table Editor** you'll now
   have `bars`, `members`, `invites` and `records`, each marked with RLS on.

Run the file only once. (To start over: Project Settings → General → delete the
project, and make a new one.)

Then, the same way, each in its own new query, once, **from top to bottom** (some files build on
ones above them):

| File | What it adds |
|---|---|
| `supabase/team-links.sql` | Invite links and QR codes (staff join by scanning) |
| `supabase/feedback.sql` | The suggestion box: read messages in Table Editor > feedback |
| `supabase/recipe-photos.sql` | Recipe pictures (a storage bucket, managers can add) |
| `supabase/owner-handoff.sql` | Hand a place to its real owner (a one-time link from the Account page). Safe to run again |
| `supabase/recipes-only.sql` | "Just recipes" places: no staff, family change only their own recipes, names for "Added by". Safe to run again |
| `supabase/pos.sql` | Square (see SETUP-SQUARE.md) |
| `supabase/toast.sql` | Toast (after pos.sql, see SETUP-TOAST.md). Safe to run again |
| `supabase/scanning.sql`, then `supabase/recipe-scanning.sql` | Scan limits (see SETUP-SCANNING.md) |
| `supabase/staff-visibility.sql` | Archived and managers-only recipes, and events not yet shared, hidden from staff (after recipes-only.sql). Safe to run again |
| `supabase/my-recipes.sql` | "My recipes": each person's own book that nobody else can join (after recipes-only.sql). Safe to run again |
| `supabase/tonight.sql` | Pre-shift notes, the 86 list and "Heard!" (staff 86 things and say Heard for themselves). Safe to run again |
| `supabase/training.sql` | Training progress (everyone saves only their own) and sign-offs (managers only). After tonight.sql. Safe to run again |
| `supabase/prep.sql` | The prep list, shared by every device at a place (prep cooks are staff, so staff can save it). Safe to run again |
| `supabase/email-list.sql` | Email choices per person: weekly wrap-up (on) and brand offers (off until they opt in). Safe to run again |
| `supabase/social-login.sql` | Names from Apple, Google and Facebook accounts (after recipes-only.sql). Safe to run again |
| `supabase/avatars.sql` | Profile pictures (a storage bucket, each person changes only their own). Safe to run again |
| `supabase/team-codes.sql` | Short invite codes like KM7Q-2PXR, and phone numbers managers can see (after team-links.sql). Safe to run again |
| `supabase/place-delete.sql` | Deleting a location, with 30 days to bring it back (after my-recipes.sql; see "Restore emails" below). Safe to run again |
| `supabase/billing.sql` | Free and Agave Pro, with a 30-day trial (see SETUP-BILLING.md). Safe to run again |
| `supabase/try-pro.sql` | New locations start on Free; the 30 days of Pro start when the owner taps Try Pro (after billing.sql; run it again if you ever run that one again). Safe to run again |
| `supabase/schedule.sql` | 7shifts (see SETUP-7SHIFTS.md). Safe to run again |
| `supabase/staff-waste.sql` | Staff add to the waste log, only managers change or remove entries (after prep.sql). Safe to run again |
| `supabase/gm.sql` | The GM level, and who can send orders or change the team (after staff-waste.sql). Safe to run again |
| `supabase/price-alerts.sql` | Tells the owners and GM when a manager changes a menu price (after gm.sql, see SETUP-PUSH.md). Safe to run again |
| `supabase/nickname.sql` | An optional nickname, shown to the team instead of the name (after price-alerts.sql). Safe to run again |
| `supabase/menu-visibility.sql` | "Staff can see it" on every menu (after staff-visibility.sql; run it again if you ever run that one again). Safe to run again |
| `supabase/note-alerts.sql` | Notifications when someone posts a note for tonight (after price-alerts.sql, see SETUP-PUSH.md). Safe to run again |
| `supabase/security.sql` | Only owners see owner links, old invite links stop when someone leaves, staff phones don't get prices or sales, scan caps per person and for all of Agave (after price-alerts.sql). Safe to run again |
| `supabase/invites.sql` | Invites work when two locations share a name, or when one was deleted (last, after security.sql). Safe to run again |
| `supabase/sent-order-notes.sql` | Managers can change the note on an order that was already sent (after gm.sql). Safe to run again |
| `supabase/review-fixes.sql` | Fixes from the code review: managers save location settings, removing a note works, removed pictures really go, locations only delete with 30 days to restore, and no labor wage on recipes (after try-pro.sql). Safe to run again |
| `supabase/server-limits.sql` | Daily limits on invoice copy and "location deleted" emails, and waste log scans get their own allowance (after review-fixes.sql). Safe to run again |
| `supabase/migrations/20261222120000_lock_down_invites.sql` | Staff codes ask to join and a manager approves, codes last 7 days, manager invites are for one person, wrong codes are limited, and signed-out people can't look codes up (last of all). Deploy `push-alerts` before it. Safe to run again |
| `supabase/ai-consent.sql` | Asks each person before their photos and typed recipes go to Anthropic (after schema.sql). Run it before putting the app or the scanning functions online: without it, nobody can scan. Safe to run again |
| `supabase/free-scans.sql` | Free locations scan 30 recipe pages a month, Pro keeps 600, and typed recipes get their own allowance (after server-limits.sql and try-pro.sql). Run it before deploying scan-recipes. Safe to run again |

If you ever run `recipes-only.sql` again, run `social-login.sql` and then `invites.sql` again
after it: they each replace something in it, and the last one run wins.

If you run **any** file in the table again, run `review-fixes.sql`, then `server-limits.sql`,
then `free-scans.sql`, then `migrations/20261222120000_lock_down_invites.sql` again after it. They replace parts of `recipes-only.sql`, `owner-handoff.sql`,
`tonight.sql`, `security.sql` and the invite files, and those would undo the fixes (and let a
staff code in without approval again).

## 3. Sign-in settings

Open **Authentication** → **URL Configuration**:

- **Site URL**: `https://www.getagaveapp.com/`
- **Redirect URLs**: add all of these
  - `https://www.getagaveapp.com/**`
  - `https://app.getagaveapp.com/**` (the old address, for links already sent)
  - `agave://auth**` (the iPhone app)
  - `http://localhost:5173/`

These are where the "confirm your email" and "reset password" links send people.

Leave **Confirm email** on (Authentication → Sign In / Providers → Email). It stops
someone from signing up with a bartender's email and taking their invite.

> **Email limit:** Supabase's built-in email sender only allows a few emails per hour,
> which is fine for you and a few testers. Before real bars sign up, connect a free
> email service (Resend or Brevo) under Authentication → Emails → SMTP Settings.

## 4. Connect the app on your Mac

1. In Supabase: **Project Settings** → **API Keys**. Copy the **publishable** key
   (starts with `sb_publishable_`). Then **Project Settings** → **Data API** and
   copy the **Project URL**.
2. In the `bar-tool` folder, copy `.env.example` to a new file named `.env.local`:
   ```
   cp .env.example .env.local
   ```
3. Open `.env.local` in VS Code and paste the two values in.
4. `npm run dev` and open http://localhost:5173. You'll get the sign-in screen.

`.env.local` is in `.gitignore`, so it never gets committed.

**Is it safe that the key ends up in the website?** Yes. The publishable key is
meant to be public. It identifies the project; it doesn't unlock anything.
What protects each bar's data is Row Level Security in `schema.sql`. Never put the
**secret** key (`sb_secret_...`) in the app.

## 5. Connect the live site (GitHub Pages)

1. On GitHub: your `bar-tool` repo → **Settings** → **Secrets and variables** →
   **Actions** → **Variables** tab → **New repository variable**. Add two:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the publishable key
2. Push any commit (or **Actions** → Deploy → **Run workflow**). The workflow reads
   them while building.

## 6. Try it

1. **Create account** with your email, then click the link in the email.
2. Sign in, name your location, and add its address (or skip it). It opens with one
   example drink. If you used Agave before signing up, "What I made on this device"
   brings that data along instead.
3. **Team** page: invite a second email of yours as Staff. Sign in with it in a
   private window: it lands on Home, with Tonight, Recipes and Training beside it.
   Staff can also use the prep list and add to the waste log, but don't see
   Inventory, ordering or sales.
4. Count something on one device and reload the other. Live updates arrive by
   themselves once both are signed in.

## Keeping it free

- **Pausing:** Supabase pauses free projects that get no use for a week. You get
  an email first; opening the app or the dashboard keeps it awake. A paused
  project can be restored from the dashboard.
- **Limits:** 500 MB of database per project. A bar's data is a few MB, so
  that's room for a lot of bars.
- **Two free projects per account**, so you can keep a second one for testing.

## How it fits together

```
Browser (Agave)                         Supabase
  data in memory  ── changes ──▶   records table (one row per app row)
  copy on device  ◀─ live updates ─  Row Level Security: only your bar's rows
                                     members table: owner / GM / manager / staff
```

- Every change is saved on the device first, so counting in a walk-in with no
  signal works. Changes are sent when the connection comes back.
- Each row syncs on its own, so two people counting different shelves at once
  don't overwrite each other. If two people change the same row, the last save wins.
- The database checks roles on every write, even if someone edits the app's code in
  their browser. Staff can save counts, the prep list, the 86 list, their own "Heard!" and
  their own training, and can add to the waste log (not change or remove entries).
  The app doesn't show staff the Inventory pages, though the database would accept a count.
- `supabase/schema.test.ts` runs the schema in a real Postgres (PGlite) and checks
  those rules on every `npm test`.

## Invoice copies to owners (`invoice-copy` function)

When someone scans an invoice, a copy (details plus the photos) is emailed to the place's
owners. It sends through Resend, like feedback, but to people outside Agave, so it needs a
domain you own, verified in Resend:

1. Buy a domain (getagaveapp.com or similar), then in resend.com > Domains, add it and put
   the DNS records Resend shows into your domain's settings.
2. Supabase > Edge Functions > Secrets: add `INVOICE_FROM` = `Agave <invoices@yourdomain.com>`
3. Deploy: `npx supabase functions deploy invoice-copy --remote=<project ref> --use-api`

Until `INVOICE_FROM` is set, the function sends nothing and scanning works as usual.

## Restore emails (`place-deleted` function)

When an owner deletes a location, this emails them a link that brings it back within 30 days.
It uses the same Resend account and verified domain as invoice copies:

1. Supabase > Edge Functions > Secrets: add `EMAIL_FROM` = `Agave <hello@yourdomain.com>`
   (without it, `INVOICE_FROM` is used)
2. Deploy: `npx supabase functions deploy place-deleted --remote=<project ref> --use-api`

Without it, deleting still works, and the owner can bring the location back from
Account > Recently deleted.


## Addresses and the map on Home (optional)

Owners fill in the place's details on Account: the owner's name and email, and the
address. With a Google Maps key, Google suggests addresses as you type, and Home
shows a faint, cream-colored map of the streets around the place.

1. Go to console.cloud.google.com → make a project (e.g. "Agave"). Google asks for a
   billing account; small apps stay inside the free monthly allowance, but set a
   **budget alert** (Billing → Budgets) at a few dollars so nothing surprises you.
2. **APIs & Services → Library**: enable **Maps JavaScript API**, **Places API (New)**,
   **Geocoding API** and **Maps Static API**.
3. **APIs & Services → Credentials → Create credentials → API key**. Edit it:
   - **API restrictions** → Restrict key → tick just those four APIs.
   - **Application restrictions** → Websites → add `https://www.getagaveapp.com/*`
     and `https://app.getagaveapp.com/*` (the old address), and for the iPhone app `capacitor://localhost/*` and
     `capacitor://localhost`. Without those two, the app gets no suggestions and no map.
4. GitHub → repo **Settings** → **Secrets and variables** → **Actions** → **Variables** →
   **New repository variable**: `VITE_GOOGLE_MAPS_KEY` = the key (starts with `AIza`).
   It's a browser key, meant to be in web pages like the Supabase publishable key.
5. Rerun the Deploy and iOS workflows, then save the address again and pick Google's suggestion.

Without the key, everything works: the address is a plain text box and shows without a map.

## Sign in with Apple, Google or Facebook (optional)

The sign-in screen shows a button for each one switched on in Supabase, and hides the
rest. One tap makes the account (first time) or signs in, and brings the person's name
and email along. Every one of them sends people back to the same Supabase address:

    https://vqzfshvnawcmifkzbrey.supabase.co/auth/v1/callback

First, in Supabase → **Authentication → URL Configuration → Redirect URLs**, make sure
both of these are listed: `https://www.getagaveapp.com/**` and `agave://auth**`.
`supabase/social-login.sql` (in the table in step 2) picks up names Google and Apple
send as "full_name".

Each provider's secret goes only into the Supabase dashboard, never into the app,
GitHub, or chat.

**Google**
1. console.cloud.google.com (same project as the map is fine) → **APIs & Services →
   OAuth consent screen**: app name Agave, your email, then **Publish app**.
2. **Credentials → Create credentials → OAuth client ID** → Web application.
   Authorized redirect URI: the Supabase callback address above.
3. Supabase → **Authentication → Sign In / Providers → Google**: switch on, paste the
   Client ID and Client Secret, Save.

**Apple** (needed in the App Store app if Google or Facebook is offered)
1. developer.apple.com → **Identifiers**: open the app's App ID, tick **Sign in with Apple**, Save.
2. **Identifiers → +** → **Services IDs** → e.g. `com.yourname.agave.signin`. Edit it, tick
   Sign in with Apple → Configure: domain `vqzfshvnawcmifkzbrey.supabase.co`, return URL
   the callback address above.
3. **Keys → +** → tick Sign in with Apple → download the `.p8` file (once only). Keep it
   off chat and GitHub.
4. Supabase → **Providers → Apple**: switch on, enter the Services ID, Team ID, Key ID,
   and use Supabase's tool there to turn the `.p8` into the secret. Apple's secret expires
   every 6 months: put a reminder on your calendar to make a new one.

**Facebook**
1. developers.facebook.com → **Create app** → "Authenticate and request data from users
   with Facebook Login". Add the **email** permission.
2. **Facebook Login → Settings** → Valid OAuth Redirect URIs: the callback address above.
3. **App settings → Basic**: copy the App ID and App Secret into Supabase →
   **Providers → Facebook**, switch on, Save. Then switch the Facebook app to **Live**.

Apple and Google ask for their own logo on these buttons. They're text-only for now
(see the FIXME in `src/pages/AuthScreens.tsx`): download the official button art from
their brand pages when you want it.
