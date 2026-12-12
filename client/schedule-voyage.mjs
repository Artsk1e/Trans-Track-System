import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  
  await page.goto('http://localhost:5173/login');
  await page.getByRole('button', { name: /admin/i }).first().click();
  await page.waitForTimeout(2000);
  
  console.log('NAVIGATING TO FLEET REGISTRY...');
  await page.goto('http://localhost:5173/fleet?tab=voyages');
  await page.waitForTimeout(2000);
  
  console.log('OPENING SCHEDULE VOYAGE MODAL...');
  await page.getByRole('button', { name: 'Schedule voyage' }).first().click();
  await page.waitForTimeout(1000);
  
  // Fill the form for the return leg
  const vesselSelect = page.getByLabel('Vessel');
  await vesselSelect.selectOption({ label: 'DEMO Cargo Vessel 3' });
  
  await page.getByLabel('Voyage number').fill('VOY-RETURN-001');
  
  // Origin: Iligan Port (ILG)
  const originSelect = page.getByLabel('Origin Port');
  const originOptions = await originSelect.evaluate(sel => Array.from(sel.options).map(o => ({ value: o.value, text: o.text })));
  const iliganOpt = originOptions.find(o => o.text.includes('Iligan'));
  if (iliganOpt) await originSelect.selectOption(iliganOpt.value);
  
  // Destination: Cagayan de Oro Port (CGY)
  const destSelect = page.getByLabel('Destination Port');
  const destOptions = await destSelect.evaluate(sel => Array.from(sel.options).map(o => ({ value: o.value, text: o.text })));
  const cgyOpt = destOptions.find(o => o.text.includes('Cagayan'));
  if (cgyOpt) await destSelect.selectOption(cgyOpt.value);
  
  // Dates: Next week
  await page.getByLabel('Scheduled Departure').fill('2026-12-25T08:00');
  await page.getByLabel('Estimated Arrival').fill('2026-12-25T20:00');
  
  console.log('SUBMITTING VOYAGE...');
  await page.locator('form').getByRole('button', { name: 'Schedule voyage' }).click();
  await page.waitForTimeout(2000);
  
  console.log('VERIFYING VOYAGE IN TABLE...');
  const voyageRow = page.getByText('VOY-RETURN-001');
  console.log('Voyage created visibility:', await voyageRow.isVisible());
  
  await page.screenshot({ path: '/tmp/opencode/new-voyage.png' });
  
  console.log('NAVIGATING TO DECK ALLOCATION TO VERIFY SPACE...');
  await page.goto('http://localhost:5173/deck-allocation');
  await page.waitForTimeout(2000);
  
  // Select DEMO Cargo Vessel 3
  await page.getByLabel('Select Vessel').selectOption({ label: 'DEMO Cargo Vessel 3' });
  await page.waitForTimeout(2000);
  
  console.log('DECK ALLOCATION STATUS FOR NEW VOYAGE:');
  const voyageText = await page.getByText(/VOY-RETURN-001/).textContent();
  const capacityText = await page.getByText(/30,000 sq.ft/).first().textContent();
  const usedText = await page.getByText(/0% Used/).first().textContent();
  
  console.log('Voyage shown:', voyageText);
  console.log('Capacity:', capacityText);
  console.log('Utilization:', usedText);
  
  await page.screenshot({ path: '/tmp/opencode/deck-allocation-new.png' });
  
  await browser.close();
})();
