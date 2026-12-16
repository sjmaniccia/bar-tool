// ===== LineIcon.tsx =====
// A thin outline icon from one path, drawn in the text's color (Print, Menu and the like)
// The two that used to look alike, one drawing each for the whole app:
//     SCAN_ICON     read a paper in (a recipe, an invoice, the waste log): lines of writing inside a frame, like the iPhone's own
//     CAMERA_ICON   a picture: a photo of the drink, or the camera itself

export const SCAN_ICON = "M3 8V5a2 2 0 0 1 2-2h3 M16 3h3a2 2 0 0 1 2 2v3 M21 16v3a2 2 0 0 1-2 2h-3 M8 21H5a2 2 0 0 1-2-2v-3 M8 8.5h8 M8 12h8 M8 15.5h5";
export const CAMERA_ICON = "M4 8h3l2-3h6l2 3h3v11H4z M12 9.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7";

export const TRASH_ICON = "M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3";

export function Icon({ d, size = 20 }: { d: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={d} />
        </svg>
    );
}
