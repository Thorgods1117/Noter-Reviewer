# Alfred Cloudflare AI setup

This folder contains Alfred's private server-side AI endpoint. The Cloudflare AI key is not placed in the public website.

## 1. Create the Worker

1. Sign in to Cloudflare and open **Workers & Pages**.
2. Create a Worker named `arcade-alfred-ai`.
3. Open its editor and replace the starter code with the contents of `cloudflare-worker/worker.js`.
4. Save and deploy.

## 2. Add the Workers AI binding

In the Worker settings, open **Bindings** and add a Workers AI binding:
- Variable name: `AI`

## 3. Add the Supabase variables

In the Worker settings, open **Settings → Variables and Secrets** and add:
- `SUPABASE_URL` — your Supabase project URL (the same URL already used by ARCADE)
- `SUPABASE_ANON_KEY` — your Supabase anon/public key

These are used only by the Worker to validate the signed-in session. Do not put a service-role key here.

## 4. Connect the website

After deploying, copy the Worker URL. Open `alfred-cloudflare-config.js` in this repository and set:
`window.ARCADE_ALFRED_API_URL = "https://arcade-alfred-ai.YOUR-SUBDOMAIN.workers.dev";`

The endpoint path `/chat` is added by Alfred automatically.

## Notes

- The Worker accepts requests only from `https://web-dashers.github.io` and requires a valid signed-in Supabase session.
- Alfred uses Cloudflare's `@cf/meta/llama-3.1-8b-instruct-fast` model.
- Cloudflare currently includes 10,000 Neurons per day at no charge on Workers Free. If the daily AI allowance is exhausted, Alfred will show a temporary limit message. Cloudflare says usage above the free allowance requires Workers Paid; don't enable a paid plan unless you decide you want that.
- Keep the Worker endpoint URL public, but never put Cloudflare API tokens or other secrets in website JavaScript.
