// ===== AllergenCheck.tsx =====
// Check allergens: every ingredient your recipes use that nobody has confirmed yet, the most
// used first. Agave's guess from the name is already picked, so most take one tap:
//     TAP an allergen to add or take it off (nothing is saved yet)
//     CONFIRM saves what's picked, and the ingredient leaves the list
// Until an ingredient is confirmed, recipes say "Not checked for allergens yet" (data/allergens.ts).

import { useState } from "react";
import { Link } from "react-router";
import PageTop from "../components/PageTop";
import { useSession } from "../cloud/session";
import { useDb } from "../data/storage";
import { ALLERGENS, guessAllergens, setAllergens, toCheck, type Allergen } from "../data/allergens";
import type { Ingredient } from "../data/types";
import { t } from "../language";

export default function AllergenCheck() {
    const db = useDb();
    const staff = useSession().place?.role === "staff";
    const list = toCheck(db);

    return (
        <div className="page">
            <PageTop title={t("Check allergens")} back={{ to: "/ingredients", label: "Ingredients" }}
                sub={staff ? undefined : list.length === 0 ? undefined
                    : t(list.length === 1 ? "1 ingredient to check. Tap what's in it, then Confirm." : "{n} ingredients to check. Tap what's in each one, then Confirm.", { n: list.length })} />
            {staff ? (
                <section className="card"><p className="muted">{t("A manager checks these. Ask one if you're not sure what's in a drink.")}</p></section>
            ) : list.length === 0 ? (
                <section className="card empty">
                    <p>{t("Every ingredient in your recipes has been checked.")}</p>
                    <Link to="/recipes">{t("Back to recipes")}</Link>
                </section>
            ) : (
                <section className="card allergen-check">
                    {list.map(({ ingredient, recipes }) => <CheckRow key={ingredient.id} ingredient={ingredient} recipes={recipes} />)}
                </section>
            )}
        </div>
    );
}

// One ingredient: the guess picked, change it, Confirm
function CheckRow({ ingredient, recipes }: { ingredient: Ingredient; recipes: number }) {
    const [picked, setPicked] = useState<Allergen[]>(() => guessAllergens(ingredient.name));
    const toggle = (a: Allergen) => setPicked(picked.includes(a) ? picked.filter((x) => x !== a) : [...picked, a]);
    return (
        <div className="allergen-check-row">
            <div className="allergen-check-top">
                <span>
                    <Link to={"/ingredients/" + ingredient.id}><strong>{ingredient.name}</strong></Link>
                    <span className="muted small"> · {t(recipes === 1 ? "1 recipe" : "{n} recipes", { n: recipes })}</span>
                </span>
                <button className="small-button" onClick={() => setAllergens(ingredient.id, picked)}>{t(picked.length > 0 ? "Confirm" : "Confirm: none")}</button>
            </div>
            <div className="chip-row">
                {ALLERGENS.map((a) => (
                    <button key={a} type="button" className={"pick-chip small-chip" + (picked.includes(a) ? " on" : "")} aria-pressed={picked.includes(a)} onClick={() => toggle(a)}>{t(a)}</button>
                ))}
            </div>
        </div>
    );
}
