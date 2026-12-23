# Reconcile Desk

Upload Excel or CSV files and get a dashboard, a PDF report and an Excel export. Built with Next.js in plain JavaScript. Runs on your own computer, with no Java and no Python.

## Install these first
- Node.js 20.9 or newer
- Google Chrome or Microsoft Edge (Edge comes with Windows). It is used only to print the PDF.

## Run
```
npm install
npm run dev
```
Open http://localhost:3000. `npm install` is needed only once and uses the internet. On Windows you can double-click `start.bat` instead.

If the PDF says no browser was found, set the `CHROME_PATH` environment variable to the program file of Chrome, Edge or Chromium.

## How it works
Next.js serves the pages, stores uploads and starts `engine/worker.mjs` for each report, in its own Node process. The worker reads the files, reconciles them, then writes the PDF and Excel files.

| Path | What it holds |
|---|---|
| `app/`, `components/` | Pages, API routes and interface |
| `app/globals.css` | Colours, type and layout of the app |
| `lib/store.js` | Saving reports and starting the worker |
| `engine/ingest.mjs` | Reading files, recognising Noon and books formats |
| `engine/reports.mjs` | Totals and reconciliation rules |
| `engine/pdf.mjs` | PDF design (HTML and CSS, printed by Puppeteer) |
| `engine/xlsx.mjs` | Excel export |
| `data/` | Uploaded files and finished reports |

To change how the PDF looks, edit the `CSS` block and the chart and table functions in `engine/pdf.mjs`.

## Limits
- PDFs and screenshots are not read.
- There is no login. The app only accepts connections from the same computer.
- The PDF shows up to 300 rows per table. The Excel export has all rows.

## Licences
All libraries used are open source under permissive licences: Puppeteer (Apache 2.0), ExcelJS (MIT) and SheetJS Community Edition (Apache 2.0). SheetJS is installed from its own site, cdn.sheetjs.com, because the copy on npm is out of date.
