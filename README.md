# נקודה · Nekuda

<div dir="rtl">

נקודה מוסיפה ומסירה ניקוד עברי ב-PDF, ב-Word, בתמונות ובטקסט, ושומרת על העיצוב המקורי. היא חינמית, בלי הרשמה, ונבנתה בעיקר למורים שמכינים דפי עבודה.

**האתר:** https://nekuda-gamma.vercel.app

</div>

Nekuda adds and removes Hebrew nikud (vowel marks) in PDFs, Word files, images and pasted text, and keeps the original design. Files are processed in the browser. The text is sent to [Dicta](https://nakdan.dicta.org.il) for its nikud, and scanned pages are sent to Google Cloud Vision to be read.

## Run it yourself

You need [Node.js](https://nodejs.org) and the [Vercel CLI](https://vercel.com/docs/cli).

    npx vercel dev

Then open http://localhost:3000. Everything below is optional; without it the site still works.

| Variable | What it turns on |
|---|---|
| `GOOGLE_VISION_KEY` | Reading scans with Google Cloud Vision. Without it, Tesseract reads them in the browser |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Usage limits and usage counts, in an Upstash Redis store |
| `STATS_KEY` | The password of the `/stats` dashboard |

Running your own copy means calling Dicta and Google yourself, under their terms. Please also replace the name, the logos, the contact links and the site address with your own.

## Credit

Made by [YoniDev](https://yonidev.dev), by STARTOP.

## License

The code is licensed under the [GNU AGPL v3](LICENSE), version 3 only. If you run a changed version for other people, you must offer them its source code. The name "נקודה / Nekuda", the YoniDev and STARTOP names and the logos (`brand/`, the icons and `og.png`) are not covered by that license.

Built with [PyMuPDF](https://github.com/pymupdf/PyMuPDF) (AGPL), [Pyodide](https://pyodide.org) and [Tesseract.js](https://github.com/naptha/tesseract.js). Nekuda is an independent project and is not run by Dicta, Google or Artifex.

## How it works

- `index.html` – markup of the app shell and all screens
- `css/app.css` – the design system: tokens (light and dark), shell, workspace, phone layout. The serif (Noto Serif Hebrew) is for text with nikud, the sans (IBM Plex Sans Hebrew) is for the interface
- `js/app.js` – Dicta, OCR, the workspace, the two tools. After changing `css/app.css`, `js/app.js` or `js/home.js`, bump its `?v=` in `index.html`
- `js/color.js` – the color picker for marks and text on the picture: the picture's own colors (and "automatic", the letters' ink), recent ones, a palette, and hue/tone sliders. A sheet that does not dim the picture
- `js/shot.js` – after a picture on the phone: crop by four corners, turn, add pages, remove pages; an untouched page goes on as it is
- `app/sample.pdf` – the sample worksheet behind "נסו עם דף לדוגמה" (the first visit's intro and the home's first-time card)
- `js/home.js` – the phone as an app: sheets (settings, install, camera shortcut, done), the home screen (week, recent pages), the floating bar, sharing, the back button closing what is open, and the service worker registration
- `sw.js` – the service worker: the page comes from the network first (a new version is never stuck), the site's files are kept and refreshed, the engine (Pyodide, PyMuPDF, fonts) is kept for good, `/api/` is never kept. Change `VERSION` in it when its own logic changes
- `manifest.webmanifest` + `app/` – install: name, icons, home-screen shortcuts (`?action=camera`, `?action=text`, `#remove-nikud`) and the narrow screenshots Android shows in its install sheet
- `worker.js` – PyMuPDF (Pyodide/WebAssembly) engine in a Web Worker; the PDF never leaves the browser
- `py/` – Python core loaded into Pyodide: `core_web.py` (worksheet layout + JS bridge), `generic.py` (any design: in-place line replacement), `extract.py` (RTL text fix)
- `api/nakdan.js` – Vercel function proxying Dicta Nakdan (max 12 texts × 6000 chars per call)
- External assets: Pyodide 0.28.3 + fonts from jsDelivr, PyMuPDF 1.28.2 wasm wheel from PyPI
- Nikud on pictures (`js/overlay.js`): Vision gives a box per letter; the pixels refine it and store where each mark can go, in PDF points, inside the field. On render the current nikud becomes vector dots and bars drawn over the untouched image (`_put_marks`). A line falls back to erase-and-retype when its letters changed, it is too small or too tilted to measure, or the user turns it off
- The workspace has three fixed areas: the bar (the whole document: back, page or text switch, find, undo, settings, download), the surface (`data-view`: the page, or the text; text and Word have only the text) and one side panel (`data-side`: the review, or the document's settings behind the sliders button). On the phone the side panel covers the document while open, and one bottom bar holds the review count and its next step. A click on a word on the page opens it, flagged words are outlined on the page, and a line with no room for nikud is left out of the review
- The word editor works like Dicta's Nakdan: it opens next to its word (a bottom sheet on the phone) with the alternatives as a list, and a click on one applies it and moves to the next flagged word. ↑↓ pick an alternative, Enter applies, ←→ move to the next word, N to the next flagged one. Fixing letter by letter is one line below the list and stays open once opened. The spelling is chosen on the home screen and changed in the settings; it is one setting
- Editing on the picture (`js/canvas.js`) works by selecting, as in Canva, with no modes: a tap selects a mark, a letter, added text or a cover; a long press on a word (or "המילה" on a selected letter) opens it for fixing its reading. With nothing selected the bar offers "+" (a mark, text, an area), many-select by a band, and hold-to-compare. A selection gets a white handle on the page that resizes it, a small floating bar (delete, duplicate), and its own tabs (mark, size slider, color, position, the whole line) that open one panel at a time. Inside, the four tools still exist as what a tap means right now (`C.tool`). Size and color change what is selected (one mark, several, the whole line with "כל השורה", or a letter's marks): a mark's own size is `z` in its `f.hand` entry, beside its offset `d` and color `c`. New text and covers are objects in `S.objs`; they reach the engine on the draw-only field of the page, covers under everything and text over everything. The area tool reads one part of the page through `scanArea()`, the word tool fixes a misread word without touching the picture (`fixWord()`) or, when asked, covers it and writes a new one (`replaceWord()`). Text on the picture is drawn in Heebo in both the editor and the download
- The page shows the untouched image with every mark as a separate SVG shape, built from the same `OverlayNikud.items()` the download draws. A mark on a letter belongs to the word, so changing it changes the text; its offset, color and line size live in `f.hand`, keyed by measured letter so they survive spelling changes. A mark placed where no letter was measured is free (`S.free`) and reaches the engine as a draw-only field
- OCR for scanned pages / photos: Google Cloud Vision through `api/ocr.js` (needs `GOOGLE_VISION_KEY` in Vercel), falling back to Tesseract.js 6.0.1 + Hebrew model (best_int) from jsDelivr, loaded only when needed; `js/ocr-layout.js` groups OCR words into lines
- Corrections dictionary is per-browser (localStorage), seeded with default name fixes

## The phone app
Below 760px the site is an app: a dark home whose headline nikud is the brand's yellow (the vowelled text drawn in yellow under the same letters in white), this week's words as dots, the recent documents as pages (a picture of the first page, kept in the saved document), and a floating bar whose yellow dot takes a picture. Every other choice is a sheet from the bottom; the back button closes it. The work ends on one screen: share (Web Share with the file), save, copy. Installing: Chrome/Edge/Samsung use their prompt from our button; iPhone shows the Share › Add to Home Screen steps; installed, the install buttons hide. The first time someone takes a document away, the install sheet offers itself once.

## Site assets
- `og.png` (1200×630) Open Graph / Twitter card, `icon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192/512.png`, `icon-maskable-512.png`
- `manifest.webmanifest` (installable on phones), `robots.txt`, `sitemap.xml`
- Absolute URLs use https://nekuda-gamma.vercel.app — if the domain changes, update `index.html` (canonical, og:*, twitter:*, JSON-LD), `robots.txt` and `sitemap.xml`.

## Spelling
Default "male" keeps the document's letters: picks a Dicta option with identical letters, otherwise restores the ו/י/א Dicta dropped (לֶאֱסֹף → לֶאֱסוֹף). "haser" uses Dicta's first option as-is. Stored per browser.

## Usage stats

`js/track.js` sends counts to `api/t.js`, which accepts only known events and known values, so nothing from a document can reach the store. Counters are kept per day in Redis (Upstash REST) for 400 days. There are no cookies and no lasting ID: a visitor is a daily hash inside a HyperLogLog, so someone who comes back on another day counts again, and "came back" is measured by a flag that stays in their browser. Nothing is sent from localhost, previews, bots, or browsers with Do Not Track or Global Privacy Control. Opening the dashboard excludes that browser too.

Each visit is also kept as a short story for 30 days: the same checked events in order (screens, button presses by the button's id, documents, downloads, errors), under a random number that lives only in that browser tab (`sessionStorage`) and is gone when it closes, so two visits by the same person are never linked. Presses are named by the element id or data attribute set in the code, never by text on the page. The dashboard opens on these stories (`/api/stats?view=visits`); the daily numbers are in the second tab.

The dashboard is at `/stats` (`stats.html`, `js/stats.js`, `api/stats.js`). Environment variables: `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or the `UPSTASH_REDIS_REST_` names) and `STATS_KEY`, the dashboard password. Without them the site works as usual and counts nothing.

To measure a campaign, add `?utm_source=name` to the link.
