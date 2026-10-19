import { devices, type Page } from '@playwright/test';
import { createUser, expect, test, type TestUser } from '../support/fixtures.js';

// defaultBrowserType cannot be set per file; the project already runs Chromium.
const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
test.use(pixel7);

async function rivalry(pageAs: (u: TestUser) => Promise<Page>, rey: TestUser, kylo: TestUser) {
  const reyPage = await pageAs(rey);
  const kyloPage = await pageAs(kylo);
  // Three games: enough for both to be ranked.
  for (let i = 0; i < 3; i++) {
    const res = await reyPage.request.post('/api/matches', {
      data: {
        leaderId: 'luke-skywalker-faithful-friend',
        baseId: 'echo-base',
        opponentId: kylo.id,
        opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
        opponentBaseId: 'command-center',
        result: 'win',
      },
    });
    const { match } = await res.json();
    expect((await kyloPage.request.post(`/api/matches/${match.id}/confirm`)).status()).toBe(200);
  }
}

test.describe('on a phone', () => {
  test('the navigation lives in a slide-in menu', async ({ page }) => {
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(toggle).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log in' })).not.toBeInViewport();

    await toggle.click();
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('button', { name: 'Close menu' })).toBeFocused();
    await expect(nav.getByRole('link', { name: 'Log in' })).toBeInViewport();

    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();

    await toggle.click();
    await nav.getByRole('link', { name: 'Log in' }).click();
    await expect(page).toHaveURL('/login');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('tapping a player or a leader opens their stats', async ({ page, request, pageAs }) => {
    const rey = await createUser(request, { displayName: 'Rey' });
    const kylo = await createUser(request, { displayName: 'Kylo' });
    await rivalry(pageAs, rey, kylo);

    await page.goto('/');
    await page.getByRole('button', { name: 'Rey', exact: true }).click();
    const player = page.getByRole('dialog', { name: 'Rey' });
    await expect(player).toContainText('100%');
    await expect(player.getByText('Played').locator('xpath=following-sibling::dd')).toHaveText('3');
    await player.getByRole('button', { name: 'Close' }).click();
    await expect(player).toBeHidden();

    await page.getByRole('button', { name: 'Darth Vader' }).click();
    const leader = page.getByRole('dialog', { name: 'Darth Vader' });
    await expect(leader).toContainText('Dark Lord of the Sith');
    await expect(leader.locator('img')).toHaveAttribute('src', '/cards/leaders/darth-vader-dark-lord-of-the-sith.webp');
    // Escape closes it too.
    await page.keyboard.press('Escape');
    await expect(leader).toBeHidden();
  });
});
