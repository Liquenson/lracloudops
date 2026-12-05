# Contact and Smart Scan Worker

## Request flow

The contact forms submit their message directly to Web3Forms. When a repository is supplied, browser JavaScript also POSTs a JSON request to `https://lracloudops-webhook.liquenson-cloud.workers.dev` with the contact fields and the Turnstile response token. The dedicated audit pages use the same flow. Contact-only requests are acknowledged without invoking GitHub.

The Worker validates the method, content type, request size, JSON shape, email, repository format and allowed browser origin. Scan requests must pass a Cloudflare Turnstile Siteverify check with action `smart_scan` and the configured hostname. The token is single-use, so replayed tokens are rejected by Siteverify. A Cloudflare Workers Rate Limiting binding limits POSTs per Cloudflare client IP. The Worker then dispatches the `smart-scan.yml` workflow. Logs record event names and status codes only; they exclude names, email addresses, repository values, Turnstile tokens and secrets.

## Configuration required before scan dispatch

1. Create a Turnstile widget for `lracloudops.com` in the Cloudflare dashboard.
2. Set `PUBLIC_TURNSTILE_SITE_KEY` in the Cloudflare Pages build environment. This is a public widget key, not a secret. It can also be set in a local `.env` file for a local build.
3. Store the Turnstile secret on the Worker:

   ```powershell
   npx wrangler secret put TURNSTILE_SECRET_KEY --config workers/webhook/wrangler.toml
   ```

4. Configure the GitHub token on the Worker if it has not already been set:

   ```powershell
   npx wrangler secret put GITHUB_TOKEN --config workers/webhook/wrangler.toml
   ```

   The token needs `actions:write` only on `Liquenson/lracloudops`.
5. `TURNSTILE_EXPECTED_HOSTNAME` is set to `lracloudops.com` in the Worker config. The rate-limit binding is configured for five POSTs per minute per IP; Cloudflare documents that these counters are per location and approximate, so configure an additional Cloudflare WAF rule if stricter global limits are required.
6. Deploy the Worker only through the approved release process. The code changes in this audit have not been deployed.

Without `PUBLIC_TURNSTILE_SITE_KEY`, pages do not render a widget and the UI explains that automated scan verification is not configured. The Worker fails closed for scans when the Turnstile secret/hostname is missing or Siteverify is unavailable. Ordinary contact messages continue to use Web3Forms independently.

## Local checks

The Worker tests invoke the handler directly with mocked rate-limit and downstream services. They do not consume GitHub Actions minutes or send email. A production Turnstile key, GitHub token and live Cloudflare deployment are not required to run those tests.

## Operational limits

- The `Origin` check is a browser CORS boundary, not authentication. Turnstile and rate limiting are the abuse controls for this public endpoint.
- Turnstile Siteverify enforces token expiry and one-time use; a failed/duplicate token is rejected before the GitHub dispatch.
- The rate limiter is approximate and scoped by Cloudflare location. It complements Turnstile and should not be treated as a strict billing quota.
- `RESEND_API_KEY` remains optional. If configured, the Worker sends an internal notification after a successful workflow dispatch; failures are logged without message contents.
- There is no Stripe webhook route in this Worker.
