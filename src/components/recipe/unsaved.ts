// ===== unsaved.ts =====
// What's still being typed on the recipe page, and asking before anyone leaves it.
//
//     FORMS    boxes with their own Done or Add button (Edit details, directions, a new ingredient).
//              Save finishes them first, so nothing typed is left out
//     BUSY     changes still being put in English (cloud/readWords.ts)
//     LEAVING  switching location or signing out asks here first: okToLeave().
//              Links and the Back button are caught by SaveBar itself

import { useEffect, useRef } from "react";
import { draftChanged } from "../../data/draft";
import { redraw } from "../../data/storage";

// finish -> FALSE if something typed needs fixing first (the form says what)
interface Form { dirty: boolean; finish: () => boolean | Promise<boolean> }

const forms = new Set<{ current: Form }>();
const busy = new Set<Promise<unknown>>();

export function useUnsavedForm(dirty: boolean, finish: Form["finish"]) {
    const form = useRef<Form>({ dirty, finish });
    form.current = { dirty, finish };
    useEffect(() => {
        forms.add(form);
        return () => {
            forms.delete(form);
            redraw();       // closed with Cancel: nothing waiting anymore
        };
    }, []);
    useEffect(() => redraw(), [dirty]);      // so the Save bar comes and goes
}

// Remember a change that's still on its way
export function onItsWay<T>(change: Promise<T>): Promise<T> {
    busy.add(change);
    const over = () => { busy.delete(change); redraw(); };
    change.then(over, over);
    return change;
}

export function stillTyping(): boolean {
    return busy.size > 0 || [...forms].some((form) => form.current.dirty);
}

export function anythingUnsaved(): boolean {
    return draftChanged() || stillTyping();
}

// Finish everything typed -> FALSE if something needs fixing
export async function finishTyping(): Promise<boolean> {
    leaveTheBox();
    await new Promise((done) => setTimeout(done, 0));
    for (const form of [...forms]) {
        if (form.current.dirty && !(await form.current.finish())) return false;
    }
    while (busy.size > 0) await Promise.allSettled([...busy]);
    return true;
}

// Saved or discarded: nothing typed is waiting anymore
//     (after Discard the page starts its boxes over, so the old words are gone from them too)
export function dropTyping() {
    for (const form of forms) form.current = { ...form.current, dirty: false };
    busy.clear();
}

// Amounts and names save when you leave their box, so leave it
export function leaveTheBox() {
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches("input, textarea")) document.activeElement.blur();
}

// The Save bar on screen answers this one
let ask: (() => Promise<boolean>) | null = null;

export function setAsker(asker: (() => Promise<boolean>) | null) {
    ask = asker;
}

// Before leaving some way that isn't a link -> TRUE to go ahead (nothing unsaved, or saved or discarded just now)
export async function okToLeave(): Promise<boolean> {
    if (ask === null) return true;
    leaveTheBox();
    return anythingUnsaved() ? ask() : true;
}
