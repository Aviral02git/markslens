# Deploy

The confirm screen is a static site: ES modules over the repo tree plus the
synthetic sheets and their ground truth. Cloudflare Workers serves it as static
assets, with no worker script and no bindings.

```bash
./deploy/build-public.sh
cd deploy && npx wrangler deploy
```

`wrangler` reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the
environment. Nothing in the build needs a model key: the public build uses the
stub readers and says so in the header pill.

Live: https://markslens.04aviral-mishra.workers.dev
