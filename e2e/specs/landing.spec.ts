import { expect, test } from '../support/fixtures.js';

test.describe('landing', () => {
  test('visitors are invited to create an account', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Climb the leaderboard' })).toBeVisible();

    await page.getByRole('main').getByRole('link', { name: 'Create account' }).click();
    await expect(page).toHaveURL('/register');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  });

  test('protected pages send visitors to log in', async ({ page }) => {
    for (const path of ['/account', '/matches', '/notifications', '/admin']) {
      await page.goto(path);
      await expect(page).toHaveURL('/login');
    }
  });

  test('unknown pages show a not found page', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await page.getByRole('link', { name: 'Back home' }).click();
    await expect(page).toHaveURL('/');
  });

  test('the API health check reports ok', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});
