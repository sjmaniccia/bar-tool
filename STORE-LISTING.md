# App Store listing

Everything to paste into App Store Connect for version 1.0. Lengths are checked against
Apple's limits. Your app → **1.0 Prepare for Submission** (and **App Information**, **App Privacy**).

## Name and text

**Name** (App Information, 30 max): `Agave: Bar & Kitchen`
If that name is taken, try `Agave Bar Manager` or `Agave for Bars`.

**Subtitle** (30 max): `Drink costs & staff training`

**Promotional text** (170 max, can change any time without review):

    Know what every drink costs, and whether your team knows how to make it. Staff practice your own specs on their phones. New: a catalog of bottles to set up from.

**Keywords** (100 max, hidden; words already in the name and subtitle count on their own, so
they aren't repeated here; other companies' names aren't allowed):

    recipe,specs,pour cost,food cost,inventory,cocktail,bartender,restaurant,menu,prep,waste,86,liquor

**Description** (4,000 max):

    Know what every drink costs, and whether your team knows how to make it. Agave is built by a former bar manager for bars, restaurants and breweries.

    KNOW WHAT EVERY DRINK COSTS
    • Cost a recipe down to the fraction of an ounce, house-made syrups and juices included.
    • Snap a photo of an invoice and every recipe's cost updates.
    • When an invoice shows a higher price, see which drinks it hits and a suggested new price.
    • Menu engineering from your real sales: which items are stars, which are dogs, and what to do about each.

    A TEAM THAT KNOWS THE SPECS
    • Staff practice your house specs in 20 seconds a drink. The ones they miss come back sooner.
    • Change a spec and everyone who learned it is asked to relearn it.
    • Practice selling, too: servers say how they'd describe each item, its allergens and what goes with it.
    • See who's ready to sign off, and which drinks the team misses most.

    RUN THE SHIFT
    • Any recipe full screen, at any batch size, and the screen stays on.
    • Pre-shift notes your team taps "Heard!" on, and an 86 list everyone keeps.
    • Today's prep list from your pars.
    • Who's working tonight, from your schedule.

    COUNT WHAT'S ON THE SHELF
    • Scan bottles with your camera, and tap how full the open ones are. Counting works with no Wi-Fi.
    • See what's missing, by the bottle, after every count.
    • Set up fast from a catalog of bottles bars really carry.

    WORKS WITH WHAT YOU HAVE
    • Connect Toast or Square for sales, and 7shifts for the schedule.
    • Export approved invoices as bills for QuickBooks Online or Xero.
    • Run more than one location: send recipes between them and compare their numbers.

    YOUR RECIPES STAY YOURS
    Bartenders keep a private "My recipes" book that goes with them, wherever they work. House recipes stay with the house: staff can't copy them, and when someone leaves, their access goes with them.

    Recipes, costing, training, counts and your whole team are free. Agave Pro adds invoice scanning, more recipe scanning, sales, what's missing, menu engineering and more, with a 30-day trial.

**Category**: Primary **Business**, secondary **Food & Drink**.

**Support URL**: `https://www.getagaveapp.com/`
**Privacy Policy URL**: `https://www.getagaveapp.com/privacy.html`
(The old app.getagaveapp.com and sjmaniccia.github.io/bar-tool/ addresses still forward here.)

**Copyright**: `2026 Spencer Maniccia`
**Price**: Free. **Availability**: United States, to start.


## Age rating

Answer the questionnaire honestly. Agave is full of cocktail recipes, so for **Alcohol, Tobacco,
or Drug Use or References** pick **Frequent**. Everything else is **None**. Apple sets the rating
from your answers (expect an older-teens-or-adults rating). The privacy policy already says it's for adults.


## App Privacy ("nutrition label")

Do you or your partners collect data? **Yes.** For every type below: used for **App Functionality**,
**linked to the user**, **not used for tracking**.

| Category | Types to tick |
|---|---|
| Contact Info | **Name**, **Email Address**, **Phone Number** |
| User Content | **Photos or Videos** (scanned invoices and recipe photos), **Other User Content** (recipes, counts, notes, feedback) |
| Identifiers | **User ID** (the account) |

Don't tick: Location (a place's address isn't the person's location), Purchases, Usage Data,
Diagnostics, Contacts, Financial Info, Health. If you ever add analytics or crash reporting, update this.


## Review account and notes

Apple's reviewers need to sign in. Make an account just for them:

1. Make a new email (a second Gmail is fine, like `agave.review@gmail.com`).
2. Sign up in Agave with it and a password you don't use anywhere else.
3. Set up a place with **Sample recipes and data**. Name it "Review Bar".
4. In App Store Connect → **App Review Information** → **Sign-in required**: that email and password.
5. Leave **Settings > AI scanning** off on that account, so the reviewer sees the permission sheet.

**Notes** (paste, 4,000 max):

    Agave is a recipe costing, inventory and staff training tool for bars and restaurants.

    SIGNING IN
    Use the account above. It opens a sample location with recipes already in it. Sign in with Apple is also available.

    THIRD-PARTY AI (GUIDELINE 5.1.2(i))
    Agave uses Anthropic, the company that makes Claude, to read photos of invoices, recipe pages and waste logs, and recipes people type. Before the first time anything is sent, a sheet titled "Scanning uses Anthropic" says what is sent and to whom, links the privacy policy, and asks for permission.
    • Nothing is sent to Anthropic unless the person taps Allow. Our server checks this too.
    • "Not now" cancels that scan. The rest of the app keeps working.
    • AI is optional. Anyone who doesn't want to use it can fill in recipes, invoices and waste by hand.
    • It can be turned off any time in Settings > AI scanning.

    To see it:
    1. Tap the scan button at the top of the screen, then "Recipe or spec".
    2. Add a photo of any printed or handwritten recipe, then tap "Read 1 page".
    3. The permission sheet appears before the photo is sent.
    If it doesn't appear, this account already allowed it: turn off Settings > AI scanning and scan again.

    OTHER THINGS TO TRY
    • Recipes: open a drink to see its ingredients and steps. The full screen button at the top is for making it.
    • Training: Practice or Selling, to learn the house recipes.
    • Stock > Inventory: open a count and tap "Scan with camera" to scan a bottle's barcode. Barcode scans don't use AI.

    AGAVE PRO
    Pro is an optional plan for a business location, and covers its whole team. The owner can start a 30-day trial in the app with no card. Pro can't be bought yet: there is no payment in this version, and when a trial ends the location goes back to the free plan.

    Toast, Square and 7shifts need a restaurant's own accounts and aren't needed to use the app.

    DELETING AN ACCOUNT
    Tap the profile picture at the top right > Settings > "Delete account…" at the bottom.

    CONTACT
    support@getagaveapp.com


## Screenshots

iPhone 6.9" display (1320 × 2868): take them on your phone from the TestFlight build, signed
in to the review account. Suggested five, in this order:

1. A recipe with its cost, pour cost and price: "Know what every drink costs"
2. Training: a practice card flipped: "A team that knows the specs"
3. A recipe full screen, mid-batch with a timer running: "Made right, every time"
4. Numbers: menu engineering boxes: "See which drinks earn their spot"
5. Home (pre-shift notes, 86 list): "Everyone on the same page"

Training and cost come first on purpose: every other bar app leads with inventory.

Press side button + volume up to take each one. Upload in **Previews and Screenshots**.
