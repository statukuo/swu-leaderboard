import type { Page } from '@playwright/test';
import { PASSWORD, createUser, expect, test } from '../support/fixtures.js';

async function openPicker(page: Page, label: string) {
  await page.goto('/matches');
  await page.getByRole('form', { name: 'Report match' }).getByRole('button', { name: label, exact: true }).click();
  return page.getByRole('dialog', { name: label });
}

test.describe('card picker', () => {
  test.beforeEach(async ({ request }) => {
    await createUser(request, { displayName: 'Rey' });
  });

  test('shows real card images and searches the catalog', async ({ pageAs }) => {
    const page = await pageAs({ email: 'rey@example.com', password: PASSWORD });
    const dialog = await openPicker(page, 'Your leader');

    await dialog.getByRole('searchbox').fill('luke faithful');
    const option = dialog.getByRole('button', { name: 'Luke Skywalker, Faithful Friend' });
    const image = option.locator('img');
    await expect(image).toHaveAttribute('src', '/cards/leaders/luke-skywalker-faithful-friend.webp');
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);

    await option.click();
    await expect(dialog).toBeHidden();
    const current = page.getByRole('button', { name: 'Your leader', exact: true });
    await expect(current).toContainText('Luke Skywalker');
    await expect(current).toContainText('Faithful Friend');
  });

  test('closes with Escape and keeps focus on the picker', async ({ pageAs }) => {
    const page = await pageAs({ email: 'rey@example.com', password: PASSWORD });
    const dialog = await openPicker(page, 'Your base');
    await expect(dialog.getByRole('searchbox')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Your base', exact: true })).toBeFocused();
  });

  test.describe('in a Spanish browser', () => {
    test('shows Spanish card names', async ({ browser }) => {
      // pageAs opens contexts without a locale, so this one is built by hand.
      const context = await browser.newContext({ locale: 'es-ES' });
      try {
        const page = await context.newPage();
        await page.goto('/login');
        await page.getByLabel('Email').fill('rey@example.com');
        await page.getByLabel('Password').fill(PASSWORD);
        await page.getByRole('button', { name: 'Log in' }).click();
        await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();

        const dialog = await openPicker(page, 'Your leader');
        await dialog.getByRole('searchbox').fill('luke skywalker sor');
        await expect(dialog.getByRole('button', { name: /^Luke Skywalker, Amigo Leal$/i })).toBeVisible();
      } finally {
        await context.close();
      }
    });
  });
});
