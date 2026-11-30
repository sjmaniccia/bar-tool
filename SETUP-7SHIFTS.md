# 7shifts setup

Shows tonight's crew from 7shifts on everyone's Home, under the pre-shift notes.

## Once, for Agave (you)

1. Run `supabase/schedule.sql` in the Supabase SQL Editor (safe to run again).
2. Deploy the server function, in Terminal from the project folder:

       npx supabase functions deploy sevenshifts --remote=vqzfshvnawcmifkzbrey --use-api

There are no Agave secrets to add: each place brings its own 7shifts token.

## For each place (the owner or a manager)

1. In 7shifts on the web, as an admin: **Company Settings → Developer Tools**.
2. **Create Access Token**, name it "Agave", pick yourself as the technical contact.
3. In Agave: **Team → Connect 7shifts**, paste the token. If the 7shifts account has
   more than one location, pick which one this place is.

Notes:
- The token is saved only on Agave's server (`schedule_connections`, locked: no policies), never in the app.
- 7shifts tokens give admin access to the account, and can't be limited. Agave only reads shifts, people and roles.
  To stop it, Disconnect in Agave AND delete the token in 7shifts.
- 7shifts lists the shifts endpoint under its "The Works" plan. On a smaller plan, connecting
  works but the crew may not load; the card on Team shows 7shifts' error.
- 7shifts says access tokens are meant for a company's own use; apps used by many companies
  should join the 7shifts partner program (OAuth). Fine for testing and early customers;
  apply to the partner program before a wide launch, like Toast.
