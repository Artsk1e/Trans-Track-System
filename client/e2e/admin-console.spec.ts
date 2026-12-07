import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function startAs(page: import('@playwright/test').Page, role: 'ADMIN' | 'EXECUTIVE' | 'GATE_CLERK') {
  await page.addInitScript((userRole) => {
    localStorage.setItem('auth_token', 'ui-test-token')
    localStorage.setItem('auth_user', JSON.stringify({
      user_id: 'ui-test-user',
      username: 'ui-test',
      first_name: 'UI',
      last_name: 'Test',
      role: userRole,
    }))
  }, role)
  await page.route('**/api/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, count: 0, data: [] }),
  }))
}

async function mockAdminDashboard(page: import('@playwright/test').Page, voyageData = [{
  voyage_id: 7,
  voyage_number: 'VOY-007',
  vessel_name: 'MV North Star',
  voyage_status: 'SCHEDULED',
  remaining_sqft: '900.00',
  remaining_rooms: 8,
}]) {
  await page.route('**/executive/summary', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: [{
      voyage_number: 'VOY-007',
      vessel_name: 'MV North Star',
      total_bookings: '8',
      total_revenue: '1500.00',
      total_deck_usage: '80.00',
      voyage_status: 'SCHEDULED',
    }] }),
  }))
  await page.route('**/gate/waybills', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: [
      { waybill_id: 'WB-1', current_status: 'BOOKED' },
      { waybill_id: 'WB-2', current_status: 'BOOKED' },
      { waybill_id: 'WB-3', current_status: 'EN_ROUTE' },
      { waybill_id: 'WB-4', current_status: 'GATE_CHECKED_IN' },
      { waybill_id: 'WB-5', current_status: 'STAGED' },
      { waybill_id: 'WB-6', current_status: 'LOADED' },
      { waybill_id: 'WB-7', current_status: 'IN_TRANSIT' },
      { waybill_id: 'WB-8', current_status: 'DELIVERED' },
    ] }),
  }))
  await page.route('**/master/voyages', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: voyageData }),
  }))
  await page.route('**/admin/audit-logs*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: [{
      audit_id: 41,
      table_name: 'waybills',
      operation: 'UPDATE',
      record_id: 'WB-7',
      changed_by: 'gate_clerk',
      changed_at: '2026-12-06T08:30:00.000Z',
      old_data: { current_status_id: 5 },
      new_data: { current_status_id: 6 },
    }] }),
  }))
}

test.describe('role-aware command center navigation', () => {
  test('Admin sees management and operational navigation', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await page.goto('/dashboard')

    const navigation = page.getByRole('navigation', { name: 'Navigation menu' })
    for (const label of ['Dashboard', 'Fleet Registry', 'User Management', 'Audit Logs', 'Waybills', 'Deck Allocation']) {
      await expect(navigation.getByRole('button', { name: label })).toBeVisible()
    }
  })

  test('Executive sees analytics but cannot open Admin management pages', async ({ page }) => {
    await startAs(page, 'EXECUTIVE')
    await page.goto('/dashboard')

    const navigation = page.getByRole('navigation', { name: 'Navigation menu' })
    await expect(navigation.getByRole('button', { name: 'Dashboard' })).toBeVisible()
    for (const label of ['Fleet Registry', 'User Management', 'Audit Logs']) {
      await expect(navigation.getByRole('button', { name: label })).toHaveCount(0)
    }

    await page.goto('/users')
    await expect(page).toHaveURL(/\/dashboard$/)
  })

  test('Gate Clerk sees operational navigation and cannot open the dashboard', async ({ page }) => {
    await startAs(page, 'GATE_CLERK')
    await page.goto('/waybills')

    const navigation = page.getByRole('navigation', { name: 'Navigation menu' })
    await expect(navigation.getByRole('button', { name: 'Waybills' })).toBeVisible()
    await expect(navigation.getByRole('button', { name: 'Deck Allocation' })).toBeVisible()
    await expect(navigation.getByRole('button', { name: 'User Management' })).toHaveCount(0)

    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/waybills$/)
  })
})

