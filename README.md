# Print Smart

Split multi-page PDFs, Office documents, and images into separate colour and black-and-white PDFs entirely on your device.

## What it does

Printing shops typically charge higher rates for colour pages and lower rates for black-and-white pages. Print Smart lets you:

1. Upload one or more PDFs, DOCX, PPTX, XLSX, or images (JPG, PNG, WebP) via drag-and-drop, file picker, or paste.
2. Pages are automatically scanned on-device and tagged Colour or B&W (and you can override any page or batch manually).
3. Download or print two separate PDFs (`print-colour.pdf` and `print-bw.pdf`), with optional original-order page numbers and blank placeholders for hand reassembly.
4. Optionally reveal how much money the split saves.

All file conversion, rendering (`pdfjs-dist` with its Web Worker), and PDF assembly (`pdf-lib`) run client-side in the browser. No files or user data leave the device. DOCX, PPTX, and XLSX pages are rasterized during conversion, so fonts, layout, spreadsheet print settings, and unsupported Office features may differ from the originals; check the converted pages before printing. These Office pages are image-based in the resulting PDFs, so their text is not selectable. XLSX imports preserve cell values and basic row/column structure, not full workbook styling or formulas beyond cached values.

## Local development

Requirements: Node.js 22+ and npm.

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

The static output is written to `dist/` (`index.html` + `assets/` + `manifest.webmanifest` + `sw.js`).

## Free static deployment

### GitHub Pages

This repository already includes `.github/workflows/deploy.yml`. It builds the Vite app and deploys `dist/` whenever you push to `main`.

1. Create an empty GitHub repository. For the simplest setup, make it public and do not initialize it with a README, license, or `.gitignore`.
2. In Terminal, run these commands, replacing the placeholders with your account and repository names:

   ```bash
   cd /path/to/print-smart
   git init -b main
   git add .
   git commit -m "Initial Print Smart commit"
   git remote add origin https://github.com/<username>/<repository>.git
   git push -u origin main
   ```

3. In GitHub, open **Settings > Pages** and set **Build and deployment > Source** to **GitHub Actions**.
4. Open the repository's **Actions** tab. Wait for **Deploy to GitHub Pages** to finish successfully. GitHub will show the published URL in the workflow's `github-pages` environment.

For a normal project repository, the URL is `https://<username>.github.io/<repository>/`. If you name the repository `<username>.github.io`, GitHub serves it at `https://<username>.github.io/`.

Vite uses a relative asset base (`./`), so the built app and PDF worker work from either URL shape. GitHub Free supports Pages from public repositories; Pages sites are public on the internet, including sites backed by private repositories when the account plan allows private Pages.
### Cloudflare Pages

Cloudflare Pages is free for both public and private repositories.

1. Push the repository to GitHub or GitLab.
2. In the Cloudflare Dashboard, go to **Workers & Pages > Create > Pages > Connect to Git**.
3. Select your repository and configure the build:
   - **Framework preset:** Vite (or None)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variables (optional):** `NODE_VERSION = 22`
4. Click **Save and Deploy**. Your site will deploy to `https://<project>.pages.dev` with automatic HTTPS and global CDN caching.

## Manual test checklist

- [ ] **Multi-file merge:** Drop or select two PDFs, an Office document, and an image together; confirm all pages appear in one continuous list in the order added and file chips match.
- [ ] **300-page PDF:** Load a 300+ page PDF; verify progress bar updates, tab remains responsive, thumbnails render lazily as you scroll, and memory stays bounded.
- [ ] **Image input:** Add JPG, PNG, and WebP images (including via Ctrl/Cmd+V paste); verify each becomes one portrait A4 page with 24pt margins, centred.
- [ ] **Office imports:** Try DOCX, PPTX, and XLSX documents; verify local conversion, page previews, colour detection, and PDF export. Compare converted pages with the originals.
- [ ] **Unsupported & protected files:** Try dropping a TXT/XLS file and a password-protected PDF; verify a friendly inline message and no crash.
- [ ] **Selection methods:** Test single click toggle, Shift+click range, Ctrl/Cmd+click toggle, desktop marquee drag with edge auto-scroll, touch long-press selection mode, and keyboard navigation (Arrows, Space, Shift+Arrows, Ctrl/Cmd+A, Esc, C, B, Delete/Backspace, Enter).
- [ ] **Undo/redo stack:** Toggle Colour/B&W, remove individual pages, remove a file chip, then undo repeatedly with Ctrl/Cmd+Z and the toast Undo button; verify Removed tray restores individual pages or all pages.
- [ ] **Page numbering order:** Enable Page numbers in Options; test Left/Centre/Right, `"3"` vs `"3 of 30"`, custom start number, and "Skip first page"; verify numbers reflect original order among non-removed pages.
- [ ] **Both exports:** Download and Print `print-colour.pdf` and `print-bw.pdf`; verify exact pages, correct order, progress ring, 1.5s check state, and disabled state when 0 pages.
- [ ] **Blank placeholders:** Toggle Blank placeholders ON; verify B&W PDF has one sheet per non-removed page with blanks at colour page positions matching source page sizes, no page numbers stamped on blanks, optional `"Colour page N goes here"` label, and correct warning when all pages are colour.
- [ ] **Savings panel:** Verify zero prices/costs/savings appear anywhere before clicking "Show my savings"; verify panel is hidden on reload; verify figures count up, comparison bar grows, breakdown matches, blank placeholders count at blank page price, zero-saving case shows neutral message, and live updates tween when changing pages or prices while open.
- [ ] **Theme persistence:** Verify dark theme on first visit; toggle to light theme, reload, and verify light theme persists without flash.
- [ ] **Reduced motion:** Enable `prefers-reduced-motion: reduce`; verify movement/scale animations are disabled and only brief opacity fades remain.
- [ ] **Mobile (< 640px):** Verify 2-column grid, compact summary counters, sticky bottom Export button when nothing selected, full-width bottom sheet action bar on selection, full-bleed lightbox with swipe & pinch-zoom, stacked savings metrics, and 44px+ tap targets.
