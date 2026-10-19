import type { Page } from '@playwright/test';
import { ADMIN, acceptNextDialog, createUser, expect, logIn, test, type TestUser } from '../support/fixtures.js';

/** The standings season picker. Its label wraps the select, so the label text includes the options. */
function seasonPicker(page: Page) {
  return page.locator('.seasons__picker select');
}

test.describe('seasons', () => {
  let rey: TestUser;

  test.beforeEach(async ({ page, request }) => {
    rey = await createUser(request, { displayName: 'Rey' });
    await logIn(page, ADMIN.email, ADMIN.password);
    await page.goto('/admin');
    await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Seasons' }).click();
    await expect(page).toHaveURL('/admin/seasons');
  });

  test('shows the current season and its standings', async ({ page }) => {
    await expect(page.getByText('Season 1', { exact: true })).toBeVisible();
    const standings = page.getByRole('table', { name: 'Standings of Season 1' });
    await expect(standings.getByTestId('standing-Rey')).toContainText('1200');
    await expect(standings.getByTestId('standing-Admin')).toContainText('1200');
  });

  test('ratings cannot be edited by hand', async ({ page }) => {
    await expect(page.getByTestId('standing-Rey').getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await expect(page.getByText(/Ratings are recalculated from the confirmed matches/)).toBeVisible();
  });

  test('renames the current season', async ({ page }) => {
    const form = page.getByRole('form', { name: 'Rename season' });
    await form.getByLabel('Season name').fill('Spark Cup');
    await form.getByRole('button', { name: 'Rename' }).click();
    await expect(page.getByText('Spark Cup', { exact: true })).toBeVisible();
    await expect(seasonPicker(page).locator('option').first()).toHaveText('Spark Cup (current)');
    await expect(form.getByRole('button', { name: 'Rename' })).toBeDisabled();
  });

  test('starts a new season, keeping the old one as read-only history', async ({ page, pageAs }) => {
    // Rey beats the admin, so there is a rating to reset.
    const reyPage = await pageAs(rey);
    const report = await reyPage.request.post('/api/matches', {
      data: {
        leaderId: 'luke-skywalker-faithful-friend',
        baseId: 'echo-base',
        opponentId: (await (await page.request.get('/api/auth/me')).json()).user.id,
        opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
        opponentBaseId: 'command-center',
        result: 'win',
      },
    });
    const { match } = await report.json();
    expect((await page.request.post(`/api/matches/${match.id}/confirm`)).status()).toBe(200);
    await page.reload();
    await expect(page.getByTestId('standing-Rey')).toContainText('1216');

    const form = page.getByRole('form', { name: 'Start new season' });
    await form.getByLabel('Name').fill('Season Two');
    await form.getByLabel('Starting rating').fill('1000');

    // Cancelling the confirmation keeps the current season.
    await form.getByRole('button', { name: 'Start new season' }).click();
    await expect(page.getByRole('table', { name: 'Standings of Season 1' })).toBeVisible();

    acceptNextDialog(page);
    await form.getByRole('button', { name: 'Start new season' }).click();
    const current = page.getByRole('table', { name: 'Standings of Season Two' });
    await expect(current.getByTestId('standing-Rey')).toContainText('1000');

    // The active season comes first, then older ones.
    await seasonPicker(page).selectOption({ index: 1 });
    const old = page.getByRole('table', { name: 'Standings of Season 1' });
    await expect(old.getByTestId('standing-Rey')).toContainText('1216');
  });
});
