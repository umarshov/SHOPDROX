# ShopDrox Firebase setup

## Files added or changed

- `index.html` — loads Firebase Realtime Database and Storage SDKs and the ShopDrox feature module.
- `shopdrox.js` — catalogue administration, promotions, account listings, user cabinet, orders, wallet requests, reviews, community chat, notifications and tournament registration.
- `database.rules.json` — access rules for the new `shopdroxCore` data tree.
- `storage.rules` — admin-only product covers and owner-only marketplace listing photos.
- `firebase.json` — already points to the database and storage rules files.

## Deploy Firebase rules

From the repository folder, run:

```bash
firebase login
firebase deploy --only database,storage --project donat-shop-tj
```

Do not deploy Functions for this step. The existing Donatix Functions require a separately configured API secret and billing-enabled Cloud Functions environment.

## Firebase Console checks

1. Authentication → Sign-in method: enable Google (and Facebook if you use it).
2. Authentication → Settings → Authorized domains: keep `umarshov.github.io` listed.
3. Realtime Database: confirm the project is `donat-shop-tj`.
4. Storage: make sure Firebase Storage is initialized for the configured bucket.
5. Sign in with the verified Google admin account to reveal the admin panel.

## Payment and supplier limitation

Orders and wallet top-up requests are saved with a pending status. The administrator can manually confirm payment and update order status. This is not an automatic bank payment integration. Automatic payment verification and automatic game delivery require merchant credentials, a verified payment callback/webhook, and supplier API credentials. Never put private payment or supplier keys in `index.html` or `shopdrox.js`.

## Image uploads

Product cover uploads are restricted to the verified Google administrator. Marketplace listing photos can be uploaded by the signed-in listing owner. If Firebase Storage rejects uploads because the project requires a billing upgrade, enable the required Firebase plan in the project console before using uploads; do not weaken the Storage rules.
