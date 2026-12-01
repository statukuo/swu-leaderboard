import type { Locator } from '@playwright/test';
import { ADMIN, expect, test } from '../support/fixtures.js';

const SHOTS = process.env.META_SCREENSHOTS_DIR;

async function expectLoaded(image: Locator) {
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
}

test('admin picks META leaders with card images, and the landing page shows them', async ({ pageAs, browser }) => {
  const admin = await pageAs(ADMIN);
  await admin.goto('/admin/meta');
  await expect(admin.getByText('No META leaders yet.')).toBeVisible();

  for (const [search, name] of [
    ['luke faithful', 'Luke Skywalker, Faithful Friend'],
    ['vader dark lord', 'Darth Vader, Dark Lord of the Sith'],
  ] as const) {
    await admin.getByRole('button', { name: 'Add a META leader', exact: true }).click();
    const dialog = admin.getByRole('dialog', { name: 'Add a META leader' });
    await dialog.getByRole('searchbox').fill(search);
    const option = dialog.getByRole('button', { name: new RegExp(`^${name}`) });
    await expectLoaded(option.locator('img'));
    if (SHOTS && search.startsWith('luke')) await admin.screenshot({ path: `${SHOTS}/admin-picker.png` });
    await option.click();
    await expect(dialog).toBeHidden();
  }

  const list = admin.getByRole('list', { name: 'META leaders' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  for (const img of await list.locator('img').all()) await expectLoaded(img);
  if (SHOTS) await admin.screenshot({ path: `${SHOTS}/admin-list.png`, fullPage: true });

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto('/');
  const section = visitor.getByRole('region', { name: 'META leaders' });
  await expect(section.getByRole('listitem')).toHaveCount(2);
  for (const img of await section.locator('img').all()) await expectLoaded(img);
  if (SHOTS) await section.screenshot({ path: `${SHOTS}/landing.png` });
  await visitor.context().close();
});
