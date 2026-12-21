// ===== return-address.ts =====
// Square sends people back to Agave after they approve it. Only to Agave itself, never to a
// link someone slipped in.
//
//     isAgaveAddress(address, "https://www.getagaveapp.com/,http://localhost:5173/")
//         the same site exactly (https, name and port), and inside the same folder
//         "https://www.getagaveapp.com.evil.example/" starts the same way, but isn't the same site

export function isAgaveAddress(address: unknown, list: string): boolean {
    const here = parse(address);
    if (here === null) return false;
    return list.split(",").some((entry) => {
        const ours = parse(entry.trim());
        return ours !== null && ours.origin === here.origin && folder(here).startsWith(folder(ours));
    });
}

function parse(address: unknown): URL | null {
    try {
        const url = new URL(String(address));
        return url.protocol === "https:" || url.protocol === "http:" ? url : null;
    } catch {
        return null;
    }
}

// "/bar-tool" and "/bar-tool/" are the same folder; "/bar-tool-2" isn't inside it
const folder = (url: URL) => (url.pathname.endsWith("/") ? url.pathname : url.pathname + "/");
