
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { getStripePaymentLink } from '../src/lib/payment-links'

const CORE_ROUTES = ['/projects', '/services', '/pricing', '/about'] as const
const ACCESSIBILITY_ROUTES = [
  '/', '/about', '/audit', '/case-studies', '/contact', '/dashboard', '/login',
  '/open-source', '/payment-success', '/pricing', '/privacy', '/projects',
  '/projects/aws-devops-agent', '/projects/aws-terraform-devops',
  '/projects/k8s-on-premise', '/projects/lra-ai-platform', '/security',
  '/services', '/terms', '/es/', '/es/auditoria', '/es/casos-de-uso',
  '/es/contacto', '/es/dashboard', '/es/login', '/es/open-source',
  '/es/pago-exitoso', '/es/precios', '/es/privacidad', '/es/proyectos',
  '/es/proyectos/aws-devops-agent', '/es/proyectos/aws-terraform-devops',
  '/es/proyectos/k8s-on-premise', '/es/proyectos/lra-ai-platform',
  '/es/seguridad', '/es/servicios', '/es/sobre-nosotros', '/es/terminos',
] as const

async function expectNoSeriousAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze()

  const seriousOrCritical = results.violations.filter(
    (violation) =>
      violation.impact === 'critical' || violation.impact === 'serious',
  )

  expect(
    seriousOrCritical,
    seriousOrCritical
      .map(
        (violation) =>
          `${violation.impact}: ${violation.id} — ${violation.help} (${violation.nodes.length} affected nodes)`,
      )
      .join('\n'),
  ).toHaveLength(0)
}

test.describe('LRA CloudOps — Core pages', () => {
  test('Home EN — loads and has correct title', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('main h1').first()).toBeVisible()
  })

  test('Home ES — loads correctly', async ({ page }) => {
    await page.goto('/es/')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('main h1').first()).toBeVisible()
  })

  test('Home — redirects Spanish browser language to the Spanish route', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'es-ES' })
    try {
      const page = await context.newPage()
      await page.goto('/')
      await expect(page).toHaveURL(/\/es\/$/)
    } finally {
      await context.close()
    }
  })

  test('Projects page — loads and shows projects', async ({ page }) => {
    await page.goto('/projects')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('h1')).toBeVisible()
  })

  test('Services page — loads correctly', async ({ page }) => {
    await page.goto('/services')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('h1')).toBeVisible()
  })

  test('Pricing page — loads correctly', async ({ page }) => {
    await page.goto('/pricing')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('a[href^="https://buy.stripe.com/"]')).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Contact us about this plan/ })).toBeVisible()
  })

  test('Spanish pricing page does not show a Stripe checkout without configuration', async ({ page }) => {
    await page.goto('/es/precios')
    await expect(page.locator('a[href^="https://buy.stripe.com/"]')).toHaveCount(0)
    await expect(page.getByRole('link', { name: /Contacta con nosotros sobre este plan/ })).toBeVisible()
  })

  test('service pages omit audit checkout until a valid link is configured', async ({ page }) => {
    for (const route of ['/services', '/es/servicios']) {
      await page.goto(route)
      await expect(page.locator('a[href^="https://buy.stripe.com/"]')).toHaveCount(0)
      const auditPath = route.startsWith('/es') ? '/es/auditoria' : '/audit'
      await expect(page.locator(`a[href="${auditPath}"]`).last()).toBeVisible()
    }
  })

  test('Stripe link configuration accepts only real HTTPS Stripe Payment Link URLs', async () => {
    expect(getStripePaymentLink('https://buy.stripe.com/a1B2c3')).toBe('https://buy.stripe.com/a1B2c3')
    expect(getStripePaymentLink('https://buy.stripe.com/TU_LINK_REAL_RETAINER')).toBeUndefined()
    expect(getStripePaymentLink('https://example.com/a1B2c3')).toBeUndefined()
    expect(getStripePaymentLink('javascript:alert(1)')).toBeUndefined()
  })

  test('Audit page — loads and has form', async ({ page }) => {
    await page.goto('/audit')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('form')).toBeVisible()
    await expect(page.locator('input[name="github_repo"]')).toBeVisible()
  })

  test('About page — loads correctly', async ({ page }) => {
    await page.goto('/about')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('h1')).toBeVisible()
  })

  test('Contact page — loads and has form', async ({ page }) => {
    await page.goto('/contact')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('form')).toBeVisible()
  })

  test('Open Source page — loads correctly', async ({ page }) => {
    await page.goto('/open-source')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('h1')).toBeVisible()
  })

  test('Case Studies page — loads correctly', async ({ page }) => {
    await page.goto('/case-studies')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('h1')).toBeVisible()
  })

  test('Privacy Policy — loads correctly', async ({ page }) => {
    await page.goto('/privacy')
    await expect(page).toHaveTitle(/LRA CloudOps/)
  })

  test('Terms of Service — loads correctly', async ({ page }) => {
    await page.goto('/terms')
    await expect(page).toHaveTitle(/LRA CloudOps/)
  })

  test('404 page — returns HTTP 404 and renders an error page', async ({ page }) => {
    const response = await page.goto('/nonexistent-page-xyz')

    expect(response?.status()).toBe(404)
    await expect(page.locator('body')).toBeVisible()
  })

  test('Chat widget — toggle button exists', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#chat-toggle')).toBeVisible()
  })

  test('Chat widget — opens, announces its state, and closes with Escape', async ({ page }) => {
    await page.goto('/')
    const toggle = page.locator('#chat-toggle')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('dialog', { name: 'LRA CloudOps' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toBeFocused()
  })

  for (const route of CORE_ROUTES) {
    test(`Navigation — ${route} responds successfully`, async ({ page }) => {
      const response = await page.goto(route)
      expect(response?.status()).toBe(200)
    })
  }
})

test.describe('Accessibility — WCAG 2.2 AA', () => {
  for (const route of ACCESSIBILITY_ROUTES) {
    test(`${route} — no serious or critical accessibility violations`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(route)
      await expectNoSeriousAccessibilityViolations(page)
    })
  }
})
