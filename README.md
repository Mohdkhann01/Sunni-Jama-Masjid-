# Sunni Jama Masjid · Ruaza Saifan Patti
See [V3 setup and permissions](V3.md) for the three new modules.


See [v2 upgrade, deployment and daily use](UPGRADE.md) before updating an existing installation.

Home is public. Publish only public information in the notice, prayer times and home text. Settings control the combined totals. Detailed accounts, payments and reports require sign-in.
Masjid aur Madrasa ka MERN accounting project do folders mein hai. Dono ke liye alag package.json, package-lock.json, tests aur setup guide hain.

| Folder | Ismein kya milega |
| --- | --- |
| [frontend](frontend/README.md) | React, Vite, 19 pages, Hindi aur English UI, forms, admin dashboard, rental screens aur CSS |
| [backend](backend/README.md) | Node.js, Express, MongoDB, login, permissions, ledger, rental calculations, PDF, WhatsApp aur Razorpay |

**Pichhle version se upgrade kar rahe hain?** Pehle purane project ka .env nayi directory mein backend/.env ke naam se rakhein. Purana MONGODB_URI aur DB_NAME use karein. Login, records aur receipt IDs usi database mein rahenge. Purane server ko band karke naya server start karein. Frontend aur backend ka yahi version saath use karein.

## Payment confirmation

- Donate is for voluntary gifts. Pay is for the selected house bill or rental only.
- Razorpay (including UPI inside Razorpay) posts income and creates the receipt automatically after the server verifies capture. No committee approval is needed.
- Only the administrator can enter manual receipts. Use Manual entry for donations, Pay for a household bill or Collect rent for a hire. Choose Cash, QR code, UPI, Bank transfer, Cheque or Other. Confirm receipt of funds before saving. QR and UPI require a transaction reference. Do not duplicate a Razorpay payment manually.
- Configure the administrator's QR under Workspace → Payment settings → UPI ID and Payee. Verify the QR with the committee. The payer enters the amount. A scan does not generate a receipt.
- Members use Razorpay only. If disabled, online checkout is unavailable. Earlier requests remain available for administrator review. Members find automatic receipts under Pay → My receipts.
- On Render set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Set the webhook to https://sunni-jama-masjid-1.onrender.com/api/payments/webhook for payment.captured, order.paid and refund.processed. Enable payment capture and the online payment switch in Settings. Test with a separate database ending in _test.

## Daily work

- Dashboard → Link a member → Issue a bill → Collect dues. Check the selected name, fund and month. All active households is an explicit bulk option. A new bill is an outstanding amount. Only a payment increases income.
- Dashboard → Masjid rentals or Madrasa rentals → Add item → Issue on rent. Select the verified account for online payment. For old rentals, use Link member once after confirming the borrower. A link gives access to previous receipts too. Collect rent and Record return are separate actions.
- Manual entry → Choose a member if a standalone income receipt should appear in their account. An unlinked receipt can still be shared by its ID. Never infer ownership from an unverified phone number.
- Members → Pay dues & rent → House bills, Pay rent or My receipts. Use Donate for a separate donation. Registered viewers can also see published registers according to Settings.
- Settings → Disable blocks login. Pause billing separately if a household should stop receiving new bills.

## Management workflow

1. Login → New user? Create account se naam, 10 digit mobile aur password (12+ characters) dein. OTP nahi hai. Purane username bhi chalte hain. Admin Pay dues & rent → Link a household mein Unlinked se member select karein. Pehchaan khud verify karke house number aur family likhein aur Save household karein. Ghar link hone se pehle bhi registered viewers published reports download kar sakte hain. Member ko sirf apne ghar ke dues dikhte hain.
2. Fund, month aur amount select karke active gharon ka chanda generate karein. Har mahine admin ye action karega. Automatic debit nahi hai. Chanda aur Zakat alag rakhein.
3. Ghar ya rent ka cash/UPI usi due par record karein. Alag se manual income bhi dalne par double counting hogi. Baaki donations ke liye Manual entry mein naam, phone aur amount bharein. Receipt par WhatsApp khol kar khud Send karein.
4. Online payments ke liye backend guide se Razorpay keys, webhook aur payment settings configure karein. Payment pending ho to dobara collect karne se pehle Razorpay status check karein.
5. Guide mein namaz timings aur learning content update karein. Full receipt ID wale log bina login masked PDF le sakte hain. Naam, amount aur date visible hain.
6. MongoDB connection test ke liye dependencies install hone ke baad root folder se `npm.cmd --prefix backend run db:check` chalayein.

## Windows par shuru karein

