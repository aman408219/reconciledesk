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

## AI review (optional)
The app works without AI. To turn it on, add a Claude API key from https://platform.claude.com to `.env.local` and to the Vercel project settings:
```
ANTHROPIC_API_KEY=<key>
```
Claude then does two things in a Noon or comparison report:
- It finds out which column is which in Noon and books files the app does not recognise, and what unknown stock movement codes mean. Every match is tested against the file before it is used, and it is shown on the report for you to confirm.
- It reviews the finished report: the main problems, the likely causes, the next step, and what a person has to confirm.

The app calculates every figure; Claude never does. A remark with a number that is not in the report is left out. Without an answer from Claude, the report is made without the review.

What is sent to Anthropic: the file names, PDF reference files, the first 12 rows of sheets the app does not recognise, unknown movement codes, and the figures, notes and up to 25 rows of each table in the report. PDF references help Claude understand visible SOA balances, fees, VAT entries and payout timing; the app still calculates every reported figure. The model, Claude Opus 5.6, needs 30-day data retention. When a safety filter stops a request by mistake, another Claude model answers it.

The switch on the second step of a new report leaves the AI out of one report. Each review is billed to the API account.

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
| `components/NoonOverview.js` | The first page of a Noon report |
| `components/steps.js`, `components/issues.js` | The five steps to check in a Noon report, what is wrong in each, and what to do about it |
| `components/Skeleton.js` | The grey shapes shown while a page loads |
| `lib/store.js` | Saving reports in Cloudinary and running the worker |
| `engine/ingest.mjs` | Reading files |
| `engine/fields.mjs` | The Noon and books files the app knows, and the names their columns go by |
| `engine/make.mjs` | From the files of one report to its content |
| `engine/reports.mjs` | Summaries and comparing two files |
| `engine/noon.mjs`, `engine/profit.mjs`, `engine/receivables.mjs`, `engine/soa.mjs` | The Noon report |
| `engine/ai.mjs` | The two questions to Claude, and the tests on the answers |
| `engine/pdf.mjs` | PDF design (HTML and CSS, printed by Puppeteer) |
| `engine/xlsx.mjs` | Excel export |

To change how the PDF looks, edit the `CSS` block and the chart and table functions in `engine/pdf.mjs`.

## Noon reports
Add any of these files; each one adds its own tables. The files in `public/samples/noon/` are a made-up month that shows the layouts.

| File | What it adds |
|---|---|
| Noon transactions | Sales, charges and payouts. Use one currency in a report |
| Noon weekly statement | Every price and charge compared with the transactions, item by item |
| Purchase report, or stock value from the books | Product cost and gross profit by item and by date |
| Noon account in the books | Closing receivable compared with Noon, with the reasons for the difference |
| Noon inventory | Stock by date and item |
| Noon stock movements | Movements by reason code, lost and found, returns compared with refunds |
| Noon received stock, books stock, books deliveries | Differences in deliveries and stock |

An item has two codes: the seller's own (partner SKU) and Noon's (such as `N70350004V-1`). The app joins all files on the Noon SKU, using the rows that hold both codes.

How profit is worked out: net amount from Noon less the product cost. Refunded units go back into stock at cost. The report always says which share of the sales has a cost, and shows "Not available" when no sale has one. A cost is used only when it is sure. These items are listed under "Sales without a product cost" instead:
- The books have the code only with another ending, such as `N70350024V` for `N70350024V-1`.
- The storage size in the books is not the one at Noon.
- The books stock holds the SKU at two costs that are more than 10% apart.

There are three cost methods: the average purchase price, the latest purchase price, and the average with opening stock. When the choice changes the result, the first page says what the other method gives.

Balances from Noon's Statement of Account (SOA) can be typed in under "Change". Each payout is then used on the oldest open amount first, starting with the opening balance, and the closing balance is compared with the SOA. The balances must be for the same period as the report.

Stock can only be compared between days that have a stock count. When those days are not the chosen period, the report says which days it used.

When a file is uploaded twice, it is counted once. A cell that should be a number but holds text is reported on the first page.

Noon reports show tables only, because the client wants no charts until the figures are validated. To bring the charts back, set `GRAPHICS` to `true` in `engine/noon.mjs`. The period, the cost method and VAT can be changed with "Change" at the top of the report.

## Limits
- PDFs can be added as AI-only reference evidence when AI review is on. They help Claude explain and map the calculated report, but they do not replace the Excel/CSV inputs or the app's calculations.
- There is no login. Run locally, the app only accepts connections from the same computer; on Vercel, anyone with the address can see, change and delete reports.
- A report must finish within 5 minutes (the Vercel function limit set in the report routes). Cloudinary's free plan takes files up to 10 MB each.
- The PDF shows up to 300 rows per table. The Excel export has all rows.

## Licences
All libraries used are open source under permissive licences: Puppeteer (Apache 2.0), ExcelJS (MIT) and SheetJS Community Edition (Apache 2.0). SheetJS is installed from its own site, cdn.sheetjs.com, because the copy on npm is out of date.
