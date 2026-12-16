// ===== smooth.test.ts =====
// Which page changes get animated. (How they look is checked by eye: tests have no screen.)

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { smoothPages } from "./smooth";

type Router = Parameters<typeof smoothPages>[0];
let asked: [unknown, { viewTransition?: boolean } | undefined][];
let router: Router;

beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    asked = [];
    router = {
        state: { location: { pathname: "/menus" } }, subscribe: () => () => {},
        navigate: (to: unknown, options?: { viewTransition?: boolean }) => { asked.push([to, options]); return Promise.resolve(); }
    } as unknown as Router;
    smoothPages(router);
});
afterEach(() => vi.unstubAllGlobals());

const animated = () => asked[asked.length - 1][1]?.viewTransition;

it("animates a new page, even when the link sends viewTransition: undefined", () => {
    void router.navigate("/menus/classics", { viewTransition: undefined });
    expect(animated()).toBe(true);
    void router.navigate({ pathname: "/recipes" });
    expect(animated()).toBe(true);
});

it("leaves alone the same page, a redirect, and back", () => {
    void router.navigate("/menus?sort=name");
    expect(animated()).toBe(false);
    void router.navigate("/menus/classics", { replace: true });
    expect(animated()).toBe(false);
    void router.navigate(-1);
    expect(asked[asked.length - 1]).toEqual([-1, undefined]);
});

it("holds still with Reduce Motion on", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    void router.navigate("/recipes");
    expect(animated()).toBe(false);
});
