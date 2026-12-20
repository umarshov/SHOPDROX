# PersShop Worker for SHOPDROX

This Worker keeps the PersShop Bearer token on Cloudflare and exposes only the public catalog to ShopDrox.

## Deploy

1. Open Cloudflare Dashboard → Workers & Pages → Create → Worker.
2. Name it `shopdrox-persshop`.
3. Open the Worker editor and paste the contents of `cloudflare/persshop-worker.js`.
4. Deploy.
5. Open Worker → Settings → Variables and Secrets → Add secret.
   - Name: `PERSSHOP_API_KEY`
   - Value: your PersShop reseller API token (paste it only into Cloudflare, never into GitHub or ChatGPT).
6. Save and redeploy if Cloudflare asks.
7. Copy the Worker URL, usually `https://shopdrox-persshop.<your-subdomain>.workers.dev`.

## Test

Open these URLs in a browser:

- `https://YOUR-WORKER-URL/health` should return `{"ok":true,"provider":"PersShop","keyConfigured":true}`.
- `https://YOUR-WORKER-URL/catalog` should return the catalog JSON.

Then paste only the Worker URL into the ShopDrox admin import panel. Do not share the PersShop API token.
