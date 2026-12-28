# Authentication update
Existing username/mobile accounts remain valid. Verified email is an additional login identifier. The authenticator field appears only after a correct password when the account already has TOTP enabled; TOTP is not removed from existing accounts. Existing committee reset workflow remains available.

## Email setup
Set RESEND_API_KEY and EMAIL_FROM (a verified sender, e.g. Masjid <accounts@your-domain>) in backend/.env or Render environment. Never commit the API key. Restart backend. Sign in with existing credentials, open Workspace > Login & security > Recovery email, enter email and current password, and verify the emailed code. Each verified email can belong to only one account. Then use Forgot password on the login page. Email codes expire after 15 minutes and password reset invalidates sessions. Email reset does not disable TOTP.

If locked out before enrolling an email, use the existing trusted server command `npm run reset-password` in backend with the same database configuration. This does not disable TOTP. If the login response says origin not accepted, verify APP_URL/FRONTEND_URL matches the exact public frontend origin; if it says incorrect username/password, verify the database and account. No production login or email delivery was tested here.

Deploy backend and frontend together. No new npm dependencies. Backend syntax checked; full runtime and frontend build not verified. This is an authentication-focused update, not the full previously proposed security-hardening release.
