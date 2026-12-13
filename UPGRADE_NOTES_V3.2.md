# PrivatePDF 3.2 — Executive & Business Workflow Upgrade

## Summary of Changes
1. **Performance & Worker Pool (`lib/platform/jobs.ts`, `Session.tsx`, `ToolPanel.tsx`, `Results.tsx`)**
   - Replaced spawn-per-job workers with a bounded reusable Worker Pool (up to 4 workers).
   - Added concurrent batch execution (`runConcurrentQueue`) for independent per-file jobs.
   - Removed redundant `Uint8Array` copies during worker handoff, output wrapping, and Blob creation.
   - Chunked parallel file-header MIME inspection (16 files at a time) with optimistic importing status.
2. **6 New Business Daily Tools (100 Total Production Tools)**
   - **Export PDF form data** (`pdf-form-export`) — aggregate filled AcroForms into CSV or JSON.
   - **Add business cover sheet** (`pdf-cover-sheet`) — classical paper-and-ink cover page / exhibit divider.
   - **Quote & PO builder** (`pdf-quote-po`) — paginated Quotes, Estimates, Purchase Orders, and Receipts.
   - **Filter CSV rows** (`csv-filter`) — filter spreadsheets by column condition.
   - **Select CSV columns** (`csv-columns`) — keep/reorder only needed columns before sharing.
   - **Summarize CSV by group** (`csv-summary`) — group counts, sums, averages, min, and max.
3. **Business Workflow Presets, Local Business Profile & Team JSON Recipes**
   - Added 4 daily business workflow presets (*Client delivery packet*, *Audit & discovery bundle*, *Signed form archival*, *Clean & publish CSV report*).
   - Added opt-in local **Business Profile** (`lib/platform/business-profile.ts`) auto-filling company details, currency, tax rate, footer, and Bates prefix.
   - Added **Export / Import Workflow JSON** in `WorkflowPanel.tsx`.
4. **Classical Business UI & Executive Desk (`Workspace.tsx`, `FileTray.tsx`, `CommandPalette.tsx`, `app/globals.css`)**
   - Executive Daily Desk header with session metrics, profile status, and 1-click daily workflows.
   - Cards / Dense Ledger view toggle, ledger-style File Tray with live 100 MB PDF memory budget meter, smart next-action chips, sticky action bar, and `Ctrl+K` Command Palette modal.

## Push to GitHub (`xjet008/privatepdf-application`)
```bash
# 1. Unzip into your local clone of xjet008/privatepdf-application
# 2. Validate locally (Node 24+)
npm ci
npm run typecheck
npm test
npm run docs:tools
npm run build

# 3. Commit and push
git checkout -b feat/v3.2-executive-business-upgrade
git add .
git commit -m "feat: v3.2 worker pool, 6 business tools, and classical executive UI"
git push -u origin feat/v3.2-executive-business-upgrade
```
