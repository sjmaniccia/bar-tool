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
