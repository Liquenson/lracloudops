const STRIPE_PAYMENT_LINK_HOST = 'buy.stripe.com'
const PLACEHOLDER_SEGMENTS = new Set([
  'tu_link_real_retainer',
  'tu_link_real_audit',
  'audit_link',
  'retainer_link',
  'cicd_link',
])

/** Return a usable Stripe Payment Link only when it is a real HTTPS Stripe URL. */
export function getStripePaymentLink(value: string | undefined): string | undefined {
  if (!value) return undefined

  try {
    const url = new URL(value.trim())
    const path = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase()
    if (
      url.protocol !== 'https:' ||
      url.hostname !== STRIPE_PAYMENT_LINK_HOST ||
      url.username ||
      url.password ||
      !path ||
      PLACEHOLDER_SEGMENTS.has(path)
    ) {
      return undefined
    }

    return url.toString()
  } catch {
    return undefined
  }
}
