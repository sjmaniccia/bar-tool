# Scanning setup (invoices and recipes)

Managers take photos of a paper invoice, or of the pages of a recipe book. Claude reads
them, and Agave matches the lines to your products or ingredients. About 15 minutes to
set up, one time.

**Already set up invoice scanning?** Skip to [Adding recipe scanning](#adding-recipe-scanning).

How it works:

```
phone photo -> Agave (shrinks it) -> scan-invoice function (Supabase) -> Claude reads it
            <- lines as data      <-  checks the math, adds warnings  <-
Agave matches lines to products -> you check them -> Create invoice -> Approve (prices update)
```

The Anthropic key lives only in Supabase, the same way the Square secret does.

Cost: Claude Haiku 5.5, about a tenth of a cent per page. 1,000 invoices is roughly $1.

Three things keep the bill from running away:

- **Scan limits per bar**: 20 invoice scans a day and 300 a month; 150 recipe pages a day
  and 600 a month on Agave Pro (recipe books get scanned in big batches), 30 a month on Free; 150 typed
  recipes a day and 600 a month on every plan (`supabase/free-scans.sql`); 5 waste logs a day and 60 a month. The server checks the limit
  *before* sending anything to Claude, so a blocked scan costs nothing. If Claude is down
  or refuses a request (not billed), the scan is given back.
- **Scan caps per person and for all of Agave** (`supabase/security.sql`): one person can scan
  300 pages a day and 1,500 a month across all their locations, and everyone together 2,000 a
  day and 10,000 a month (about $10). How to change them is in that file.
- **The Anthropic spend limit** (step 1): a hard cap on the whole account, in case of anything else.

## 1. Get an Anthropic API key (5 minutes)

1. Go to **console.anthropic.com** and sign up. It may forward you to platform.claude.com, which is the same place.
2. **Billing**: add a card and buy the smallest credit amount ($5 lasts thousands of scans).
3. **Limits**: set a monthly spend limit, like $10. A bug or a bad actor can then never cost more than that.
4. **API Keys** > **Create Key**. Name it `agave-scan-invoice` and copy it. It starts with `sk-ant-`.

The key is shown only once. Paste it straight into Supabase (step 3). Don't paste it in
chat, `.env.local`, GitHub, or a note.

## 2. Add the scan limits to the database (1 minute)

Supabase dashboard > **SQL Editor** > New query. Open `supabase/scanning.sql` in VS Code,
copy all of it, paste it in, and click **Run**. It should say "Success. No rows returned".
Then do the same, in a fresh query, with `supabase/recipe-scanning.sql`, and with
`supabase/ai-consent.sql` (each person is asked before anything goes to Anthropic),
and last `supabase/free-scans.sql` (after `server-limits.sql` and `try-pro.sql`: 30 recipe pages a month on Free).

To give one bar more scans later (say, when it's on a paid plan), the instructions are at
the top of that file. Only you can do that, from the SQL Editor: bar owners can't raise
their own limits.

## 3. Give the key to Supabase (2 minutes)

Supabase dashboard > your project > **Edge Functions** > **Secrets** > Add new secret:

| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | the `sk-ant-...` key |

As with the Square secret, Supabase shows only part of it after saving. That's normal.

## 4. Put the functions online (Terminal, 2 minutes)

From the `bar-tool` folder (you're already logged in from the Square setup):

```
npx supabase functions deploy scan-invoice --remote=YOUR-REF --use-api
npx supabase functions deploy scan-recipes --remote=YOUR-REF --use-api
npx supabase functions deploy scan-waste --remote=YOUR-REF --use-api
```

(scan-waste reads paper waste logs. Run `supabase/server-limits.sql` first: it gives them their own
allowance, so staff scanning waste logs can't use up the invoice scans.)

Each should end with "Deployed Functions on project YOUR-REF: ...".
These keep Supabase's sign-in check on (no `--no-verify-jwt`): only signed-in users
can reach them, and the functions then let only owners and managers in.

## 5. Push the app and try it

```
git add -A
git commit -m "Add invoice photo scanning"
git push
```

When GitHub Actions finishes: **Invoices** > **📷 Scan invoice** > take a photo > **Read invoice**.

1. **Confirm** the vendor, invoice number, date and total against the paper. The total is what
   every line gets checked against next, so get it right here.
2. **Check the items.** Each line goes on as a product, a **charge** (money that isn't a product:
   delivery, deposits, a subscription, a credit), or is skipped. Anything that isn't a line,
   like a fee written in by hand, goes under **Other charges**. Tax becomes its own charge.
   The bottom of the screen says whether it all adds up to the invoice total.
3. **Supplies.** Things that never go in a recipe (paper goods, bar towels, mop heads,
   toilet paper, cleaning chemicals, glassware) are tagged **Supply · not for recipes**.
   They're still products: counted and ordered like anything else, but they're never offered
   as ingredients and stay out of pour cost and variance. Tap the tag to flip a line either
   way; if the line is matched to a product, the product changes too (it asks first).

Starting a bar from scratch? On the check screen, **+ Add N as new products** turns every
unmatched line into a product (name, bottle size, case size, price) and adds the vendor
if it's new. A few invoices fill in most of a bar's product list.

The first invoice from a vendor needs the most checking. Every match you make is
remembered for that vendor (by item code, or by the line's words), so the next invoice
from them is mostly matched already.

Tips for good photos:

- Flat on the bar, in good light, the whole page in the frame
- One photo per page, up to 4 pages
- A PDF invoice: take a screenshot of each page and scan those

## If something's off

- **"Scanning isn't set up yet"**: the `ANTHROPIC_API_KEY` secret is missing (step 3).
- **"Couldn't reach the scanner"**: that function isn't deployed (step 4).
- **"Scan permission isn't set up yet"**: run `supabase/ai-consent.sql` (step 2).
- **"Allow AI scanning first"**: that person hasn't tapped Allow, or turned it off. It's in Settings > AI scanning. An old iPhone version can't ask: update it, or tap Allow on the website.
- **"Scan limits aren't set up yet"**: run the SQL file it names (step 2).
- **"This bar has used its ... scans"**: the limit did its job. Type the invoice in, or raise that bar's limit (step 2).
- **"Scanning is taking a break..."**: all of Agave hit its cap. If it's real customers, raise it (`supabase/security.sql`, part 5).
- **"Claude couldn't read the invoice: ..."**: often out of credit, or the key was deleted. Check Billing in the Anthropic console.
- **Lines look wrong**: Supabase > Edge Functions > scan-invoice > **Logs** shows each call.

## Adding recipe scanning

If invoice scanning already works, it's two steps:

1. SQL Editor > New query > paste all of `supabase/recipe-scanning.sql` > **Run**
   ("Success. No rows returned").
2. Terminal, in the `bar-tool` folder:
   ```
   npx supabase functions deploy scan-recipes --remote=YOUR-REF --use-api
   ```

It uses the same `ANTHROPIC_API_KEY`. Then push the app.

**Using it:** **All Recipes** > **📷 Scan recipes** > photograph up to 30 pages > **Read**.
Pages are read two at a time, and recipes show up as each page finishes. On each recipe,
check the name, glass, garnish, price, method and amounts. Each ingredient is matched to
one of yours (no tag), a close match to check (**check**), or a **new** ingredient.
Recipes you already have start un-ticked. **Save** adds the ticked ones, prep recipes
(syrups, infusions) first, so the cocktails that use them get their cost.

**Make a grid:** on a food recipe, **Make a grid** sends its ingredients and directions to the same
`scan-recipes` function to be sorted. Each try uses one recipe page. This also needs `scan-recipes`
deployed again (step 2 above), and there's no SQL to run.

**Typing one in Spanish:** when Agave is set to Spanish, **+** opens one box to type the whole
recipe in. The same `scan-recipes` function reads it and saves it in English, with the cook's own
words beside it. Each one read uses one recipe page, and so does each small fix typed in Spanish.
This needs `scan-recipes` deployed again (step 2 above). There's no SQL to run.

New ingredients have no cost until they're linked to a product or a prep recipe on the
Ingredients page. That's the step that turns a recipe book into costed recipes.

What's not built yet (FIXME): saving the photos (the invoice, and pictures of the drinks).
