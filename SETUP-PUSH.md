# Push notifications (notes for tonight, price changes, and people asking to join)

Three things send a notification to an iPhone:

- Someone posts a note for tonight → everyone else at that location: "Dana posted a note for tonight"
- A manager changes a menu price → the owners and GM: "Jess changed Gimlet: $12.00 → $13.00"
- Someone uses a staff code → the owners, GM and managers: "Jess wants to join. Open Team in Agave to approve them."

They all show in Agave either way, so this setup only adds the buzz in their pocket.

It goes straight through Apple (no other service, nothing to pay for).

    someone posts a note, or a manager changes a price
        -> their app pokes push-alerts (edge function)
        -> push-alerts looks up what's new (note-alerts.sql, price-alerts.sql) and who should hear
        -> it signs a message with your Apple key and sends it to each of their phones

## 1. Make an Apple push key (once, ever)

1. developer.apple.com → Certificates, IDs & Profiles → **Keys** → **+**.
2. Name: `Agave push`. Tick **Apple Push Notifications service (APNs)**. Continue → Register.
3. **Download** the `.p8` file. Apple only lets you download it once: keep it somewhere safe.
4. Note the **Key ID** (10 characters) on that page, and your **Team ID** (top right of the site).

## 2. Turn on push for the app

1. developer.apple.com → Identifiers → `com.getagaveapp.agave` → tick **Push Notifications** → Save.

   Do this before the next iPhone build: the build now asks Apple for notifications, and stops
   if the app isn't allowed them. (Nothing to do in Xcode: `ios/App/App/App.entitlements` and the
   "Allow notifications" step in `.github/workflows/ios.yml` take care of it.)

## 3. Supabase secrets

Edge Functions → Secrets → add:

- `APNS_KEY`: open the .p8 file in TextEdit and paste ALL of it, including the BEGIN and END lines
- `APNS_KEY_ID`
- `APNS_TEAM_ID`
- `APNS_TOPIC`: `com.getagaveapp.agave`
- `APNS_SANDBOX`: `true` only while running from Xcode on your own phone. Remove it for TestFlight
  and the App Store.

## 4. Database and server

Run `supabase/price-alerts.sql`, then `supabase/note-alerts.sql` in the SQL Editor (both are safe
to run again). Then deploy:

    npx supabase functions deploy push-alerts --remote=vqzfshvnawcmifkzbrey --use-api

## 5. Turn it on (each person, on their phone)

In the Agave app: **Settings → Notifications**, or **Get these as notifications** under tonight's
notes. iOS asks once.
