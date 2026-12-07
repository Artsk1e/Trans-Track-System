import { test, expect } from '@playwright/test'

test.skip(!process.env.LIVE_API_SMOKE, 'Set LIVE_API_SMOKE=1 to run read-only Admin API verification.')

test('Admin screens render from existing read-only API endpoints', async ({ page }) => {
  const responses: Array<{ path: string; method: string; status: number }> = []
  page.on('response', (response) => {
    if (response.url().includes('/api/')) {
      responses.push({
        path: new URL(response.url()).pathname,
        method: response.request().method(),
        status: response.status(),
      })
    }
  })

  await page.goto('/login')
  await page.getByRole('button', { name: 'Admin', exact: true }).click()
  await page.getByRole('button', { name: 'Sign In' }).click()
  await page.waitForURL(/\/dashboard$/)
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('heading', { name: 'Operations Overview' })).toBeVisible()

  const checks = [
    { path: '/fleet', heading: 'Vessels and ports', endpoints: ['/api/master/vessels', '/api/master/ports'] },
    { path: '/users', heading: 'Staff accounts', endpoints: ['/api/admin/users'] },
    { path: '/audit', heading: 'Change history', endpoints: ['/api/admin/audit-logs'] },
  ]

  for (const check of checks) {
    await page.goto(check.path)
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('heading', { name: check.heading })).toBeVisible()
    for (const endpoint of check.endpoints) {
      const response = responses.find((item) => item.path.endsWith(endpoint) && item.method === 'GET')
      expect(response, `${endpoint} GET should be observed`).toBeDefined()
      expect([200, 403, 500]).toContain(response?.status)
      if (response && response.status >= 400) await expect(page.getByRole('alert')).toBeVisible()
    }
  }

  console.info('Read-only Admin API status:', responses.filter((response) => response.method === 'GET').map(({ path, status }) => `${path}=${status}`).join(', '))
  expect(responses.filter((response) => response.method !== 'GET').map((response) => response.path)).toEqual(['/api/auth/login'])
})
