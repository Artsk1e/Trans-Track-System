import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const summary = [
  {
    voyage_id: 101,
    voyage_number: 'VYG-2026-001',
    vessel_name: 'MV Trans Asia 1',
    departure: '2026-01-15T06:00:00.000Z',
    total_bookings: 3,
    total_revenue: 1200,
    total_deck_usage: 500,
    voyage_status: 'SCHEDULED',
    paid_waybills: 1,
    partially_paid_waybills: 1,
    unpaid_waybills: 1,
    refunded_waybills: 0,
  },
  {
    voyage_id: 102,
    voyage_number: 'VYG-2026-002',
    vessel_name: 'MV Trans Asia 2',
    departure: '2026-02-15T06:00:00.000Z',
    total_bookings: 2,
    total_revenue: 4000,
    total_deck_usage: 200,
    voyage_status: 'DEPARTED',
    paid_waybills: 1,
    partially_paid_waybills: 0,
    unpaid_waybills: 0,
    refunded_waybills: 1,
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
    await page.route('**/executive/summary**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: summary }),
    }))
    await page.route('**/executive/voyages/*/capacity', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          voyage_number: 'VYG-2026-001',
          vessel_name: 'MV Trans Asia 1',
          total_deck_sqft: 5000,
          remaining_sqft: 3200,
          total_cabin_rooms: 50,
          remaining_rooms: 35,
          used_sqft: 1800,
          used_rooms: 15,
          waybills_count: 23,
        },
      }),
    }))
    await page.goto('/dashboard')
  })

  test('compares live voyage bookings, revenue, booked space, and statuses', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Executive Dashboard' })).toBeVisible()
    await expect(page.getByText('Waybill Bookings')).toBeVisible()
    await expect(page.getByText('Total Shipments')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Shipping Analytics' })).toBeVisible()
    await expect(page.getByText('700 sqft')).toBeVisible()
    await expect(page.getByText('Voyage status')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Payment Status by Waybill' })).toBeVisible()
    await expect(page.getByText('Partially paid waybills')).toBeVisible()
    await expect(page.getByText('Cargo space shows booked deck area, not remaining capacity.')).toBeVisible()

    const revenueButton = page.getByRole('button', { name: 'Revenue' })
    await expect(revenueButton).not.toHaveCSS('color', 'rgb(255, 255, 255)')
    await revenueButton.click()
    await expect(page.getByText('PHP 4,000')).toBeVisible()

    await page.getByRole('button', { name: 'Bookings' }).click()
    await expect(page.getByText('3 bookings')).toBeVisible()
    await expect(page.getByText('2 bookings')).toBeVisible()
  })

  test('filters by departure date and loads voyage capacity details', async ({ page }) => {
    const filteredSummary = page.waitForRequest((request) => {
      const url = new URL(request.url())
      return url.pathname.endsWith('/executive/summary')
        && url.searchParams.get('from') === '2026-01-01'
        && url.searchParams.get('to') === '2026-01-31'
    })
    await page.getByLabel('Departure from').fill('2026-01-01')
    await page.getByLabel('Departure to').fill('2026-01-31')
    await page.getByRole('button', { name: 'Apply departure filter' }).click()
    await filteredSummary

    await page.getByRole('button', { name: 'View capacity for VYG-2026-001' }).click()
    await expect(page.getByText('1,800 / 5,000 sqft used')).toBeVisible()
    await expect(page.getByText('3,200 sqft remaining')).toBeVisible()
    await expect(page.getByText('15 / 50 used')).toBeVisible()
    await expect(page.getByText('23', { exact: true })).toBeVisible()
  })

  test('shows an explicit empty state when no voyage metrics are returned', async ({ page }) => {
    await page.unroute('**/executive/summary**')
    await page.route('**/executive/summary**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    }))
    await page.reload()

    await expect(page.getByText('No voyage metrics are available yet.')).toBeVisible()
    await expect(page.getByText('No reports exported in this session.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export voyage report' })).toBeDisabled()
  })

  test('recovers from a summary API error using Retry', async ({ page }) => {
    let shouldFail = true
    await page.unroute('**/executive/summary**')
    await page.route('**/executive/summary**', (route) => route.fulfill(
      shouldFail
        ? { status: 500, contentType: 'application/json', body: JSON.stringify({ success: false }) }
        : { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: summary }) }
    ))
    await page.reload()

    await expect(page.getByText('Dashboard metrics are temporarily unavailable.')).toBeVisible()
    shouldFail = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByRole('heading', { name: 'Shipping Analytics' })).toBeVisible()
    await expect(page.getByText('Dashboard metrics are temporarily unavailable.')).toHaveCount(0)
  })

  test('exports the voyage analytics as a CSV report', async ({ page }, testInfo) => {
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export voyage report' }).click()
    const download = await downloadPromise
    const reportPath = testInfo.outputPath('executive-voyage-report.csv')
    await download.saveAs(reportPath)

    expect(download.suggestedFilename()).toMatch(/^executive-voyage-report-\d{4}-\d{2}-\d{2}\.csv$/)
    const report = await readFile(reportPath, 'utf8')
    expect(report).toContain('"Voyage Number","Vessel","Departure","Bookings","Booked Revenue (PHP)","Booked Cargo (sqft)","Paid Waybills","Partially Paid Waybills","Unpaid Waybills","Refunded Waybills","Status"')
    expect(report).toContain('"VYG-2026-001","MV Trans Asia 1","2026-01-15T06:00:00.000Z","3","1200","500","1","1","1","0","SCHEDULED"')
    expect(report).toContain('"VYG-2026-002","MV Trans Asia 2","2026-02-15T06:00:00.000Z","2","4000","200","1","0","0","1","DEPARTED"')

    await expect(page.getByRole('heading', { name: 'Recent Reports' })).toBeVisible()
    await expect(page.getByText('No reports exported in this session.')).toHaveCount(0)
    await expect(page.getByRole('table').getByRole('row')).toHaveCount(2)

    const historyDownloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download' }).click()
    const historyDownload = await historyDownloadPromise
    expect(historyDownload.suggestedFilename()).toMatch(/^executive-voyage-report-\d{4}-\d{2}-\d{2}-1\.csv$/)
  })
})