async function mockFleet(page: import('@playwright/test').Page) {
  const vessels = [{
    vessel_id: 1,
    vessel_name: 'MV North Star',
    vessel_type: 'RORO',
    capacity: 50,
    total_deck_sqft: 24000,
    total_cabin_rooms: 60,
    status: 'ACTIVE',
    is_active: true,
  }]
  const ports = [{ port_id: 1, port_code: 'ILG', port_name: 'Iligan Port', city: 'Iligan City', province: 'Lanao del Norte' }]

  await page.route('**/master/vessels**', async (route) => {
    if (route.request().method() === 'POST') {
      const created = { vessel_id: 2, ...route.request().postDataJSON(), status: 'ACTIVE', is_active: true }
      vessels.push(created)
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: created }) })
    }
    if (route.request().method() === 'PATCH') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: vessels[0] }) })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: vessels }) })
  })
  await page.route('**/master/ports**', async (route) => {
    if (route.request().method() === 'POST') {
      const created = { port_id: 2, ...route.request().postDataJSON() }
      ports.push(created)
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: created }) })
    }
    if (route.request().method() === 'PATCH') {
      const updated = { ...ports[0], ...route.request().postDataJSON() }
      ports[0] = updated
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: updated }) })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: ports }) })
  })
}

async function mockUserManagement(page: import('@playwright/test').Page) {
  const users = [{ user_id: 1, username: 'admin', first_name: 'Branch', last_name: 'Admin', role: 'ADMIN' }]
  await page.route('**/admin/users', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, count: users.length, data: users }),
  }))
  await page.route('**/auth/register', async (route) => {
    const body = route.request().postDataJSON()
    const created = { user_id: 2, username: body.username, first_name: body.first_name, last_name: body.last_name, role: body.role }
    users.push(created)
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: created }) })
  })
}

async function mockAuditLogs(page: import('@playwright/test').Page) {
  await page.route('**/admin/audit-logs*', (route) => {
    const table = new URL(route.request().url()).searchParams.get('table')
    const logs = [
      { audit_id: 1, table_name: 'waybills', operation: 'UPDATE', record_id: 'WB-1', changed_by: 'gate_clerk', changed_at: '2026-12-06T08:30:00.000Z', old_data: { waybill_id: 'WB-1', current_status_id: 1, password_hash: 'HASH_SECRET', public_tracking_code: 'TRACK_SECRET' }, new_data: { waybill_id: 'WB-1', current_status_id: 5, temp_gps_token: 'GPS_SECRET' } },
      { audit_id: 2, table_name: 'users', operation: 'INSERT', record_id: '7', changed_by: null, changed_at: '2026-12-05T07:00:00.000Z', old_data: null, new_data: { username: 'new_staff' } },
    ].filter((log) => !table || log.table_name === table)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, count: logs.length, data: logs }) })
  })
}

test.describe('Fleet Registry', () => {
  test('shows vessel and port data with management actions and no delete action', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockFleet(page)
    await page.goto('/fleet')

    await expect(page.getByRole('heading', { name: 'Fleet Registry' }).first()).toBeVisible()
    await expect(page.getByText('MV North Star')).toBeVisible()
    await expect(page.getByText('24,000 sqft')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add vessel' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit status for vessel MV North Star' })).toBeVisible()
    await page.getByRole('button', { name: 'Ports', exact: true }).click()
    await expect(page.getByText('Iligan Port')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add port' })).toBeVisible()
    await expect(page.getByRole('button', { name: /delete/i })).toHaveCount(0)
  })

  test('creates a vessel through the existing API and refreshes the list', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockFleet(page)
    await page.goto('/fleet')
    await page.getByRole('button', { name: 'Add vessel' }).click()
    await page.getByLabel('Vessel name').fill('MV Cedar')
    await page.getByLabel('Vessel type').selectOption('CARGO_ONLY')
    await page.getByLabel('Passenger capacity').fill('70')
    await page.getByLabel('Deck capacity (sqft)').fill('12000')
    await page.getByLabel('Cabin rooms').fill('0')
    await page.getByRole('button', { name: 'Save vessel' }).click()

    await expect(page.getByText('MV Cedar')).toBeVisible()
  })

  test('blocks invalid vessel input before issuing a write', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockFleet(page)
    let postCount = 0
    await page.route('**/master/vessels', async (route) => {
      if (route.request().method() === 'POST') postCount += 1
      await route.fallback()
    })
    await page.goto('/fleet')
    await page.getByRole('button', { name: 'Add vessel' }).click()
    await page.getByRole('button', { name: 'Save vessel' }).click()

    await expect(page.getByLabel('Vessel name')).toHaveJSProperty('validity.valid', false)
    expect(postCount).toBe(0)
  })

  test('updates a port and reports a load failure with a retry action', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockFleet(page)
    await page.goto('/fleet')
    await page.getByRole('button', { name: 'Ports', exact: true }).click()
    await page.getByRole('button', { name: 'Edit port ILG' }).click()
    await page.getByLabel('Port name').fill('Iligan Main Port')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Iligan Main Port')).toBeVisible()

    await page.getByRole('button', { name: 'Vessels', exact: true }).click()
    await page.route('**/master/vessels**', (route) => route.fulfill({ status: 503, body: 'Unavailable' }))
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('Could not load vessel data')
  })
})

