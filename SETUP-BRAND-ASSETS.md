# Sign-in button logos

Apple and Google each require their own official logo on their sign-in buttons (App Store
review checks Apple's; Google's verification checks Google's). Agave's buttons are already
built to their rules; they just need the two official logo files. Until then they show text only.

## Apple (about 2 minutes)

1. developer.apple.com/design/resources → find **Sign in with Apple** → download the logo files.
2. Unzip. Pick the **white** logo in **SVG** (for the black button).
3. Use **Sign in with Apple - Left Aligned → SVG → Black - Medium** (for black buttons; 31 x 44). Save it as `public/brand/apple-logo-white.svg`.

## Google (about 2 minutes)

1. developers.google.com/identity/branding-guidelines → **Download Pre-Approved Brand Icons**.
2. Unzip. Use **iOS → SVG → Light → Show text=No, Shape=Square** (44 x 44): the "G" button.
3. Save it as `public/brand/google-g.svg`. Agave shows just the G from it.

Don't change their colors or shapes. Then build and push as usual.
