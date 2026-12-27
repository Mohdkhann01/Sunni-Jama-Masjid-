# Sunni Jama Masjid v2

## Existing installation

1. Take a private Atlas snapshot or database backup first. Test with a separate database before rollout. Keep both code versions available. Version 2 adds collections and indexes on startup.
2. Extract the archive alongside your old folder. Keep your existing Git repository and local backend/.env. Copy the two source folders and root project files into your working copy after checking for local changes. This package contains no live credentials or database. Do not repeat administrator setup on a configured database.
3. Use PowerShell from the project root with a supported Node.js version matching package.json.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
npm.cmd --prefix backend start
```

For local use set APP_URL=http://localhost:5000 and NODE_ENV=development in backend/.env with your test database. Open http://localhost:5000. Use the root README for first-time setup. For integration tests use TEST_MONGODB_URI pointing to a separate disposable MongoDB server.

## Production setup

- Render web service root is backend. Build with npm ci and start with npm start. Preserve your MongoDB and payment variables. Set FRONTEND_URL and APP_URL to https://sunni-jama-masjid-navy.vercel.app in Render Environment. FRONTEND_URL takes precedence on Render. Set NODE_ENV=production. Check https://sunni-jama-masjid-1.onrender.com/api/health after deploying.
- Vercel project root is frontend. Build with npm run build and publish dist. frontend/vercel.json proxies /api to https://sunni-jama-masjid-1.onrender.com. Keep browser API requests relative. Open the production alias, since preview URLs have different origins. Check https://sunni-jama-masjid-navy.vercel.app/api/health and log in using the production alias. Never put keys in Vite variables.
- Deploy the matching frontend and backend together. Verify a new login, refresh, logout, role restrictions, and masked receipt lookup. Use Razorpay test mode on staging for capture, webhook and refund verification before accepting money. Manual UPI, bank and cash claims need committee verification against actual funds. A screenshot alone does not confirm payment.

## Daily use

- Workspace → Login & security lets an administrator assign individual staff permissions. Leave accounts as Member unless explicitly delegated. A changed role signs the member out. Two-factor authentication is optional. Keep an authenticator backup before enabling it. A password reset alone does not remove it.
- Link the correct user to the house before filling Family profiles. Automatic billing is opt-in. Review amounts and start month. Exempt skips new automatic charges. Review existing dues separately. Monthly jobs run at startup and hourly while the backend runs.
- Add admissions against a verified parent. Record attendance, exams and fees. To post a payment from a school register the operator needs school and ledger access. Check posted records before retrying an interrupted submission.
- Enter actual receipt artwork, campaign targets, gallery images, contact info, prayer and Ramadan times and reviewed learning references. Public entries are visible to visitors. Use a digital stamp intended for publication. A valid receipt ID allows a masked copy. Print a test PDF before using physical 80 mm paper.
- Books includes cash/bank movements and Excel export. Reconcile these with actual bank records. Refund register records a manual refund after it has been paid externally. Only one manual refund record is supported per eligible receipt.
- Reminders are in the portal. WhatsApp sharing is manual. Urdu coverage is partial. Hijri dates are estimates and local dates may differ. The installable web app has an offline notice. Financial actions require a connection.

## Backups

BACKUP_DIR is optional and must be an absolute path on private persistent storage outside the web root. The running backend writes daily gzip EJSON files with rolling retention of 14 files. They contain sensitive information. Restrict access, use encrypted storage, and maintain separate managed backups. These exports are sequential reads and can span concurrent updates. They do not provide point-in-time recovery. To rehearse a restore, run the following from backend against a separate MongoDB server with a new empty database.

```powershell
node scripts/restore.js restore_check "D:\private\sjm-YYYY-MM-DD.ndjson.gz"
```

Verify ledger totals, receipts and membership before deciding to switch databases. The script does not switch the live application.
