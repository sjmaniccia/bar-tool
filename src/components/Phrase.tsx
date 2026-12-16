// ===== Phrase.tsx =====
// A translated sentence with links inside it. [Brackets] mark the linked words, in order, so
// each language can put them wherever its own sentence needs them:
//     <Phrase text="Add some [recipes], or start from the [classics]." links={["/recipes", "/menus/classics"]} />

import { Link } from "react-router";
import { t } from "../language";

export default function Phrase({ text, links }: { text: string; links: string[] }) {
    // "Add some [recipes]." -> "Add some ", "recipes", "." (every second piece was in brackets)
    const pieces = t(text).split(/[[\]]/);
    return <>{pieces.map((piece, i) => i % 2 === 1 ? <Link key={i} to={links[(i - 1) / 2]}>{piece}</Link> : piece)}</>;
}

// A translated sentence with a name in bold where its {blank} is:
//     <BoldName text={t("Join {place}")} name="Shady's Corner" />     -> Join **Shady's Corner**
export function BoldName({ text, name }: { text: string; name: string }) {
    const [before, after = ""] = text.split(/\{\w+\}/);
    return <>{before}<strong>{name}</strong>{after}</>;
}
