<div align="center">

<img src="icon.svg" width="84" alt="Nekuda logo">

# Nekuda

**Upload a page. Get it back with nikud, in exactly the same design.**

[Website](https://nekuda-gamma.vercel.app) · [עברית](README.md) · [How it works](docs/ARCHITECTURE.md) · [Report a problem](https://github.com/yonidev0101/nekuda/issues)

</div>

<img src="docs/images/before-after.png" alt="A Hebrew worksheet before and after nikud, with the same colors and layout">

Nekuda is a free tool that adds nikud (Hebrew vowel marks) to documents, made mainly for teachers preparing worksheets. No sign-up. The interface is in Hebrew.

## What it does

- **Adds nikud** to PDF and Word files, images, scans and pasted text
- **Removes nikud** from the same kinds of files
- **Flags words worth checking,** with alternatives one click away
- **Remembers corrections** in a personal dictionary
- **Works on the phone:** take a picture, crop, add nikud and share

The nikud is automatic and can be wrong, also in words that are not flagged. Read the page before handing it out.

## Privacy

Files are processed in the browser. The text goes to Dicta for its nikud, and pictures of scanned pages go to Google Cloud Vision to be read. Nekuda's server does not keep the content. See the [privacy page](https://nekuda-gamma.vercel.app/privacy) (Hebrew).

## Run it yourself

You need [Node.js](https://nodejs.org) and a Vercel account.

```bash
git clone https://github.com/yonidev0101/nekuda.git
cd nekuda
npx vercel dev
```

Then open http://localhost:3000.

### Optional settings

The site works without these.

| Variable | What it turns on |
|---|---|
| `GOOGLE_VISION_KEY` | Reading scans with Google Cloud Vision. Without it, Tesseract reads them in the browser |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Usage limits and counts, in an Upstash Redis store |
| `STATS_KEY` | The password of the `/stats` dashboard |

Your own copy calls Dicta and Google under their terms. Please replace the name, logos, contact links and site address with your own.

## License and credit

The code is under the [GNU AGPL v3](LICENSE), version 3 only. If you run a changed version for other people, you must offer them its source code. The names Nekuda, YoniDev and STARTOP and the logos (`brand/`, the icons and `og.png`) are not covered by the license.

Built with [Dicta](https://nakdan.dicta.org.il), [PyMuPDF](https://github.com/pymupdf/PyMuPDF), [Pyodide](https://pyodide.org) and [Tesseract.js](https://github.com/naptha/tesseract.js). Nekuda is an independent project and is not run by any of them.

Made by [YoniDev](https://yonidev.dev), by STARTOP.
