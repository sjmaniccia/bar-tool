// ===== voice.ts =====
// Listening, for counting out loud (components/VoiceCount.tsx). What the words mean: data/voiceCount.ts.
//
//     IN the iPhone app   the phone's own speech recognition (a Capacitor plugin). It stays on the
//                         phone when the phone can do that for the language, so it works in a
//                         walk-in with no signal; otherwise the phone asks Apple, like dictation.
//                         The bar's bottle names are passed along, so "Espolòn" is heard right.
//     ON the web          the browser's speech recognition (Chrome, Safari, Edge). Those send the
//                         sound to Google or Apple. Firefox has none: the mic button stays hidden.
//
//     ONE PHRASE AT A TIME   listen -> words come in as they're said (onHearing)
//                            -> a short pause means they're done -> the phrase (onPhrase)
//                            -> listen again, until stop() or nothing is said for a while
//     Recognizers offer a few versions of what they heard; all are passed on, best first.

import { isNative } from "./native";
import { t } from "./language";

export interface ListenOptions {
    language: string;                         // "en-US", "es-MX"
    names: string[];                          // the bottles, so the phone listens for them
    onHearing: (text: string) => void;        // what's being said, as it's said
    onPhrase: (versions: string[]) => void;   // a finished phrase
    onStop: (why: string) => void;            // stopped by itself: "" = asked to, else what to tell the person
}

export interface Listening {
    stop: () => void;
}

const PAUSE_MS = 1100;          // this long with no new words = the phrase is done
const QUIET_MS = 60000;         // nothing said for a minute: stop (battery, and the mic dot)

// Can this phone or browser listen at all?
export function canListen(): boolean {
    return isNative || webRecognizer() !== null;
}

export function startListening(options: ListenOptions): Promise<Listening | string> {
    return isNative ? listenOnPhone(options) : Promise.resolve(listenInBrowser(options));
}

const NO_MIC = () => t("Agave can't use the microphone. Turn on Microphone and Speech Recognition for Agave in your phone's Settings.");


// ===== In the iPhone app =====
async function listenOnPhone(options: ListenOptions): Promise<Listening | string> {
    const { SpeechRecognition } = await import("@capgo/capacitor-speech-recognition");
    try {
        let allowed = (await SpeechRecognition.checkPermissions()).speechRecognition;
        if (allowed !== "granted") allowed = (await SpeechRecognition.requestPermissions()).speechRecognition;
        if (allowed !== "granted") return NO_MIC();
        if (!(await SpeechRecognition.available()).available) return t("Speech recognition isn't available on this phone right now.");
    } catch {
        return t("Speech recognition isn't available on this phone right now.");
    }
    // On the phone when it can be (the legacy recognizer: it also takes the bottle names)
    const onPhone = await SpeechRecognition.isOnDeviceRecognitionAvailable({ language: options.language, preferLegacyRecognizer: true })
        .then((r) => r.available).catch(() => false);

    let on = true;
    let latest: string[] = [];
    let pause: ReturnType<typeof setTimeout> | undefined;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const end = (why: string) => {
        if (!on) return;
        on = false;
        clearTimeout(pause);
        clearTimeout(quiet);
        void SpeechRecognition.forceStop().catch(() => {});
        void SpeechRecognition.removeAllListeners();
        options.onStop(why);
    };
    const stillQuiet = () => {
        clearTimeout(quiet);
        quiet = setTimeout(() => end(t("Stopped listening after a quiet minute.")), QUIET_MS);
    };

    async function listen() {
        if (!on) return;
        latest = [];
        try {
            await SpeechRecognition.start({
                language: options.language, partialResults: true, maxResults: 5, addPunctuation: false,
                contextualStrings: options.names, useOnDeviceRecognition: onPhone, preferLegacyRecognizer: true
            });
            failures = 0;
        } catch (e) {
            // Starting again right after a stop can be refused once; a second time is a real problem
            failures++;
            if (failures >= 3) end(t("Couldn't start listening: {why}", { why: e instanceof Error ? e.message : String(e) }));
            else setTimeout(() => void listen(), 400);
        }
    }

    await SpeechRecognition.addListener("partialResults", (event) => {
        const matches = (event.matches ?? []).filter((m) => m.trim() !== "");
        if (!on || matches.length === 0) return;
        latest = matches;
        options.onHearing(matches[0]);
        stillQuiet();
        // A pause: they're done with this one. Stopping makes the phone send its final version
        clearTimeout(pause);
        pause = setTimeout(() => void SpeechRecognition.stop().catch(() => {}), PAUSE_MS);
    });
    // Stopped (after a pause, or by itself): hand over the phrase, then listen again
    await SpeechRecognition.addListener("readyForNextSession", () => {
        clearTimeout(pause);
        if (latest.length > 0) options.onPhrase(latest);
        latest = [];
        void listen();
    });
    await SpeechRecognition.addListener("error", (event) => {
        // Codes look like "KAFASSISTANTERRORDOMAIN_1110" (Apple's error area + number)
        if (/_1110$|_301$|_203$|_216$/.test(event.code)) return;          // heard nothing: just listen again
        if (/PERMISSION/.test(event.code)) end(NO_MIC());
        else if (event.code === "UNSUPPORTED_LOCALE" || event.code === "RECOGNIZER_UNAVAILABLE") end(t("This phone can't listen in this language right now. If you're offline, try again with a connection."));
        else if (failures >= 2) end(t("Listening stopped: {why}", { why: event.message }));
    });

    stillQuiet();
    await listen();
    return { stop: () => end("") };
}


