// ===== useScrollMemory.ts =====
// A new page opens at the top. Going back lands where you were, so a long list doesn't lose your place.
//     Each visit to a page has its own key, so the same page opened fresh still starts at the top

import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";

export function useScrollMemory() {
    const { key, pathname } = useLocation();
    const back = useNavigationType() === "POP";
    const spots = useRef(new Map<string, number>());
    const now = useRef(key);

    useEffect(() => {
        const note = () => { spots.current.set(now.current, window.scrollY); };
        window.addEventListener("scroll", note, { passive: true });
        return () => window.removeEventListener("scroll", note);
    }, []);

    // Before the new page is drawn, so it's never seen in the wrong spot
    useLayoutEffect(() => { now.current = key; }, [key]);
    useLayoutEffect(() => {
        window.scrollTo(0, back ? spots.current.get(key) ?? 0 : 0);
        // only when the page changes: a new filter on the same page stays put
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);
}
