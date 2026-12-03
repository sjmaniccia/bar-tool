# Push notifications (price alerts)

When a manager changes a menu price, the owners and GM get a notification on their iPhone,
like "Jess Park changed Gimlet: $12.00 → $13.00". It also shows on their Home in Agave either
way, so this setup only adds the buzz in their pocket.

It goes straight through Apple (no other service, nothing to pay for).

    manager changes a price
        -> the database writes an alert (price-alerts.sql)
        -> the manager's app pokes push-alerts (edge function)
        -> push-alerts signs a note with your Apple key and sends it to each owner/GM phone

## 1. Make an Apple push key (once, ever)

1. developer.apple.com → Certificates, IDs & Profiles → **Keys** → **+**.
2. Name: `Agave push`. Tick **Apple Push Notifications service (APNs)**. Continue → Register.
3. **Download** the `.p8` file. Apple only lets you download it once: keep it somewhere safe.
4. Note the **Key ID** (10 characters) on that page, and your **Team ID** (top right of the site).

## 2. Turn on push for the app

1. developer.apple.com → Identifiers → `com.getagaveapp.agave` → tick **Push Notifications** → Save.
2. In Xcode, open `ios/App/App.xcworkspace` → the App target → **Signing & Capabilities** →
   **+ Capability** → **Push Notifications**.

## 3. Supabase secrets

Edge Functions → Secrets → add:

- `APNS_KEY`: open the .p8 file in TextEdit and paste ALL of it, including the BEGIN and END lines
- `APNS_KEY_ID`
- `APNS_TEAM_ID`
- `APNS_TOPIC`: `com.getagaveapp.agave`
- `APNS_SANDBOX`: `true` only while running from Xcode on your own phone. Remove it for TestFlight
  and the App Store.

## 4. Deploy

    npx supabase functions deploy push-alerts --remote=vqzfshvnawcmifkzbrey --use-api

## 5. Turn it on (each owner/GM, on their phone)

Price changes show as a card on Home. Under it: **Get these as notifications**. iOS asks once.
