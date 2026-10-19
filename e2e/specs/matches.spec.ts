import type { Page } from '@playwright/test';
import { ADMIN, acceptNextDialog, createUser, expect, nav, pickCard, test, type TestUser } from '../support/fixtures.js';

type Result = 'Win' | 'Lose' | 'Draw';

async function reportMatch(page: Page, opponent: string, result: Result): Promise<void> {
  await page.goto('/matches');
  const form = page.getByRole('form', { name: 'Report match' });
  await pickCard(form, 'Your leader', 'Luke Skywalker, Faithful Friend');
  await pickCard(form, 'Your base', 'Echo Base', 'echo base sor');
  await form.getByRole('combobox', { name: 'Opponent', exact: true }).selectOption({ label: opponent });
  await pickCard(form, "Opponent's leader", 'Darth Vader, Dark Lord of the Sith');
  await pickCard(form, "Opponent's base", 'Command Center');
  // Each invisible radio covers its whole option in the switch, so it is what a click lands on.
  await form.getByRole('group', { name: 'Result' }).getByRole('radio', { name: result, exact: true }).check();
  await form.getByRole('button', { name: 'Report match' }).click();
  await expect(form.getByRole('status')).toContainText(`It counts once ${opponent} confirms it, or automatically on`);
}

function myMatches(page: Page) {
  return page.getByRole('table', { name: 'My matches' });
}

async function seasonRow(page: Page) {
  await page.goto('/account');
  return page.getByRole('table', { name: 'My seasons' }).getByRole('row').nth(1);
}

