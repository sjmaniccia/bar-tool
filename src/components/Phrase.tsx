// ===== Phrase.tsx =====
// A translated sentence with links inside it. [Brackets] mark the linked words, in order, so
// each language can put them wherever its own sentence needs them:
//     <Phrase text="Add some [recipes], or start from the [classics]." links={["/recipes", "/classics"]} />

import { Link } from "react-router";
import { t } from "../language";

export default function Phrase({ text, links }: { text: string; links: string[] }) {
    // "Add some [recipes]." -> "Add some ", "recipes", "." (every second piece was in brackets)
    const pieces = t(text).split(/[[\]]/);
    return <>{pieces.map((piece, i) => i % 2 === 1 ? <Link key={i} to={links[(i - 1) / 2]}>{piece}</Link> : piece)}</>;
}