test.describe('User Management', () => {
  test('shows an account load error and recovers when retried', async ({ page }) => {
    await startAs(page, 'ADMIN')
    let attempts = 0
    await page.route('**/admin/users', (route) => {
      attempts += 1
      return route.fulfill({
        status: attempts === 1 ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(attempts === 1 ? { success: false } : { success: true, data: [{ user_id: 1, username: 'admin', first_name: 'Branch', last_name: 'Admin', role: 'ADMIN' }] }),
      })
    })
    await page.goto('/users')
    await expect(page.getByRole('alert')).toContainText('Could not load staff accounts')
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText('admin', { exact: true })).toBeVisible()
  })

  test('keeps registration errors inline', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockUserManagement(page)
    await page.route('**/auth/register', (route) => route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, error: 'Username is already taken.' }),
    }))
    await page.goto('/users')
    await page.getByRole('button', { name: 'Add staff' }).click()
    await page.getByLabel('Username').fill('admin')
    await page.getByLabel('Password').fill('safe-test-password')
    await page.getByLabel('First name').fill('Branch')
    await page.getByLabel('Last name').fill('Admin')
    await page.getByLabel('Role', { exact: true }).selectOption('GATE_CLERK')
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByRole('alert')).toContainText('Username is already taken.')
  })

  test('lists accounts, creates a staff account, and refreshes the list without showing secrets', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockUserManagement(page)
    await page.goto('/users')

    await expect(page.getByText('admin', { exact: true })).toBeVisible()
    await expect(page.getByText('HASH_SECRET')).toHaveCount(0)
    await page.getByRole('button', { name: 'Add staff' }).click()
    await page.getByLabel('Username').fill('clerk_two')
    await page.getByLabel('Password').fill('safe-test-password')
    await page.getByLabel('First name').fill('Mara')
    await page.getByLabel('Last name').fill('Santos')
    await page.getByLabel('Role', { exact: true }).selectOption('GATE_CLERK')
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page.getByText('clerk_two', { exact: true })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('Account created')
  })
})

test.describe('Audit Logs', () => {
  test('shows actor and change details while redacting sensitive values', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockAuditLogs(page)
    await page.goto('/audit')

    await expect(page.getByText('gate_clerk', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: /view details for WB-1/i }).click()
    await expect(page.getByRole('region', { name: 'Change details for WB-1' }).locator('pre').first()).toContainText('current_status_id')
    await expect(page.getByText('HASH_SECRET')).toHaveCount(0)
    await expect(page.getByText('TRACK_SECRET')).toHaveCount(0)
    await expect(page.getByText('GPS_SECRET')).toHaveCount(0)
  })

  test('filters the loaded audit records and gives a retry on API failure', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockAuditLogs(page)
    await page.goto('/audit')
    await page.getByLabel('Table', { exact: true }).selectOption('users')

    await expect(page.getByText('users', { exact: true })).toBeVisible()
    await expect(page.getByText('7', { exact: true })).toBeVisible()
    await expect(page.getByText('WB-1')).toHaveCount(0)

    await page.route('**/admin/audit-logs*', (route) => route.fulfill({ status: 503, body: 'Unavailable' }))
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('Could not load audit logs')
    await expect(page.getByRole('button', { name: 'Retry audit logs' })).toBeVisible()
  })
})

