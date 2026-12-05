import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const CORE_ROUTES = ['/projects', '/services', '/pricing', '/about'] as const

async function expectNoSeriousAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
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
    await expect(page.locator('h1')).toBeVisible()
  })

  test('Home ES — loads correctly', async ({ page }) => {
    await page.goto('/es/')
    await expect(page).toHaveTitle(/LRA CloudOps/)
    await expect(page.locator('h1')).toBeVisible()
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

  for (const route of CORE_ROUTES) {
    test(`Navigation — ${route} responds successfully`, async ({ page }) => {
      const response = await page.goto(route)
      expect(response?.status()).toBe(200)
    })
  }
})

test.describe('Accessibility — WCAG 2.1 AA', () => {
  test('Home — no serious or critical accessibility violations', async ({ page }) => {
    await page.goto('/')
    await expectNoSeriousAccessibilityViolations(page)
  })

  test('Audit page — no serious or critical accessibility violations', async ({ page }) => {
    await page.goto('/audit')
    await expectNoSeriousAccessibilityViolations(page)
  })

  test('Services page — no serious or critical accessibility violations', async ({ page }) => {
    await page.goto('/services')
    await expectNoSeriousAccessibilityViolations(page)
  })
})
