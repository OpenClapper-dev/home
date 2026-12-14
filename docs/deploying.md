# Deploying

The owner deploys from GitHub Actions: **Actions → Deploy → Run workflow**, environment `production`.
The workflow migrates D1, builds the page with the production Turnstile site key, deploys the Worker on
the custom domain and sets the Turnstile secret, the Resend API key and the TMDB token. Everything comes from the GitHub environment.

## One-time setup on Cloudflare

1. **Zone**: `openclapper.org` in the account.
2. **API token** (`CLOUDFLARE_API_TOKEN`): Workers Scripts: Edit, D1: Edit, Workers R2 Storage: Edit (the stills bucket), Workers Routes: Edit (custom domain), Zone DNS: Edit for the zone, Account Settings: Read.
3. **Resend** (the confirmation mail; free tier: 3,000 mails a month, 100 a day): sign up at resend.com → Domains → Add Domain → `openclapper.org`, region EU (Ireland). Add the DNS records it shows to the zone on Cloudflare (a DKIM TXT, an MX and a TXT for SPF on the `send` subdomain, a DMARC TXT; all **DNS only**, no proxy) and wait for "Verified". Email Routing on the zone stays as it is: Resend's MX sits on the `send` subdomain, not the apex. Then API Keys → Create → permission "Sending access", domain `openclapper.org`; note the key once (`re_…`), it is a secret.
4. **Turnstile**: Turnstile → Add widget, hostnames `openclapper.org`, managed mode. Note the site key (a variable) and the secret (a secret).
5. **Access application** for `/admin`: Zero Trust → Access → Applications → Self-hosted, domain `openclapper.org`, path `admin`; a policy allowing only your login. Note the application's **Audience (AUD) tag** and your **team domain** (`<team>.cloudflareaccess.com`). The application can be created before or after the first deploy; until both variables are set, `/admin` refuses every request.

6. **TMDB** (film search, docs/lists.md): an account at themoviedb.org → Settings → API → request an API key (non-commercial use) → note the **API Read Access Token** (the long one, a secret). TMDB's terms ask for its logo and notice where its data shows and allow keeping data for at most 6 months; the pages carry the notice, the weekly cron does the refresh.

## The `production` environment

| Name | Kind | Value |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | secret | the token above |
| `CLOUDFLARE_ACCOUNT_ID` | secret | the account id |
| `TURNSTILE_SECRET` | secret | the widget's secret key |
| `RESEND_API_KEY` | secret | the Resend API key above |
| `TMDB_TOKEN` | secret | optional: TMDB's API Read Access Token; without it film search answers 503 |
| `TURNSTILE_SITEKEY` | variable | the widget's site key |
| `SITE_DOMAIN` | variable | `openclapper.org` |
| `ACCESS_TEAM_DOMAIN` | variable | `<team>.cloudflareaccess.com` |
| `ACCESS_AUD` | variable | the admin application's AUD |
| `D1_DATABASE_ID` | variable | optional: the first run creates `openclapper-home` and finds it by name afterwards |
| `R2_BUCKET` | variable | optional: the stills bucket, default `openclapper-home-media`; the first run creates it |
| `D1_DATABASE_NAME`, `D1_LOCATION`, `WORKER_NAME`, `SITE_URL`, `MAIL_FROM` | variable | optional, see `scripts/deploy-config.mjs` for the defaults |

`MAIL_FROM` defaults to `OpenClapper <noreply@openclapper.org>`; its domain is the one verified at Resend. The privacy page names `hello@openclapper.org` for data requests, which needs an Email Routing rule on the zone to reach you.

## Afterwards

- The page: `https://openclapper.org/`. The admin view: `https://openclapper.org/admin/` (through Access).
- Film lists: create your user in the admin view (Users), note the temporary password, sign in at `https://openclapper.org/me/lists`.
- Send yourself a sign-up and open the link. Resend's dashboard (Emails) shows every send and its status.
- Rotate the Turnstile secret by changing the environment secret and running Deploy again.
