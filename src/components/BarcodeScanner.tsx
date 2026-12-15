// ===== BarcodeScanner.tsx =====
// Scan a bottle's barcode with the phone or laptop camera (barcodeReader.ts does the reading,
// on iPhones too).
//     WHEN a code is seen, hand it to onScan and keep watching for the next bottle
//     WHILE paused (a question is open on top), keep the camera on but report nothing. Closing and
//         reopening the camera instead would count the bottle still in view a second time
//
// A USB or Bluetooth scanner doesn't need this: it types the code into the
// search box and presses Enter, like a keyboard.

import { useEffect, useRef, useState } from "react";
import { barcodeReader } from "./barcodeReader";
import { t } from "../language";

const LOOK_EVERY = 200;     // ms between looks
const SAME_AGAIN = 2000;    // ms before the same bottle counts as another one

export default function BarcodeScanner({ onScan, onClose, hint, paused = false }: {
    onScan: (code: string) => void; onClose: () => void; hint?: string; paused?: boolean;
}) {
    const video = useRef<HTMLVideoElement>(null);
    const box = useRef<HTMLDivElement>(null);
    const [error, setError] = useState("");
    // Keep the latest onScan in a ref, so a redraw doesn't restart the camera
    const scanned = useRef(onScan);
    scanned.current = onScan;
    const resting = useRef(paused);
    resting.current = paused;

    // WHEN opened: bring the camera picture onto the screen (on a phone it can open below the fold)
    useEffect(() => box.current?.scrollIntoView({ block: "center" }), []);

    // WHEN opened: start the back camera, then look for a barcode a few times a second
    //     (the next look waits for the last one to finish, so a slow phone never falls behind)
    // WHEN closed: stop the camera
    useEffect(() => {
        let stream: MediaStream | null = null;
        let timer = 0;
        let closed = false;
        let last = "";
        let lastAt = 0;

        async function start() {
            try {
                // Sharper than the default, so the thin bars show up
                stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }
                });
            } catch {
                if (!closed) setError(t("Couldn't open the camera. Check that Agave is allowed to use it, or type the barcode instead."));
                return;
            }
            // Closed while the phone was asking permission: turn the camera straight off
            if (closed) return stopCamera();
            if (video.current) {
                video.current.srcObject = stream;
                void video.current.play().catch(() => { /* closed before it started */ });
            }
            try {
                const read = await barcodeReader();
                if (!closed) void look(read);
            } catch {
                stopCamera();
                if (!closed) setError(t("The scanner couldn't load. Connect to the internet once, or type the barcode instead."));
            }
        }

        async function look(read: (video: HTMLVideoElement) => Promise<string[]>) {
            if (video.current && video.current.readyState >= 2 && video.current.videoWidth > 0) {
                const code = (await read(video.current).catch(() => []))[0];
                if (closed) return;
                // The same bottle stays in view for a moment: count it again only once it's been a while
                //     WHILE paused: only keep track of that same bottle, so a new one still counts afterwards
                const isNew = code !== last || Date.now() - lastAt > SAME_AGAIN;
                if (code && isNew && !resting.current) scanned.current(code);
                if (code && (code === last || !resting.current)) {
                    last = code;
                    lastAt = Date.now();
                }
            }
            timer = window.setTimeout(() => void look(read), LOOK_EVERY);
        }

        function stopCamera() {
            stream?.getTracks().forEach((t) => t.stop());
        }

        void start();
        return () => {
            closed = true;
            window.clearTimeout(timer);
            stopCamera();
        };
    }, []);

    return (
        <div className="scanner" ref={box}>
            {error ? <p className="error" role="alert">{error}</p> : <video ref={video} muted playsInline className="scanner-video" />}
            <div className="button-row">
                {!error && <span className="muted small">{hint ?? t("Point at a barcode. Each scan adds one.")}</span>}
                <button type="button" className="secondary" onClick={onClose}>{t(error ? "Close" : "Stop scanning")}</button>
            </div>
        </div>
    );
}
