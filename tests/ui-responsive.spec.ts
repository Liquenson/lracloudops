import { expect, test } from '@playwright/test'

const responsiveRoutes = ['/', '/es/', '/services', '/pricing', '/projects', '/es/servicios', '/es/precios', '/es/proyectos']
const viewports = [
  { width: 360, height: 780 },
  { width: 768, height: 900 },
  { width: 1023, height: 900 },
  { width: 1024, height: 900 },
  { width: 1199, height: 900 },
  { width: 1200, height: 900 },
  { width: 1280, height: 900 },
]

test.describe('Responsive navigation and layouts', () => {
  test('primary pages fit mobile, tablet, and desktop viewports', async ({ page }) => {
    for (const route of responsiveRoutes) {
      for (const viewport of viewports) {
        await page.setViewportSize(viewport)
        await page.goto(route)

        const dimensions = await page.evaluate(() => ({
          viewport: window.innerWidth,
          document: document.documentElement.scrollWidth,
        }))

        expect(dimensions.document, `${route} overflows at ${viewport.width}px`).toBeLessThanOrEqual(dimensions.viewport)
        await expect(page.locator('main h1').first()).toBeVisible()

        if (viewport.width <= 1023) {
          await expect(page.locator('#mobile-menu-btn')).toBeVisible()
          await expect(page.locator('.gc-nav')).toBeHidden()
        } else {
          await expect(page.locator('#mobile-menu-btn')).toBeHidden()
          await expect(page.locator('.gc-nav')).toBeVisible()
        }

        const footerColumns = await page.locator('footer .footer-grid').evaluate((grid) =>
          getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        )
        const expectedColumns = viewport.width < 768 ? 1 : viewport.width < 1200 ? 2 : 5
        expect(footerColumns, `footer columns at ${viewport.width}px`).toBe(expectedColumns)
      }
    }
  })

  test('mobile menu contains keyboard focus and closes with Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/es/')

    const menuButton = page.locator('#mobile-menu-btn')
    const menu = page.locator('#mobile-overlay')
    await menuButton.click()

    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('aria-hidden', 'false')
    await expect(page.locator('#mobile-close')).toBeFocused()
    await expect(menu).toHaveCSS('z-index', '1100')

    await page.keyboard.press('Escape')
    await expect(menu).toHaveAttribute('aria-hidden', 'true')
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await expect(menuButton).toBeFocused()
  })

  test('desktop navigation groups routes and dismisses by keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')

    const resourcesMenu = page.locator('[data-nav-dropdown]').nth(1)
    const trigger = resourcesMenu.locator('summary')
    await trigger.focus()
    await page.keyboard.press('Enter')

    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(resourcesMenu.getByRole('link', { name: 'Case studies' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()
  })

  test('project detail navigation marks the project section current in both locales', async ({ page }) => {
    for (const route of ['/projects/aws-devops-agent', '/es/proyectos/aws-devops-agent']) {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto(route)
      const projectsGroup = page.locator('[data-nav-dropdown]').nth(1)
      await projectsGroup.locator('summary').click()
      await expect(projectsGroup.locator('a[aria-current="page"]')).toHaveAttribute(
        'href',
        route.startsWith('/es/') ? '/es/proyectos' : '/projects',
      )
    }
  })

  test('footer back-to-top respects reduced motion and retains smooth scrolling otherwise', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.evaluate(() => {
      window.scrollTo = ((options: ScrollToOptions) => {
        document.documentElement.dataset.scrollBehavior = options.behavior ?? 'auto'
      }) as typeof window.scrollTo
    })

    const scrollTop = page.locator('#footer-scroll-top')
    await scrollTop.click()
    await expect(page.locator('html')).toHaveAttribute('data-scroll-behavior', 'auto')

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await scrollTop.click()
    await expect(page.locator('html')).toHaveAttribute('data-scroll-behavior', 'smooth')
  })

  test('home capability tabs respond to keyboard navigation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')

    const firstTab = page.getByRole('tab').nth(0)
    const nextTab = page.getByRole('tab').nth(1)
    await firstTab.focus()
    await page.keyboard.press('ArrowRight')

    await expect(nextTab).toBeFocused()
    await expect(nextTab).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('[role="tabpanel"]').nth(1)).toHaveAttribute('aria-hidden', 'false')
  })
})
