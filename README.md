# Reconcile Desk

Upload Excel or CSV files and get a dashboard, a PDF report and an Excel export. Built with Next.js in plain JavaScript. Runs on your own computer or on Vercel, with no Java and no Python. Files and reports are kept in Cloudinary.

## Install these first
- Node.js 20.9 or newer
- Google Chrome or Microsoft Edge (Edge comes with Windows). It is used only to print the PDF.

## Cloudinary
Create `.env.local` with your Cloudinary key (Cloudinary console, API Keys, "API environment variable"):
```
CLOUDINARY_URL=cloudinary://<api key>:<api secret>@<cloud name>
```
On Vercel, add the same `CLOUDINARY_URL` under Project Settings, Environment Variables. Never commit it.

## Run
```
npm install
npm run dev
```
Open http://localhost:3000. `npm install` is needed only once and uses the internet. On Windows you can double-click `start.bat` instead.

If the PDF says no browser was found, set the `CHROME_PATH` environment variable to the program file of Chrome, Edge or Chromium.

## How it works
The browser sends the files straight to Cloudinary, using upload signatures from `/api/uploads`, so Vercel's 4.5 MB request limit does not apply. `/api/reports` then copies them into the temporary folder, runs `engine/worker.mjs`, which reads the files, reconciles them and writes the PDF and Excel files, and saves the results back to Cloudinary under `reconcile-desk/<id>/` as private files. On Vercel the PDF is printed with `@sparticuz/chromium`; elsewhere with the local Chrome or Edge.

| Path | What it holds |
|---|---|
| `app/`, `components/` | Pages, API routes and interface |
| `app/globals.css` | Colours, type and shared layout. The colours are the variables at the top |
| `app/report.css`, `app/details.css` | The report page and its tables |
| `components/findings.js` | Works out the result shown on the report page |
| `lib/store.js` | Saving reports in Cloudinary and running the worker |
| `engine/ingest.mjs` | Reading files, recognising Noon and books formats |
| `engine/reports.mjs` | Totals and reconciliation rules |
| `engine/pdf.mjs` | PDF design (HTML and CSS, printed by Puppeteer) |
| `engine/xlsx.mjs` | Excel export |

To change how the PDF looks, edit the `CSS` block and the chart and table functions in `engine/pdf.mjs`.

## Limits
- PDFs and screenshots are not read.
- There is no login. Run locally, the app only accepts connections from the same computer; on Vercel, anyone with the address can see, change and delete reports.
- A report must finish within 5 minutes (the Vercel function limit set in the report routes). Cloudinary's free plan takes files up to 10 MB each.
- The PDF shows up to 300 rows per table. The Excel export has all rows.

## Licences
All libraries used are open source under permissive licences: Puppeteer (Apache 2.0), ExcelJS (MIT) and SheetJS Community Edition (Apache 2.0). SheetJS is installed from its own site, cdn.sheetjs.com, because the copy on npm is out of date.
