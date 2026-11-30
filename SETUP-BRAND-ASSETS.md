# Sign-in button logos

Apple and Google each require their own official logo on their sign-in buttons (App Store
review checks Apple's; Google's verification checks Google's). Agave's buttons are already
built to their rules; they just need the two official logo files. Until then they show text only.

## Apple (about 2 minutes)

1. developer.apple.com/design/resources → find **Sign in with Apple** → download the logo files.
2. Unzip. Pick the **white** logo in **SVG** (for the black button).
3. Rename it `apple-logo-white.svg` and put it in `public/brand/`.

## Google (about 2 minutes)

1. developers.google.com/identity/branding-guidelines → **Download Pre-Approved Brand Icons**.
2. Unzip. Find the standard color **"G" logo** as **SVG** (not a whole button image).
3. Rename it `google-g.svg` and put it in `public/brand/`.

Don't change their colors or shapes. Then build and push as usual.