1. Node.js 24 LTS aur npm install karein. Minimum Node.js 22.14 hai. Local MongoDB service start karein ya apna MongoDB Atlas connection ready rakhein.
2. Puri ZIP extract karke **Start-Windows.cmd** kholen. Pehli baar dependencies install karne ke liye internet chahiye.
3. Agar backend/.env nahi mili, launcher use bana kar rukega. Atlas ke liye backend/.env mein connection URI aur database name set karein. Local MongoDB ke liye default rakh sakte hain. Setup apna admin username aur 12 ya zyada characters ka password banane ko kahega. Existing admin dobara create nahi hota.
4. Server ka address kholen. Default [http://localhost:5000](http://localhost:5000) hai. Server ki window khuli rakhein.

## Development ke liye do PowerShell terminals

Dono terminals main project folder se kholen. Agar frontend aur backend ki alag ZIP li hain to dono ko ek hi folder mein extract karein. Folder ke andar frontend aur backend side by side hone chahiye.

### Terminal 1 · Backend

```powershell
Set-Location backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad.exe .env
npm.cmd ci
npm.cmd run setup
npm.cmd run dev
```

### Terminal 2 · Frontend

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Ab [http://127.0.0.1:5173](http://127.0.0.1:5173) kholen. Vite /api requests ko Express par bhejta hai. Agar backend ka port badlein to backend/.env mein APP_URL aur PORT ke saath frontend/.env mein API_PROXY_TARGET bhi badlein. Credentials sirf backend/.env mein rakhein.

Agli baar development ke liye har terminal mein sirf `npm.cmd run dev` chalana hai. Dependencies change hone par us folder mein `npm.cmd ci` dobara chalayein.

## Combined build

Project root mein ye PowerShell commands chalayein. Inke pehle backend setup complete hona chahiye.

```powershell
npm.cmd --prefix frontend ci --include=dev
npm.cmd --prefix frontend run build
npm.cmd --prefix backend ci
npm.cmd --prefix backend start
```

Express automatically serves frontend/dist and /api on one address. If you use Docker, build with the project root as the context. Configure production secrets at runtime and run the backend setup once against your own database. Use an HTTPS origin for production.

## Tests

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017"
npm.cmd --prefix backend test
Remove-Item Env:TEST_MONGODB_URI
```

Use a separate local MongoDB for integration tests. No user entries are seeded. The source ZIP excludes node_modules, generated builds, passwords and .env. Each build generates the frontend output locally. Online checkout requires credentials; WhatsApp sharing is manual and needs no API. See the [backend guide](backend/README.md) for details.

## Atlas DNS error (querySrv ECONNREFUSED)
Keep your existing backend/.env and database name to preserve records. From backend run `npm run db:check`. If SRV fails, verify your Atlas cluster hostname and try adding `MONGODB_DNS_SERVERS=1.1.1.1,8.8.8.8` to .env if permitted by your network. If still blocked, use the standard mongodb:// connection string supplied by Atlas, with TLS and all original options. Check Atlas Network Access and database user permissions. Do not disable TLS or expose credentials. Run `npm run setup` then `npm start` after the check succeeds.

## Manual receipt workflow
Admin → Receipts & vouchers → New entry → enter name, mobile, amount, purpose, payment mode and consent → Save & create receipt → PDF → Open WhatsApp → attach PDF and send. Existing MongoDB records remain unchanged.

## Reliability release — deployment and checks

Deploy backend and frontend together. Keep private environment variables on Render. Keep the existing MongoDB database and back it up before deployment. Start with npm ci in each directory, npm start in backend and npm run build in frontend. Preserve the Vercel /api rewrite. Re-enter your own password when changing settings, accounts, archiving records or cancelling receipts.

Pay → My receipts shows your 30 most recent online orders. Recheck contacts Razorpay for up to three recent unsettled orders from the last 24 hours. If charged, do not submit another payment. Check the order ID in Razorpay. On running servers the background worker processes up to 100 eligible orders per run from the last 30 days, targeting daily checks. Sleeping instances can delay processing. Configure Razorpay webhooks as described above. A manual QR or UPI collection needs a unique bank reference. Never also enter a Razorpay collection manually.

Dashboard totals use IST, posted entries and opening balances. A failed-login count is an in-app alert. Check indicated order IDs against the merchant dashboard. Give each active household a distinct label including the house number. Existing records are not bulk rewritten.

Set BACKUP_DIR to an absolute private directory on persistent storage. Compressed backups are read back and checked for valid records, count and SHA-256 before promotion. Keep independent off-site copies and periodically test recovery into an isolated database. The displayed verification date is the last successful check. An empty date means no check has been recorded.

Use a test database ending in _test with test keys for the first checkout. Test donations, dues and rent separately including closing the checkout page, then verify that a captured order produces one receipt and one income entry. Check the admin preview, PDF and manual WhatsApp flow. Never send passwords or environment files in screenshots.

## UI and security update

Deploy the backend and frontend together. Keep frontend/vercel.json in the Vercel project root to apply the API rewrite and response headers. Ensure APP_URL matches the production HTTPS frontend origin exactly. Use your existing private Render environment variables. Keep secrets out of the repository.

Admin and permission-bearing accounts expire after 30 minutes of inactivity, subject to the existing eight-hour maximum. The open app sends an activity signal after interaction while visible. Background reads alone do not extend privileged access. Save drafts before leaving the browser. Sign-out is shared across open tabs on the same origin. Authenticator setup QR codes expire after ten minutes. Existing enabled authenticators continue to work.

After deployment check login, logout, camera-based receipt verification and Razorpay checkout with test keys on a separate test deployment. Local browser checks cannot validate the production Vercel proxy or a real payment. Rotate any password previously visible in a screenshot.

## V3 homepage

The V3 start page uses the local Ruaza photo and existing public totals. Select a fund and amount, then continue to the existing authenticated Razorpay checkout. The amount stays editable. The household and rental shortcuts open the linked user's records. Receipt lookups go to the public verification page. No homepage button posts a financial entry.

For this update only frontend files changed in the app. Keep the existing production environment settings, verify the API rewrite in frontend/vercel.json, and build with npm ci and npm run build from frontend. Use the existing backend. No database migration is needed.
