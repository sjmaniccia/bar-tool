// ===== barcodeReader.ts =====
// Reads barcodes out of a camera picture, on any phone.
//
//     IF the browser has its own reader (Chrome on Android and Mac) -> use it, nothing to load
//     ELSE (every iPhone) -> load ours, once: zxing, about 1 MB, part of the app itself,
//          so it isn't fetched from anyone else's website
//
// Opening a count calls warmUpReader(), so the reader is already on the phone before
// someone carries it into a walk-in with no Wi-Fi.

// A picture to look at -> every barcode in it, as text
export type ReadBarcodes = (video: HTMLVideoElement) => Promise<string[]>;

// The browser's own reader isn't in TypeScript's built-in types yet, so describe the bit we use
interface Detector {
    detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
interface DetectorClass {
    new (options: { formats: string[] }): Detector;
    getSupportedFormats?: () => Promise<string[]>;
}

const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"];
const MAX_WIDTH = 1280;     // a bigger picture is slower and doesn't read any better

async function browserReader(): Promise<ReadBarcodes | null> {
    const Barcode = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (!Barcode) return null;
    try {
        // Some browsers have the reader but can't read bottle barcodes with it
        const can = await Barcode.getSupportedFormats?.() ?? NATIVE_FORMATS;
        const formats = NATIVE_FORMATS.filter((f) => can.includes(f));
        if (!formats.includes("ean_13") || !formats.includes("upc_a")) return null;
        const detector = new Barcode({ formats });
        return async (video) => (await detector.detect(video)).map((found) => found.rawValue);
    } catch {
        return null;
    }
}

async function ourReader(): Promise<ReadBarcodes> {
    const [{ prepareZXingModule, readBarcodes }, { default: wasmUrl }] = await Promise.all([
        import("zxing-wasm/reader"),
        import("zxing-wasm/reader/zxing_reader.wasm?url")
    ]);
    await prepareZXingModule({ overrides: { locateFile: () => wasmUrl }, fireImmediately: true });
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d", { willReadFrequently: true })!;
    return async (video) => {
        const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        pen.drawImage(video, 0, 0, canvas.width, canvas.height);
        const found = await readBarcodes(pen.getImageData(0, 0, canvas.width, canvas.height), {
            formats: ["EAN13", "EAN8", "UPCA", "UPCE", "Code128"], tryHarder: true, maxNumberOfSymbols: 1
        });
        return found.filter((f) => f.isValid).map((f) => f.text);
    };
}

// Get the reader ready (once; IF it fails, the next try starts over)
let ready: Promise<ReadBarcodes> | null = null;
export function barcodeReader(): Promise<ReadBarcodes> {
    ready ??= browserReader().then((reader) => reader ?? ourReader()).catch((error) => {
        ready = null;
        throw error;
    });
    return ready;
}

export function warmUpReader() {
    if (cameraScanAvailable()) void barcodeReader().catch(() => { /* offline: the scanner says so if it's opened */ });
}

export function cameraScanAvailable(): boolean {
    return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}
