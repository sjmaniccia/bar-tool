# Your own domain

About 30 minutes, about $10–15 a year. What it unlocks:
- Emails to anyone: the Monday "Your week" email and a designed invite email, sent from Agave
- Sign-up and password emails from your own address, not Supabase's
- A real web address for the app, the App Store listing and Toast's partner application
- Your own email address (hello@...), forwarded to your Gmail, free

Never paste API keys or passwords into chat, the code or GitHub. They go only where a step says.

## 1. Pick and buy the name (you, 10 minutes)

- Short, easy to say on a loud bar floor, .com if you can: `getagave.com`, `agaveapp.com`, `useagave.com`...
- Buy it at **Cloudflare Registrar** (cloudflare.com → sign up free → Domain Registration →
  Register Domains). Cloudflare charges what the registry charges, with no markup, and includes the DNS
  settings the next steps need.
- Then **tell Claude the name**: the app's web address in the code changes with it.

## 2. The app at app.yourname.com (5 minutes)

(Agave has moved on to `www.getagaveapp.com`: see "Moving to www" at the end.)

1. Cloudflare → your domain → **DNS** → **Add record**:
   Type `CNAME`, Name `app`, Target `sjmaniccia.github.io`, Proxy status **DNS only** (gray cloud). Save.
2. GitHub → bar-tool → **Settings** → **Pages** → **Custom domain**: `app.yourname.com` → Save.
   Wait for the green check, then tick **Enforce HTTPS** (can take up to an hour).
3. Supabase → **Authentication** → **URL Configuration**:
   - **Site URL**: `https://app.yourname.com/`
   - **Redirect URLs** → Add: `https://app.yourname.com/**` (keep `agave://auth` and the old address too).

## 3. Your own email address (5 minutes)

Cloudflare → your domain → **Email** → **Email Routing** → turn it on → add `hello@yourname.com`
forwarding to getagaveapp@gmail.com. Mail sent there now lands in that Gmail.

## 4. Sending email: Resend (10 minutes)

You already have a Resend account (for feedback emails).
1. resend.com → **Domains** → **Add domain** → `yourname.com`.
2. Resend shows a few DNS records. Cloudflare can add them for you if Resend offers
   "Sign in to Cloudflare"; otherwise copy each one into Cloudflare → DNS → Add record, exactly as shown.
3. Wait for Resend to say **Verified**.
4. Supabase sends sign-up and password emails through it:
   Supabase → **Authentication** → **Emails** → **SMTP Settings** → turn on custom SMTP:
   - Sender email: `hello@yourname.com`, Sender name: `Agave`
   - Host `smtp.resend.com`, Port `465`, Username `resend`
   - Password: a Resend API key (Resend → API Keys → Create, Sending access). Paste it only here.

## 5. Google's sign-in screen (5 minutes, then Google reviews)

Google Cloud console → your project → **Google Auth Platform** → **Branding**:
- App home page `https://app.yourname.com/`, privacy policy `https://app.yourname.com/privacy.html`
- **Authorized domains**: add `yourname.com`
- Submit for verification. Once Google approves, its sign-in screen shows "Agave" and your domain.

## After that (Claude)

- The app's web address → the new domain (invite links, the App Store listing, the privacy page)
- The weekly email and the designed invite email, sent from hello@yourname.com

---

# Moving to www.getagaveapp.com

About 20 minutes of clicking, plus up to an hour of waiting in the middle. After it:

    www.getagaveapp.com     the app
    app.getagaveapp.com     forwards to www (old links keep working)
    getagaveapp.com         forwards to www

Between steps 4 and 6 the website may not open. Pick a quiet time, like a weekday morning,
and do steps 4, 5 and 6 in one sitting. The iPhone app isn't affected.

## 1. Before you start

On every browser that uses Agave, open it and wait for **Saved** at the top. Save or discard any
recipe you're in the middle of. Anything not sent yet stays behind at the old address.

