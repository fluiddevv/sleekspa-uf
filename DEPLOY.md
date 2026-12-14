# Deploying to Vercel

1. Push this repo to GitHub (done) and import it at vercel.com -> Add New -> Project. No build settings needed (`vercel.json` covers it).
2. In the project: Storage -> Create/Connect **Upstash Redis** (Marketplace). This adds the database variables automatically.
3. Settings -> Environment Variables, add (same values as your local `.env`):
   `SWISH_NUMBER`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `ADMIN_EMAIL`, `RECEIPT_BCC_ADMIN`, `EMAIL_FROM_NAME`
   `ADMIN_PASSWORD` (a long password for the order overview at `/admin`)
   Optional: `PUBLIC_BASE_URL` (your own domain; otherwise the Vercel production URL is used), `CONFIRM_STEP`.
4. Deploy (Deployments -> Redeploy after changing variables).
5. Place a test order from your phone and click the confirm button in the admin email.

Where things live: `public/` = the website, `api/` = serverless routes, `lib/` = shared logic, `products.json` = prices,
`public/shipping-config.js` = shipping rates. Local development: `npm install && node server.js`.

Order overview: open `https://YOUR-SITE/admin`, sign in with `ADMIN_PASSWORD`. Shows orders awaiting payment check, paid orders to hand over, and handed-over orders (what was ordered, customer, delivery, coupon). Orders become *Paid* when you click the confirm button in the admin email.
