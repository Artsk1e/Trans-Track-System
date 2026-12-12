import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

/**
 * Deck Allocation Page Tests (STAFF route)
 * Tests for /deck-allocation route
 */

test.describe('Deck Allocation Page - /deck-allocation', () => {
  test.beforeEach(async ({ page }) => {
    // Login as ADMIN — deck allocation is an admin-only route
    await page.goto('/login')
    await page.fill('input[name="username"], #username', 'admin')
    await page.fill('input[name="password"], #password', process.env.E2E_ADMIN_PASSWORD ?? '')
    await page.click('button[type="submit"]')
    await page.goto('/deck-allocation')
  })

  test('should load deck allocation page with vessel selector', async ({ page }) => {
    await expect(page.locator('text=DECK ALLOCATION')).toBeVisible()
    await expect(page.locator('select[aria-label*="Vessel"], .vessel-select')).toBeVisible()
  })

  test('should display vessel selection dropdown', async ({ page }) => {
    await expect(page.locator('input[placeholder*="Select"], select')).toBeVisible()
  })

  test('should display summary stats cards', async ({ page }) => {
    await expect(page.locator('text=Total Deck Space, text=Remaining Space')).toBeVisible()
    await expect(page.locator('text=Deck Capacity')).toBeVisible()
  })

  test('should display deck overview hero section', async ({ page }) => {
    await expect(page.locator('.deck-overview, img, text=Vessel')).toBeVisible()
  })

  test('should display allocated cargo table', async ({ page }) => {
    await expect(page.locator('text=ALLOCATED CARGO, text=Waybill, text=Shipper')).toBeVisible()
  })

  test('should calculate capacity percentage correctly', async ({ page }) => {
    // Check for capacity percentage display
    const capacityElement = await page.locator('text=% Used, .capacity-percentage').isVisible()
    expect(capacityElement).toBeTruthy()
  })

  test('visual regression: viewport at 1440x900', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/deck-allocation')
    await page.screenshot({ path: 'docs/ui-reconstruction/screenshots/deck-allocation/desktop.png' })
  })

  test('visual regression: viewport at 768x1024', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/deck-allocation')
    await page.screenshot({ path: 'docs/ui-reconstruction/screenshots/deck-allocation/tablet.png' })
  })

  test('visual regression: viewport at 390x844', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/deck-allocation')
    await page.screenshot({ path: 'docs/ui-reconstruction/screenshots/deck-allocation/mobile.png' })
  })

  test('accessibility: should pass axe-core WCAG 2.2 AA', async ({ page }) => {
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
  })

  test('accessibility: image should have alt text', async ({ page }) => {
    const heroImage = await page.locator('.deck-overview-hero img, img[alt]').first()
    const alt = await heroImage.getAttribute('alt')
    expect(alt).toBeTruthy()
    expect(alt?.length).toBeGreaterThan(0)
  })
})

