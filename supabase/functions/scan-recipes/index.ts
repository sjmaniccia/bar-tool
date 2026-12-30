// ===== scan-recipes/index.ts =====
// Reads ONE page of a recipe book with Claude and returns the recipes on it as data.
// The app sends a stack of pages one at a time, so a slow page doesn't hold up the rest
// and each page counts once against the bar's recipe allowance (recipe-scanning.sql, free-scans.sql).
//
//     POST {barId, images: [{mediaType, data (base64)}]}  (exactly 1 page)
//       or {barId, typed: "Salsa verde. 1 kg de tomatillo...", language: "es"}   (one recipe, typed in)
//     -> {recipes, warnings, usage}   see _shared/recipe-scan.ts for the shape
//
//     POST {barId, grid: {ingredients: ["2 cups flour"...], directions}}   (sort a saved recipe's steps)
//     -> {steps, split, usage}        see _shared/recipe-grid.ts
//
//     CHECK, CLAIM a recipe page (or a typed recipe), ASK Claude   (_shared/scan-server.ts)
//     CLEAN the answer (amounts, units) and send it back
// Nothing is saved here: the app shows the recipes for review first.
// FIXME: cut out each recipe's picture and keep it in Supabase Storage.

import { allowed, askClaude, claimScan, CORS, env, json, readImages } from "../_shared/scan-server.ts";
import { cleanSteps, GRID_TOOL, gridInstructions, readGridRequest } from "../_shared/recipe-grid.ts";
import { cleanRecipes, MAX_TYPED, RECIPE_INSTRUCTIONS, RECIPE_TOOL, typedInstructions } from "../_shared/recipe-scan.ts";

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "Use POST." }, 405);
    try {
        const body = await req.json();
        if (typeof body.barId !== "string") return json({ error: "Missing barId." }, 400);
        const userId = await allowed(req, body.barId, "recipes");
        if (userId instanceof Response) return userId;

        // "Make a grid": text only, one from the typed recipes allowance
        if (body.grid !== undefined) {
            const ask = readGridRequest(body.grid);
            if (typeof ask === "string") return json({ error: ask }, 400);
            if (!env("ANTHROPIC_API_KEY")) return json({ error: "Scanning isn't set up yet: add ANTHROPIC_API_KEY in Supabase secrets." }, 500);
            const usage = await claimScan(body.barId, userId, 1, "typed");
            if (usage instanceof Response) return usage;
            const answer = await askClaude([], GRID_TOOL, gridInstructions(ask), 6000, usage.scan_id!, "steps");
            if (answer instanceof Response) return answer;
            if (answer.cutOff) return json({ error: "That recipe is too long for a grid.", usage }, 422);
            return json({ ...cleanSteps(answer.input), usage });
        }

        // Typed text needs no photo; it has its own allowance (free-scans.sql)
        const typed = typeof body.typed === "string" ? body.typed.trim() : null;
        if (typed === "") return json({ error: "Type the recipe first." }, 400);
        if (typed !== null && typed.length > MAX_TYPED) return json({ error: "That's too long to read at once. Try one recipe at a time." }, 400);
        if (typed !== null && !env("ANTHROPIC_API_KEY")) return json({ error: "Scanning isn't set up yet: add ANTHROPIC_API_KEY in Supabase secrets." }, 500);
        const images = typed !== null ? [] : readImages(body, 1);
        if (images instanceof Response) return images;
        const instructions = typed !== null ? typedInstructions(typed, typeof body.language === "string" ? body.language : "en") : RECIPE_INSTRUCTIONS;

        const usage = await claimScan(body.barId, userId, 1, typed !== null ? "typed" : "recipe");
        if (usage instanceof Response) return usage;
        const answer = await askClaude(images, RECIPE_TOOL, instructions, 8000, usage.scan_id!, "recipes");
        if (answer instanceof Response) return answer;

        const { recipes, warnings } = cleanRecipes(answer.input, typed !== null);
        if (answer.cutOff) warnings.push("There's a lot here and it may be cut off. Check the last recipe.");
        return json({ recipes, warnings, usage });
    } catch (e) {
        console.error(e);
        return json({ error: e instanceof Error ? e.message : "Something went wrong." }, 500);
    }
});
