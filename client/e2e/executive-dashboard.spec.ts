import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const summary = [
  {
    voyage_number: 'VYG-2026-001',
    vessel_name: 'MV Trans Asia 1',
    total_bookings: 3,
    total_revenue: 1200,
    total_deck_usage: 500,
    voyage_status: 'SCHEDULED',
  },
  {
    voyage_number: 'VYG-2026-002',
    vessel_name: 'MV Trans Asia 2',
    total_bookings: 2,
    total_revenue: 4000,
    total_deck_usage: 200,
    voyage_status: 'DEPARTED',
  },
]

test.describe('Executive dashboard analytics', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('auth_token', 'test-executive-token')
      localStorage.setItem('auth_user', JSON.stringify({
        user_id: 1,
        username: 'executive',
        first_name: 'Test',
        last_name: 'Executive',
        role: 'EXECUTIVE',
      }))
    })
    await page.route('**/executive/summary', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: summary }),
    }))
    await page.goto('/dashboard')
  })

  test('compares live voyage bookings, revenue, booked space, and statuses', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Shipping Analytics' })).toBeVisible()
    await expect(page.getByText('700 sqft')).toBeVisible()
    await expect(page.getByText('Voyage status')).toBeVisible()
    await expect(page.getByText('Cargo space shows booked deck area, not remaining capacity.')).toBeVisible()

    const revenueButton = page.getByRole('button', { name: 'Revenue' })
    await expect(revenueButton).not.toHaveCSS('color', 'rgb(255, 255, 255)')
    await revenueButton.click()
    await expect(page.getByText('PHP 4,000')).toBeVisible()

    await page.getByRole('button', { name: 'Bookings' }).click()
    await expect(page.getByText('3 bookings')).toBeVisible()
    await expect(page.getByText('2 bookings')).toBeVisible()
  })

  test('exports the voyage analytics as a CSV report', async ({ page }, testInfo) => {
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export voyage report' }).click()
    const download = await downloadPromise
    const reportPath = testInfo.outputPath('executive-voyage-report.csv')
    await download.saveAs(reportPath)

    expect(download.suggestedFilename()).toMatch(/^executive-voyage-report-\d{4}-\d{2}-\d{2}\.csv$/)
    const report = await readFile(reportPath, 'utf8')
    expect(report).toContain('"Voyage Number","Vessel","Bookings","Booked Revenue (PHP)","Booked Cargo (sqft)","Status"')
    expect(report).toContain('"VYG-2026-001","MV Trans Asia 1","3","1200","500","SCHEDULED"')
    expect(report).toContain('"VYG-2026-002","MV Trans Asia 2","2","4000","200","DEPARTED"')
  })
})
