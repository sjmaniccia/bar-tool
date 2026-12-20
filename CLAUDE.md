# Agave (repo: bar-tool)

Recipe costing, inventory, ordering and staff training for bars, kitchens and breweries.
It's built by a former bar manager for people who've worked in the industry. The goal is
to make middle managers' lives easier. Smaller bars with smaller budgets are the target.

Live at www.getagaveapp.com (GitHub Pages). Also an iPhone app via Capacitor.

## Stack
React 19, TypeScript, Vite, React Router, Vitest. Supabase (Postgres, Auth, Realtime,
Edge Functions) with Row Level Security. Capacitor for iOS. Stripe for Agave Pro.

## Commands
```
npm run dev        # local copy at http://localhost:5173
npm test           # Vitest
npm run test:ux    # design tests in real browsers: iPhone, iPad, web (a few minutes)
npm run typecheck  # tsc --noEmit
npm run build      # typecheck + build into dist/
npm run ios        # build + sync into the iOS project
```
Run `npm test` and `npm run typecheck` after every change, and fix what breaks before
calling it done.

## Layout
- `src/data/`: all data and math, no screens. Costing lives in `costing.ts` only.
- `src/cloud/`: Supabase: accounts, sync, roles, POS, scanning
- `src/pages/`: one file per screen. `src/components/`: shared pieces.
- `src/styles.css`: the one stylesheet. Every color is a variable at the top (light + dark).
- `supabase/*.sql`: the schema plus one file per feature. `supabase/functions/`: Edge Functions.
- `SETUP-*.md`: step-by-step setup guides, one per service.

## Code style
- 4-space indentation, always.
- Prefer iterative solutions to recursive ones where possible.
- Start each file with a `// ===== name.ts =====` header and a plain-English summary.
- Explain logic in comments as short pseudocode with capitalized keywords (IF / ELSE / FOR EACH).
- Mark anything unfinished with `FIXME:`.
- Comments and UI text are plain, friendly English with no jargon.
- Keep math out of screens. Put it in `src/data/` with a test next to it.

## Product rules (don't break these)
- UI words: "location" for the business (code still says `place`, so don't rename it) and
  "storage areas". The section is "Inventory", not "Counts".
- Access levels: staff < manager < GM < owner. A GM is basically the owner (sales numbers
  included) but can't promote another GM. Making someone a manager needs a confirm step.
- Staff can't copy a location's recipes. A bartender only takes recipes they created.
  Losing access to a location means losing all of its recipes and data.
- Recipes are the center of the app. Costing is optional.
- Every new location starts with a clearly labeled (Example) worked example. No "start blank."
- Setup is the name of the game. Keep first-time setup to one question. Keep beginner
  screens simple, with details a tap away.
- Phones first: fast, uncluttered, icons over text buttons. Works offline (walk-in coolers
  have no Wi-Fi).
- Look: white, one Agave green, light and dark mode, readable for all ages. No gradients.
- Managers pick what to order. Show the cheapest vendor, but never force it.
- No paid per-use services (texting, etc.) unless there are spend caps and scan limits.

## Database and secrets
- RLS is on for every table. Any new table gets policies in the same change.
- Database changes go in a new `supabase/<feature>.sql` that's safe to run again. Add it to
  the table in SETUP-SUPABASE.md. I paste these into the Supabase SQL editor by hand, so
  tell me which files to run and in what order.
- API keys (Square, Toast, scanning, Stripe) live only in Edge Functions, never in `src/`.
- Never commit `.env` files.

## Working with me
- Explain your reasoning and plan before big changes. I want to understand code before
  accepting it.
- When pointing me to code, give the file and line number.
- Keep shipping steps simple and the same every time.
- Ask before pushing: a push to `main` deploys the live site.