test.describe('Admin dashboard operational overview', () => {
  test('shows lifecycle distribution, accurate KPI totals, capacity, and recent activity', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockAdminDashboard(page)
    await page.goto('/dashboard')

    await expect(page.getByText('Total Shipments').locator('..').getByText('8', { exact: true })).toBeVisible()
    await expect(page.getByText('Booked Revenue').locator('..').getByText('PHP 1,500', { exact: true })).toBeVisible()
    await expect(page.getByRole('img', { name: /shipment status distribution/i })).toBeVisible()
    for (const stage of ['Booked', 'En route', 'At gate/yard', 'Loaded/in transit', 'Delivered']) {
      await expect(page.getByText(stage, { exact: true })).toBeVisible()
    }
    await expect(page.getByText('900.00 sqft')).toBeVisible()
    await expect(page.getByText('Recent Waybill Activity')).toBeVisible()
    await expect(page.getByText('gate_clerk')).toBeVisible()
  })

  test('labels missing capacity as unavailable rather than used cargo', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockAdminDashboard(page, [{
      voyage_id: 7,
      voyage_number: 'VOY-007',
      vessel_name: 'MV North Star',
      voyage_status: 'SCHEDULED',
    }])
    await page.goto('/dashboard')

    await expect(page.getByText('Capacity unavailable')).toBeVisible()
    await expect(page.getByText('80.00 sqft remaining')).toHaveCount(0)
  })

  test('shows a recoverable state when shipment status data fails', async ({ page }) => {
    await startAs(page, 'ADMIN')
    await mockAdminDashboard(page)
    await page.route('**/gate/waybills', (route) => route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, error: 'Unavailable' }),
    }))
    await page.goto('/dashboard')

    await expect(page.getByRole('alert')).toContainText('Shipment status is temporarily unavailable')
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  })
})

test('shows useful empty states across Admin registries and logs', async ({ page }) => {
  await startAs(page, 'ADMIN')
  for (const endpoint of ['**/master/vessels**', '**/master/ports**', '**/admin/users', '**/admin/audit-logs*']) {
    await page.route(endpoint, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, count: 0, data: [] }) }))
  }

  await page.goto('/fleet')
  await expect(page.getByText(/No vessels in the registry yet/)).toBeVisible()
  await page.getByRole('button', { name: 'Ports', exact: true }).click()
  await expect(page.getByText(/No ports in the registry yet/)).toBeVisible()
  await page.goto('/users')
  await expect(page.getByText(/No staff accounts yet/)).toBeVisible()
  await page.goto('/audit')
  await expect(page.getByText(/No audit activity has been recorded yet/)).toBeVisible()
})

test('does not present placeholder notifications as real shipment alerts', async ({ page }) => {
  await startAs(page, 'ADMIN')
  await mockAdminDashboard(page)
  await page.goto('/dashboard')
  await page.getByRole('button', { name: 'Notifications' }).click()

  await expect(page.getByRole('dialog', { name: 'Notifications' })).toContainText('No notifications yet.')
  await expect(page.getByText('WB-2026-002')).toHaveCount(0)
})

test('announces the loading state while voyage capacity is pending', async ({ page }) => {
  await startAs(page, 'ADMIN')
  await mockAdminDashboard(page)
  let releaseRequest: (() => void) | undefined
  const pendingRequest = new Promise<void>((resolve) => { releaseRequest = resolve })
  await page.route('**/master/voyages**', async (route) => {
    await pendingRequest
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [{ voyage_id: 7, voyage_number: 'VOY-007', vessel_name: 'MV North Star', voyage_status: 'SCHEDULED', remaining_sqft: '900.00' }] }) })
  })
  await page.goto('/dashboard')
  try {
    await expect(page.getByRole('status', { name: 'Loading voyage capacity' })).toBeVisible()
  } finally {
    releaseRequest?.()
  }
  await expect(page.getByText('900.00 sqft')).toBeVisible()
})

test('Admin screens reflow at target sizes and capture review screenshots', async ({ page }) => {
  await startAs(page, 'ADMIN')
  await mockAdminDashboard(page)
  await mockFleet(page)
  await mockUserManagement(page)
  await mockAuditLogs(page)

  const viewports = [
    { width: 390, height: 844, label: '390x844' },
    { width: 768, height: 1024, label: '768x1024' },
    { width: 1440, height: 900, label: '1440x900' },
  ]
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'Operations Overview' })).toBeVisible()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(viewport.width)
    await page.screenshot({ path: `ui-evidence/admin-command-center/dashboard-${viewport.label}.png`, fullPage: true })

    if (viewport.width === 1440) {
      for (const path of ['/fleet', '/users', '/audit']) {
        await page.goto(path)
        const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
        expect(pageWidth).toBeLessThanOrEqual(viewport.width)
        await page.screenshot({ path: `ui-evidence/admin-command-center/${path.slice(1)}-${viewport.label}.png`, fullPage: true })
      }
    }
  }
})

test('Admin screens pass automated accessibility checks on desktop', async ({ page }) => {
  await startAs(page, 'ADMIN')
  await mockAdminDashboard(page)
  await mockFleet(page)
  await mockUserManagement(page)
  await mockAuditLogs(page)

  for (const path of ['/dashboard', '/fleet', '/users', '/audit']) {
    await page.goto(path)
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations, `${path} accessibility violations`).toEqual([])
  }
})
