# Cake House — mobile app

Expo (React Native) app for Cake House. It uses the **same Supabase database**
as the website, so menu, prices, orders and staff accounts are shared.

- **Home** — the bakery's hero video with "Hi, [name]", Order Now, "Track your
  order" for the latest order in progress, the shop's current coupon, category
  bubbles, bestsellers and pizza. Tabs: Home · Menu · Custom Cake · Account.
- **Menu** — browse cakes, customized cakes, pizza and snacks with photos.
- **Custom Cake** — shape, size, flavour, cream, theme, date/time and up to 6
  reference photos (gallery or camera; stored privately, only staff can see
  them). Requests appear in the website's Custom Cakes dashboard.
- **Order** — four simple steps (cake → your details → date/time → payment)
  with the total always visible at the bottom. Prices and delivery charges are
  calculated by the database (the owner edits delivery charges on the website:
  Dashboard → Delivery Charges). Customers choose **Pay ₹100 advance now** (UPI
  QR / "Open UPI app" button) or **Pay Later** (full amount on delivery).
  Payments are confirmed by staff, never automatically.
- **Account** — first open: Welcome → mobile number → name → date of birth →
  password → Thank you → menu. The app then remembers the login, so the next
  open goes straight to the menu. Log out returns to the Login screen (mobile
  number + password; staff and website customers can switch to email).
- **Payment** — with the ₹100 advance, the order shows "Pay ₹100 to confirm"
  and then "Waiting for payment verification"; the success screen appears only
  after staff confirm the payment (the screen checks every 8 seconds). Pay
  Later orders are confirmed straight away with the full total due on delivery.
- **Orders** — customers see their orders and can reopen one to pay or check
  its status.
- **Dashboard** — owner / employee / delivery staff log in with their website
  accounts to see orders, confirm advance payments and update order status.

## Run it on your phone

1. Install **Expo Go** from the Play Store / App Store.
2. On your computer, in this `mobile` folder:

   ```bash
   npm install
   npx expo start
   ```

3. Scan the QR code shown in the terminal with Expo Go (Android) or the
   Camera app (iPhone). Your phone and computer must be on the same Wi-Fi.

The app connects to the live Supabase project by default — no `.env` file is
needed. To use a local database instead, create `.env.local` with
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

Preview in a browser: `npx expo start --web`.

## Product photos

Photos are bundled from the website's `public/images` folder. After adding
new photos to the website, run:

```bash
node scripts/sync-images.mjs
```

## Publish to the Play Store

Use EAS Build: `npx eas-cli@latest build --platform android` (needs a free
Expo account). The app id is `in.cakehousekmp.app`.
