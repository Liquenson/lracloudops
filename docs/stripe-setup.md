# Stripe Payment Links — Configuration

Stripe Payment Links are public checkout URLs, not secret credentials. Configure them as build-time environment variables so pages never render a fabricated checkout button when a link is missing.

## Products and required owner input

The current pricing pages describe two payment products:

| Product | Current site price | Environment variable |
|---|---:|---|
| Infrastructure Security Audit | €249 one-time | `PUBLIC_STRIPE_AUDIT_PAYMENT_LINK` |
| Platform Retainer | €699 monthly | `PUBLIC_STRIPE_RETAINER_PAYMENT_LINK` |

The owner must create or confirm the matching Payment Links in the Stripe Dashboard and provide their real `https://buy.stripe.com/...` URLs. Confirm currency, amount, recurring interval, tax settings and the post-checkout redirect to `https://lracloudops.com/payment-success` before configuring them. The repository does not contain real Payment Links, and none are invented here. The code only accepts HTTPS URLs on the exact `buy.stripe.com` host with a non-empty, non-placeholder path.

## Configure the site

Set these variables in the Cloudflare Pages build environment (and in a local `.env` file when needed):

```text
PUBLIC_STRIPE_AUDIT_PAYMENT_LINK=https://buy.stripe.com/<owner-provided-audit-link>
PUBLIC_STRIPE_RETAINER_PAYMENT_LINK=https://buy.stripe.com/<owner-provided-retainer-link>
```

These values are intentionally public and will be included in generated page HTML. Never put a Stripe secret key in a `PUBLIC_` variable. Without a valid value, the corresponding payment button is omitted and the page offers a contact route instead.

## Test mode

Create test-mode Payment Links in Stripe and use those URLs in a non-production build environment. Verify checkout, amount, subscription cadence and redirect with Stripe test payment details. Do not copy test URLs into the production Pages environment. No Stripe API key or test credentials are needed by this static site.

## Stripe webhooks

The Cloudflare Worker currently handles contact and scan requests only. It has no `/stripe` route, signature verification, payment fulfilment or Stripe webhook automation. Do not configure Stripe to treat that Worker as a payment webhook. A future webhook implementation must verify Stripe's signature against the raw request body before triggering any fulfilment.