test.describe('matches', () => {
  let rey: TestUser;
  let kylo: TestUser;

  test.beforeEach(async ({ request }) => {
    rey = await createUser(request, { displayName: 'Rey' });
    kylo = await createUser(request, { displayName: 'Kylo' });
  });

  test('a reported match counts once the opponent confirms it', async ({ pageAs }) => {
    const reyPage = await pageAs(rey);
    await reportMatch(reyPage, 'Kylo', 'Win');

    const row = myMatches(reyPage).getByRole('row').nth(1);
    await expect(row).toContainText('Win');
    await expect(row).toContainText('Awaiting confirmation');
    // The points are shown already, but do not count yet.
    await expect(row).toContainText('1200 → 1216 (+16)');
    await expect(await seasonRow(reyPage)).toContainText('1200');
    await reyPage.goto('/matches');

    // Kylo sees it in the notifications and confirms.
    const kyloPage = await pageAs(kylo);
    const bell = kyloPage.getByRole('link', { name: 'Notifications (1)' });
    await expect(bell).toBeVisible();
    await bell.click();
    const card = kyloPage.getByRole('article', { name: 'Rey reported a match against you' });
    await expect(card).toContainText('Rey won');
    await expect(card).toContainText('Luke Skywalker, Faithful Friend · Echo Base');
    await expect(card).toContainText('Rey 1200 → 1216 (+16) · Kylo 1200 → 1184 (-16)');
    await expect(card).toContainText('Confirms automatically');
    await card.getByRole('button', { name: 'Confirm' }).click();
    await expect(kyloPage.getByText('Nothing to do right now.')).toBeVisible();
    await expect(kyloPage.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();

    await kyloPage.goto('/matches');
    const kyloRow = myMatches(kyloPage).getByRole('row').nth(1);
    await expect(kyloRow).toContainText('Loss');
    await expect(kyloRow).toContainText('1200 → 1184 (-16)');

    await reyPage.reload();
    await expect(myMatches(reyPage).getByRole('row').nth(1)).toContainText('1200 → 1216 (+16)');
    await expect(await seasonRow(reyPage)).toContainText('1216');
    await expect(await seasonRow(reyPage)).toContainText('1 / 0 / 0');
  });

  test('a disputed match waits for an admin, who can accept it', async ({ pageAs }) => {
    const reyPage = await pageAs(rey);
    await reportMatch(reyPage, 'Kylo', 'Draw');

    const kyloPage = await pageAs(kylo);
    await kyloPage.goto('/notifications');
    await kyloPage.getByRole('article', { name: 'Rey reported a match against you' }).getByRole('button', { name: 'Report' }).click();
    await expect(kyloPage.getByText('Nothing to do right now.')).toBeVisible();

    await reyPage.reload();
    await expect(myMatches(reyPage).getByRole('row').nth(1)).toContainText('Disputed');

    const adminPage = await pageAs(ADMIN);
    await adminPage.getByRole('link', { name: 'Notifications (1)' }).click();
    const card = adminPage.getByRole('article', { name: 'Kylo reported a problem with a match reported by Rey' });
    await expect(card).toContainText('Rey and Kylo drew');
    await card.getByRole('button', { name: 'Accept result' }).click();
    await expect(adminPage.getByText('Nothing to do right now.')).toBeVisible();

    await reyPage.reload();
    const row = myMatches(reyPage).getByRole('row').nth(1);
    await expect(row).toContainText('Draw');
    await expect(row).not.toContainText('Disputed');
    await expect(row).toContainText('1200 → 1200 (+0)');
  });

  test('an admin can discard a disputed match from the admin panel', async ({ pageAs }) => {
    const reyPage = await pageAs(rey);
    await reportMatch(reyPage, 'Kylo', 'Win');
    const kyloPage = await pageAs(kylo);
    await kyloPage.goto('/notifications');
    await kyloPage.getByRole('button', { name: 'Report' }).click();
    await expect(kyloPage.getByText('Nothing to do right now.')).toBeVisible();

    const adminPage = await pageAs(ADMIN);
    await adminPage.goto('/admin/matches');
    const row = adminPage.getByRole('table', { name: 'Season matches' }).getByRole('row').nth(1);
    await expect(row).toContainText('Disputed');
    await row.getByRole('button', { name: 'Discard match' }).click();
    await expect(row).toContainText('Discarded');
    await expect(adminPage.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();

    await expect(await seasonRow(reyPage)).toContainText('1200');
  });

  test('an admin can void a confirmed match, giving the points back', async ({ pageAs }) => {
    const kyloPage = await pageAs(kylo);
    await reportMatch(kyloPage, 'Rey', 'Win');
    const reyPage = await pageAs(rey);
    await reyPage.goto('/notifications');
    await reyPage.getByRole('button', { name: 'Confirm' }).click();
    await expect(reyPage.getByText('Nothing to do right now.')).toBeVisible();
    await expect(await seasonRow(reyPage)).toContainText('1184');

    const adminPage = await pageAs(ADMIN);
    await adminPage.goto('/admin/matches');
    const row = adminPage.getByRole('table', { name: 'Season matches' }).getByRole('row').nth(1);
    await expect(row).toContainText('Kylo won');
    acceptNextDialog(adminPage);
    await row.getByRole('button', { name: 'Void' }).click();
    await expect(row).toContainText('Voided');
    await expect(row.getByRole('button', { name: 'Void' })).toHaveCount(0);

    const reyStanding = await seasonRow(reyPage);
    await expect(reyStanding).toContainText('1200');
    await expect(reyStanding).toContainText('0 / 0 / 0');
  });

  test('an admin can correct a confirmed match, which recalculates the ratings', async ({ pageAs }) => {
    const reyPage = await pageAs(rey);
    await reportMatch(reyPage, 'Kylo', 'Win');
    const kyloPage = await pageAs(kylo);
    await kyloPage.goto('/notifications');
    await kyloPage.getByRole('button', { name: 'Confirm' }).click();
    await expect(kyloPage.getByText('Nothing to do right now.')).toBeVisible();

    const adminPage = await pageAs(ADMIN);
    await adminPage.goto('/admin/matches');
    await adminPage.getByRole('table', { name: 'Season matches' }).getByRole('row').nth(1).getByRole('button', { name: 'Edit' }).click();
    const form = adminPage.getByRole('form', { name: 'Edit match Rey vs Kylo' });
    await form.getByLabel('Result').selectOption({ label: 'Kylo won' });
    await pickCard(form, "Kylo's base", 'Tarkintown');
    await form.getByRole('button', { name: 'Save changes' }).click();
    await expect(form).toHaveCount(0);

    const row = adminPage.getByRole('table', { name: 'Season matches' }).getByRole('row').nth(1);
    await expect(row).toContainText('Kylo won');
    await expect(row).toContainText('Tarkintown');

    await expect(await seasonRow(reyPage)).toContainText('1184');
    await expect(await seasonRow(reyPage)).toContainText('0 / 1 / 0');
  });

  test('playing the same opponent again and again is worth fewer points', async ({ pageAs }) => {
    const reyPage = await pageAs(rey);
    const kyloPage = await pageAs(kylo);
    for (let i = 0; i < 4; i++) {
      await reportMatch(reyPage, 'Kylo', 'Draw');
      await kyloPage.goto('/notifications');
      await kyloPage.getByRole('button', { name: 'Confirm' }).click();
      await expect(kyloPage.getByText('Nothing to do right now.')).toBeVisible();
    }

    await reyPage.goto('/matches');
    const newest = myMatches(reyPage).getByRole('row').nth(1);
    await expect(newest).toContainText('Rematch (game 4 recently): points ×80%');
    await expect(myMatches(reyPage).getByRole('row').nth(4)).not.toContainText('Rematch');
  });

  test('starting a new season expires matches still waiting for confirmation', async ({ pageAs }) => {
    const reyPage = await pageAs(rey);
    await reportMatch(reyPage, 'Kylo', 'Win');

    const adminPage = await pageAs(ADMIN);
    await adminPage.goto('/admin/seasons');
    acceptNextDialog(adminPage);
    await adminPage.getByRole('form', { name: 'Start new season' }).getByRole('button', { name: 'Start new season' }).click();
    await expect(adminPage.getByRole('table', { name: 'Standings of Season 2' })).toBeVisible();

    const kyloPage = await pageAs(kylo);
    await kyloPage.goto('/notifications');
    await expect(kyloPage.getByText('Nothing to do right now.')).toBeVisible();

    await reyPage.goto('/matches');
    await expect(reyPage.getByText('No matches yet.')).toBeVisible();
  });
});
