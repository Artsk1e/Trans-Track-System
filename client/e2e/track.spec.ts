import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

/**
 * Track Page Tests (Public route)
 * Tests for /track route
 */

test.describe('Track Page - /track (Public)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/track')
  })

  test('website root opens the public client tracking page', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveURL(/\/track$/)
    await expect(page.getByRole('textbox', { name: 'Public tracking code' })).toBeVisible()
  })

  test('should load track page with hero section', async ({ page }) => {
    await expect(page.locator('text=Track')).toBeVisible()
    await expect(page.locator('text=Ship')).toBeVisible()
  })

  test('should display track form', async ({ page }) => {
    await expect(page.getByRole('textbox', { name: 'Public tracking code' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Track Shipment' })).toBeVisible()
  })

  test('should display vessel schedules section below the fold', async ({ page }) => {
    // Scroll to see vessel schedules
    await page.locator('text=Vessel Schedules, text=Schedule').scrollIntoViewIfNeeded()
    await expect(page.locator('text=Vessel Schedules')).toBeVisible()
  })

  test('public form should be accessible without login', async ({ page }) => {
    // Refresh should still show the form
    await page.reload()
    await expect(page.getByRole('textbox', { name: 'Public tracking code' })).toBeVisible()
    await expect(page.locator('button[type="submit"]')).toBeVisible()
  })

  test('track form should have accessible name', async ({ page }) => {
    const input = page.getByRole('textbox', { name: 'Public tracking code' })
    const ariaLabel = await input.getAttribute('aria-label')
    expect(ariaLabel).toBeTruthy()
  })

  test('should display live shipment details for a tracking code', async ({ page }) => {
    await page.route('**/public/waybills/**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          waybill_number: 'WB-2026-001',
          status: 'GATE_CHECKED_IN',
          client_name: 'Sample Shipper',
          voyage_number: 'VYG-2026-001',
          vessel_name: 'MV Trans Asia',
          origin_port: 'Iligan',
          destination_port: 'Cebu',
          cargo_sqft: 120,
          booked_rooms: 0,
          etd: '2026-12-07T06:00:00.000Z',
          eta: '2026-12-07T18:00:00.000Z',
          status_history: [{
            status: 'GATE_CHECKED_IN',
            location_name: 'Iligan Port',
            remarks: null,
            logged_at: '2026-12-07T05:30:00.000Z',
          }],
        },
      }),
    }))

    await page.getByRole('textbox', { name: 'Public tracking code' }).fill('track-code-sample')
    await page.getByRole('button', { name: 'Track Shipment' }).click()

    await expect(page.getByText('WB-2026-001')).toBeVisible()
    await expect(page.getByText('Sample Shipper')).toBeVisible()
    await expect(page.getByText('Tracking history')).toBeVisible()
    await expect(page.getByText('Gate Checked In').first()).toBeVisible()
  })

  test('should show a not-found message for an unknown tracking code', async ({ page }) => {
    await page.route('**/public/waybills/**', (route) => route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, error: 'Waybill not found' }),
    }))

    await page.getByRole('textbox', { name: 'Public tracking code' }).fill('unknown-code')
    await page.getByRole('button', { name: 'Track Shipment' }).click()

    await expect(page.getByText('Waybill Not Found')).toBeVisible()
    await expect(page.getByText('unknown-code')).toBeVisible()
  })

  test('visual regression: viewport at 1440x900', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/track')
    await page.screenshot({ path: 'docs/ui-reconstruction/screenshots/track/desktop.png' })
  })

  test('visual regression: viewport at 768x1024', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/track')
    await page.screenshot({ path: 'docs/ui-reconstruction/screenshots/track/tablet.png' })
  })

  test('visual regression: viewport at 390x844', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/track')
    await page.screenshot({ path: 'docs/ui-reconstruction/screenshots/track/mobile.png' })
  })

  test('accessibility: should pass axe-core WCAG 2.2 AA', async ({ page }) => {
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
  })

  test('keyboard navigation: form should be navigable', async ({ page }) => {
    // Tab to the input
    await page.keyboard.press('Tab')
    await page.keyboard.type('track-code-sample')
    
    // Tab to submit button
    await page.keyboard.press('Tab')
    
    // Verify focus is on button
    const isFocused = await page.keyboard.evaluate(() => document.activeElement?.tagName === 'BUTTON')
    expect(isFocused).toBeTruthy()
  })
})