// ===== In a browser =====
interface WebResult { isFinal: boolean; length: number; [i: number]: { transcript: string } }
interface WebRecognizer {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    maxAlternatives: number;
    onresult: ((event: { results: ArrayLike<WebResult> }) => void) | null;
    onend: (() => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    start: () => void;
    abort: () => void;
}

function webRecognizer(): (new () => WebRecognizer) | null {
    const w = globalThis as unknown as { SpeechRecognition?: new () => WebRecognizer; webkitSpeechRecognition?: new () => WebRecognizer };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function listenInBrowser(options: ListenOptions): Listening | string {
    const Found = webRecognizer();
    if (Found === null) return t("This browser can't listen. Try Chrome or Safari.");
    const Make: new () => WebRecognizer = Found;
    let on = true;
    let latest: string[] = [];
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let recognizer: WebRecognizer | null = null;

    const end = (why: string) => {
        if (!on) return;
        on = false;
        clearTimeout(quiet);
        recognizer?.abort();
        options.onStop(why);
    };
    const stillQuiet = () => {
        clearTimeout(quiet);
        quiet = setTimeout(() => end(t("Stopped listening after a quiet minute.")), QUIET_MS);
    };

    // The browser ends each phrase itself at a pause; then it's started again
    function listen() {
        if (!on) return;
        latest = [];
        recognizer = new Make();
        recognizer.lang = options.language;
        recognizer.continuous = false;
        recognizer.interimResults = true;
        recognizer.maxAlternatives = 5;
        recognizer.onresult = (event) => {
            const result = event.results[event.results.length - 1];
            const versions: string[] = [];
            for (let i = 0; i < result.length; i++) if (result[i].transcript.trim() !== "") versions.push(result[i].transcript);
            if (versions.length === 0) return;
            latest = versions;
            options.onHearing(versions[0]);
            stillQuiet();
        };
        recognizer.onerror = (event) => {
            if (event.error === "not-allowed" || event.error === "service-not-allowed") end(t("Agave can't use the microphone. Allow it for this site in your browser, then try again."));
            else if (event.error === "network") end(t("Listening needs a connection in this browser."));
        };
        recognizer.onend = () => {
            if (latest.length > 0) options.onPhrase(latest);
            latest = [];
            if (on) setTimeout(listen, 150);
        };
        try {
            recognizer.start();
        } catch {
            end(t("This browser can't listen. Try Chrome or Safari."));
        }
    }

    stillQuiet();
    listen();
    return { stop: () => end("") };
}
