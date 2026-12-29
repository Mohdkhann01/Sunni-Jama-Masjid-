# Sunni Jama Masjid · V7 setup

## Deployment
Existing code aur database ka backup lo. ZIP ko alag folder mein extract karo. Apne repo mein frontend aur backend ki updated files aur lockfiles merge karo. Existing secrets, MongoDB settings aur .git sambhal kar rakho. .env Git mein commit mat karo. Existing admin ke liye setup dobara chalane ki zarurat nahi hai.

- Render root backend, build npm ci, start npm start. FRONTEND_URL aur APP_URL dono mein https://sunni-jama-masjid-navy.vercel.app rakho.
- Vercel root frontend, install npm ci, build npm run build, output dist. Poora frontend deploy karo taaki api/sjm-mail.js bhi deploy ho. vercel.json mein API proxy https://sunni-jama-masjid-1.onrender.com par set hai.
- Dono production services redeploy karo. Login ke liye upar wala stable Vercel domain kholo. Screenshot mein dikh chuka password turant badlo.

## Gmail
1. Sender Google account mein 2-Step Verification on karo. https://myaccount.google.com/apppasswords par masjid ke liye alag App Password banao. Agar option available nahi hai to eligible account chahiye. Gmail ka normal password mat dalo.
2. PowerShell mein ek baar ye command chalao. Output private rakho.

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

3. Vercel Production environment mein GMAIL_USER (sender email), GMAIL_APP_PASSWORD (16 characters), MAIL_RELAY_SECRET (command ka output) set karo. Render mein sirf wahi MAIL_RELAY_SECRET mail ke liye add karo. Kisi secret par VITE_ prefix mat lagao. Dono redeploy karo.
4. Login & security mein current password se apni recovery email add karo aur inbox ka code verify karo. Har user apni email pehle verify kare. Forgot password mein mobile ya username se code mangao, 15 minutes mein use karo. Password badalne ke baad dobara login karo. Email nahi aayi to spam, Vercel Function logs aur shared secret check karo. Committee recovery bhi available hai for eligible members.
5. Render signed HTTPS request Vercel ko bhejta hai. Vercel Gmail SMTP se mail bhejta hai. Gmail aur hosting limits apply hoti hain.

## Direct UPI

1. Dono services redeploy karo. Production server purani Razorpay keys ignore karta hai. Purane transactions, pending settlements aur refunds ko pehle reconcile karo. Purani keys Render se hata do aur purana webhook band karo. Database aur old receipts rakho.
2. Admin login → Settings → Direct UPI accounts. Masjid aur Madrasa ki approved UPI IDs separately dalo. Khaali chhodne par us fund ka direct checkout band hai. Pehle ID save karo. Admin Manual entry mein fund select karke QR code mode se recipient ka naam bank app mein check karo. Entry save karne ki zarurat nahi hai. Dono verify hone ke baad Direct UPI checkbox enable karke password se save karo.
3. Bina login Donate mein naam, number, fund aur amount bharo. Login ke baad Pay mein linked bill ya rent select kar sakte ho. Continue to UPI par QR aur mobile UPI link milega. Transfer ke baad Already paid? Enter UTR dabao. Tracking page khula rahe to har 15 seconds mein status refresh hota hai. App mein naam aur amount check karo. Bank ya app agar payment allow nahi karta hai to committee aur bank se contact karo. Website par kabhi PIN ya OTP mat bharo.
4. Successful transfer ke baad 12-digit UPI reference submit karo. Koi screenshot upload nahi karna hai. Guest apna private tracking URL save kare. Login wale Pay → UPI status & receipts dekh sakte hain. Agar page band ho ya response na mile aur amount debit ho gaya ho, dobara pay mat karo. Committee se UTR verify karao.
5. Dashboard → Confirm payments mein bank statement ke credited amount, UTR, receiving account aur payer details match karo. UTR ko bank credit se match kiye bina approval mat do. Approve karne par ek income entry, linked balance update aur receipt banti hai. Reject karne par reason dikhega. Galat reference correct karke submit kar sakte hain. Ek payment ko manual aur online dono jagah mat darj karo. Refund bank se manually karna hoga.
6. Website bank se payment status automatically fetch nahi karti. UPI ke liye hosting par koi gateway API key nahi chahiye. Committee ke naam par fund collection bank ke terms ke mutabik hi karo.

## Public details aur receipts
Admin settings mein asli phone, WhatsApp, email, address aur committee details save karo. Public policies ko launch se pehle review karo. Consent wale valid number par receipt se WhatsApp draft kholo aur manually Send dabao. Draft mein PDF link hai. Supported device par Share PDF se file bhej sakte ho. Dua rotation browser ke local storage mein hai.