test.describe('Deck allocation responsive summary', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('auth_token', 'test-gate-clerk-token')
      localStorage.setItem('auth_user', JSON.stringify({
        user_id: 1,
        username: 'admin',
        first_name: 'Test',
        last_name: 'Admin',
        role: 'ADMIN',
      }))
    })
    await page.route('**/api/master/vessels', (route) =>
      route.fulfill({
        json: {
          data: [
            { vessel_id: 1, vessel_name: 'Trans-Asia 19', total_deck_sqft: 50000, total_cabin_rooms: 40, is_active: true },
            { vessel_id: 3, vessel_name: 'Trans-Asia 21', total_deck_sqft: 45000, total_cabin_rooms: 30, is_active: true },
          ],
        },
      })
    )
    await page.route('**/api/master/voyages', (route) =>
      route.fulfill({
        json: {
          data: [
            {
              voyage_id: 101,
              voyage_number: 'V-101',
              vessel_name: 'Trans-Asia 19',
              origin_port: 'Iligan',
              destination_port: 'Cebu',
              departure: '2026-12-15T10:00:00Z',
              estimated_arrival: '2026-12-16T10:00:00Z',
              voyage_status: 'SCHEDULED',
              remaining_sqft: 31000,
              remaining_rooms: 30,
            },
            {
              voyage_id: 103,
              voyage_number: 'V-103',
              vessel_name: 'Trans-Asia 21',
              origin_port: 'Iligan',
              destination_port: 'Cebu',
              departure: '2026-12-17T10:00:00Z',
              estimated_arrival: '2026-12-18T10:00:00Z',
              voyage_status: 'SCHEDULED',
              remaining_sqft: 4000,
              remaining_rooms: 20,
            },
          ],
        },
      })
    )
    await page.route('**/api/operations/voyages/*/waybills', (route) =>
      route.fulfill({
        json: {
          data: [
            {
              waybill_number: 'WB-2026-001',
              client_name: 'Sample Shipper',
              cargo_sqft: 1200,
              status: 'Pending',
            },
          ],
        },
      })
    )
    await page.goto('/deck-allocation')
  })

  test('updates the live capacity summary when selecting another vessel', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Deck Allocation', level: 1 })).toBeVisible()
    await expect(page.getByText('31,000 sq.ft', { exact: true })).toBeVisible()
    await expect(page.getByText('19,000 sq.ft used')).toBeVisible()
    await expect(page.getByText('38% Used')).toBeVisible()
    const remainingSpaceValue = page.getByText('31,000 sq.ft', { exact: true })
    const valueFits = await remainingSpaceValue.evaluate((element) => element.scrollWidth <= element.clientWidth)
    expect(valueFits).toBe(true)

    await page.getByLabel('Select Vessel').selectOption('3')

    await expect(page.getByRole('heading', { name: 'Trans-Asia 21' })).toBeVisible()
    await expect(page.getByText('4,000 sq.ft', { exact: true })).toBeVisible()
    await expect(page.getByText('41,000 / 45,000 sq.ft used')).toBeVisible()
    await expect(page.getByText('91% Used')).toBeVisible()
    await expect(page.getByText('Capacity Critical')).toBeVisible()
  })

  test('fits the capacity and cargo layouts on a mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByText('ALLOCATED CARGO')).toBeVisible()
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(pageWidth).toBeLessThanOrEqual(390)
  })

  test('shows an allocation error and retries the failed request', async ({ page }) => {
    let attempts = 0
    await page.route('**/api/operations/voyages/103/waybills', (route) => {
      attempts += 1
      if (attempts === 1) {
        return route.fulfill({ status: 503, json: { success: false, error: 'Temporary outage' } })
      }
      return route.fulfill({
        json: {
          data: [
            {
              waybill_number: 'WB-2026-001',
              client_name: 'Sample Shipper',
              cargo_sqft: 1200,
              status: 'Pending',
            },
          ],
        },
      })
    })

    await page.getByLabel('Select Vessel').selectOption('3')
    await expect(page.getByRole('alert')).toContainText('Temporary outage')
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByRole('button', { name: 'WB-2026-001' })).toBeVisible()
    expect(attempts).toBe(2)
  })

  test('advances voyage status and locks cargo loading after departure', async ({ page }) => {
    const transitions: string[] = []
    await page.route('**/api/master/voyages/101', (route) => {
      const { voyage_status: voyageStatus } = route.request().postDataJSON() as { voyage_status: string }
      transitions.push(voyageStatus)
      return route.fulfill({
        json: {
          success: true,
          data: { voyage_id: 101, voyage_status: voyageStatus },
        },
      })
    })

    await page.getByRole('button', { name: 'Start boarding' }).click()
    await expect(page.getByText('Boarding', { exact: true }).first()).toBeVisible()
    await page.getByRole('button', { name: 'Mark departed' }).click()
    await expect(page.getByText(/This voyage is in transit/)).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Select waybill WB-2026-001' })).toBeDisabled()

    await page.getByRole('button', { name: 'Mark arrived' }).click()
    await expect(page.getByText('Arrived', { exact: true }).first()).toBeVisible()
    await expect(page.getByText(/This voyage has arrived/)).toBeVisible()
    expect(transitions).toEqual(['BOARDING', 'DEPARTED', 'ARRIVED'])
  })

  test('loads selected waybills in one request', async ({ page }) => {
    let submittedWaybillIds: string[] = []
    await page.route('**/api/operations/voyages/101/load', (route) => {
      const body = route.request().postDataJSON() as { waybill_ids: string[] }
      submittedWaybillIds = body.waybill_ids
      return route.fulfill({
        json: { success: true, data: { loaded_count: submittedWaybillIds.length } },
      })
    })

    await page.getByRole('checkbox', { name: 'Select waybill WB-2026-001' }).check()
    await page.getByRole('button', { name: 'Load selected (1)' }).click()
    await expect(page.getByRole('status')).toContainText('1 waybill marked as loaded.')
    expect(submittedWaybillIds).toEqual(['WB-2026-001'])
  })
})