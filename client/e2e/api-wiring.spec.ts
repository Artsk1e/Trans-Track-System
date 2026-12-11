import { test, expect } from '@playwright/test'

/**
 * API-wiring smoke test — verifies the admin/clerk pages render REAL API data
 * (not mocks) after signing in through the quick-login button.
 * Requires: backend on :5000, frontend on :5173, seeded demo data.
 */

test.describe('API wiring smoke', () => {
  test('admin quick login loads live data on waybills, dashboard, schedule and deck allocation', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Admin Clerk' }).click()

    // Admin lands on the dashboard after a real API login
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

    // Waybills page shows the seeded waybill from the API
    await page.goto('/waybills')
    await expect(page.getByText('WB-DEMO-000001').first()).toBeVisible({ timeout: 15000 })

    // Dashboard renders voyage data from the API
    await page.goto('/dashboard')
    await expect(page.getByText('VOY-DEMO-001').first()).toBeVisible({ timeout: 15000 })

    // Schedule page renders real vessels instead of "MV Trans Asia 1" mock rows
    await page.goto('/schedule')
    await expect(page.getByText('DEMO RORO Vessel 1').first()).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('MV Trans Asia 1')).toHaveCount(0)

    // Deck allocation shows the real vessel, capacity, and allocated cargo
    await page.goto('/deck-allocation')
    await expect(page.getByText('DECK OVERVIEW')).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('img', { name: 'Deck overview of DEMO RORO Vessel 1' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'WB-DEMO-000001', exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Demo Logistics Corp' })).toBeVisible()
  })
})
