# Sunni Jama Masjid V7.1 Finance

## Upgrade

1. Existing database aur source ka backup lein. Staging par pehle test karein. Existing secrets aur database name rakhein. Setup dobara chalane ya data reset karne ki zarurat nahi hai. Existing committee aur payroll entries ko manually review karein, automatic copying nahi hoti.
2. DEPLOY-HINGLISH.md follow karein. Same commit se Render backend (npm ci, npm start) aur Vercel frontend (npm ci, npm run build, dist) deploy karein. Database user ko index creation access chahiye.
3. Stable domain par sign in karke /tools.html?tab=village kholein. Masjid aur Madrasa dono select karke check karein. Agar Direct UPI par Razorpay error aaye toh Render ka deployed commit aur Vercel proxy destination check karein. Direct UPI mein admin bank credit check karke confirm karega. Screenshot ya automatic bank verification nahi hai.
4. Pehle share hue password ko change karein. Login & security se authenticator setup karein.

## Roz ka kaam

- Committee mein fund select karein. Member ka designation aur login alag fields hain. Sirf zaruri permissions dein. Public directory mein publish karne se pehle consent lein. Membership card PDF download kar sakte hain.
- House register mein login ke bina bhi ghar banayein. Family verify karke baad mein login link karein. Import ke liye XLSX first sheet ya CSV, maximum 500 rows per batch. Formula ki jagah values rakhein. Headers neeche diye hain.

```
number,head,father,mobile,ward,address,members,masjidRate,madrasaRate
```

- Unique house number rakhein. Rates rupees mein hain. Fund default aur house rate check karke month ke bills issue karein. Advance ke liye future month ka bill pehle issue karein. Partial payment ke baad remaining balance check karein. Monthly report PDF aur reminder options use karein.
- Collector ko Login & security mein permission aur field section mein homes assign karein. Cash access separately enable karein. /tools.html?tab=field par collection aur handover reconcile karein.
- Expense approval limit per fund set karein. Limit par ya usse upar request doosra authorized reviewer approve karega. Final payment admin karega. Staff salary ke liye bhi request flow use karein. Documents aur bills ke liye chhoti scan images rakhein.
- Meeting minutes save karke PDF download karein. Year close karne se pehle pending payments, corrections aur cash handovers reconcile karein. Closed period mein postings aur void block hote hain.
- Automatic backup ke liye BACKUP_DIR mein private persistent volume ka absolute path dein. Server chalna zaruri hai. Temporary Render filesystem ko permanent backup na maanein. Alag copy ka restore test karein.

## Admin transfer

MongoDB Atlas ya replica set zaruri hai. Dono accounts active hon aur dono par authenticator enabled ho. Incoming registered member ki identity verify karein. Current admin apna password aur authenticator code dekar transfer kare. Dono sessions revoke honge. Naya admin dobara login kare. Purane admin ka account viewer banega.

Main navigation mein Hindi, English aur Urdu support hai. Kuch detailed forms English mein hain.

## V7.1 Finance workspace

- Desktop sidebar mein Find a tool se search karein. Mobile par Finance workspace dropdown se section choose karein. Admin dashboard se House register, Expense requests aur Madrasa fees bhi khol sakte hain.
- Village & committee mein fund, month aur section URL mein yaad rahenge. Houses mein ghar ke saamne Collect click karne par usi ghar aur fund ke selected month tak ke bills khulenge. Show all bills se filter hatega. Register mein wapas jaane ke liye Household register use karein.
- Madrasa fees ke liye Fee accounts mein naam, unique fee account ID aur linked member select karein. Madrasa fees mein amount save karna sirf pending record banata hai. Bank ya cash verify karne ke baad admin Post payment se ek baar receipt banaye. Member My fee receipts se PDF le sakta hai.
- Attendance, exams, class management aur teacher academic registers band hain. Purana data MongoDB se delete nahi hua hai. Purane fee account IDs, receipts aur linked members kaam karte rahenge. School permission ka internal ID compatibility ke liye rakha hai. Salary aur advance ke liye Payroll use karein.
- Existing website content aur contact settings Access & website group mein hain. Dono deployments ek hi version par rakhein. Live payments, production backups aur Gmail ko apni deployment par verify karein.