## 2. Tell the other services about www (nothing changes for anyone yet)

1. Supabase -> **Authentication** -> **URL Configuration** -> **Redirect URLs** -> add
   `https://www.getagaveapp.com/**`. Keep all the others. Leave **Site URL** alone until step 7.
2. Supabase -> **Edge Functions** -> **Secrets** -> set `APP_URLS` to:
   `https://www.getagaveapp.com/,https://app.getagaveapp.com/,http://localhost:5173/`
   (for Square. The old value is hidden, so this replaces it.)
3. console.cloud.google.com -> **APIs & Services** -> **Credentials** -> your Maps key -> **Websites** ->
   add `https://www.getagaveapp.com/*`. Keep the others.

## 3. Cloudflare: point www at GitHub

Cloudflare -> getagaveapp.com -> **DNS** -> **Records**:

1. Write down or screenshot the records first, in case you want to go back.
2. Delete the record (or records) named `www`. Leave the `getagaveapp.com` ones, every `MX` and every `TXT` alone.
3. **Add record**: Type `CNAME`, Name `www`, Target `sjmaniccia.github.io`,
   Proxy status **DNS only** (gray cloud). Save.

`www` shows a GitHub "not found" page or a security warning until step 4 is done. That's expected. `app` still works.

## 4. GitHub: switch the address (the website may stop opening here)

GitHub -> bar-tool -> **Settings** -> **Pages** -> **Custom domain**: change it to
`www.getagaveapp.com` -> **Save**. Go straight on to step 5 while it checks.

## 5. Cloudflare: forward the old address

1. **DNS** -> **Records** -> the `app` record -> Edit -> Proxy status **Proxied** (orange cloud) -> Save.
2. **Rules** -> **Redirect Rules** -> open the rule you made before -> **Edit**:
   - **Custom filter expression** -> **Edit expression**, and paste:

         (http.host in {"getagaveapp.com" "app.getagaveapp.com"})

   - Type: **Dynamic**. Expression:

         concat("https://www.getagaveapp.com", http.request.uri.path)

   - Status code: **302**. **Preserve query string**: ticked (invite links need it).
   - Save.

Never put `www` in that rule: it would forward to itself forever.

## 6. GitHub: turn on the lock

Back on **Settings** -> **Pages**, wait for the green check, then tick **Enforce HTTPS**.
It can stay gray for up to an hour while GitHub makes the certificate.

Then check, in a private window:
- `https://www.getagaveapp.com` opens Agave, and the address bar keeps saying `www`
- `https://app.getagaveapp.com/privacy.html` ends up at `www.getagaveapp.com/privacy.html`
- `https://getagaveapp.com` opens Agave

## 7. Finish up

1. Supabase -> **Authentication** -> **URL Configuration** -> **Site URL**: `https://www.getagaveapp.com/`
2. Put the new code online the usual way (push to `main`).
3. Terminal, in the bar-tool folder, from the same code. These three put the address in emails and Stripe pages:

       npx supabase functions deploy billing --remote=vqzfshvnawcmifkzbrey --use-api
       npx supabase functions deploy place-deleted --remote=vqzfshvnawcmifkzbrey --use-api
       npx supabase functions deploy invoice-copy --remote=vqzfshvnawcmifkzbrey --use-api

4. Run the iPhone workflow, so invite links made in the app say `www`. Older builds keep working
   through the forward.
5. Google Cloud -> **Google Auth Platform** -> **Branding**: change the home page and privacy policy to `www`.
6. App Store Connect: change the support and privacy addresses to the ones in STORE-LISTING.md.
7. Everyone signs in again once. If Agave is on a Home Screen as a website, delete it and add it again.

## If something goes wrong

Go back: GitHub's custom domain to `app.getagaveapp.com`, Cloudflare's `app` record to **DNS only**,
and take `"app.getagaveapp.com"` out of the rule. If Supabase's Site URL was already changed, put that back too.
