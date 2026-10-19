import type { Page } from '@playwright/test';
import { createUser, expect, test, type TestUser } from '../support/fixtures.js';

const LEADERS = [
  'luke-skywalker-faithful-friend',
  'boba-fett-collecting-the-bounty',
  'director-krennic-aspiring-to-authority',
  'emperor-palpatine-galactic-ruler',
  'hera-syndulla-spectre-two',
];

/** Reports a match through the API and has the opponent confirm it. */
async function play(reporter: Page, opponentPage: Page, opponent: TestUser, leaderId: string, result: 'win' | 'loss') {
  const res = await reporter.request.post('/api/matches', {
    data: {
      leaderId,
      baseId: 'echo-base',
      opponentId: opponent.id,
      opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
      opponentBaseId: 'command-center',
      result,
    },
  });
  expect(res.status()).toBe(201);
  const { match } = await res.json();
  expect((await opponentPage.request.post(`/api/matches/${match.id}/confirm`)).status()).toBe(200);
}

test.describe('leader variety', () => {
  test('playing many leaders earns badges and fills the player’s leader table', async ({ page, request, pageAs }) => {
    const rey = await createUser(request, { displayName: 'Rey' });
    const kylo = await createUser(request, { displayName: 'Kylo' });
    const reyPage = await pageAs(rey);
    const kyloPage = await pageAs(kylo);
    for (const [i, leaderId] of LEADERS.entries()) await play(reyPage, kyloPage, kylo, leaderId, i < 3 ? 'win' : 'loss');

    // Public leaderboard: badges and the number of leaders.
    await page.goto('/');
    const reyRow = page.getByTestId('leaderboard-Rey');
    await expect(reyRow.getByText('Explorer')).toBeVisible();
    await expect(reyRow.getByText('Versatile')).toBeVisible();
    await expect(reyRow.getByRole('cell').nth(4)).toHaveText('5');
    await expect(page.getByTestId('leaderboard-Kylo').locator('.badge')).toHaveCount(0);

    // Account page: one row per leader.
    await reyPage.goto('/account');
    const table = reyPage.getByRole('table', { name: 'My leaders' });
    await expect(table.getByRole('row')).toHaveCount(LEADERS.length + 1);
    await expect(table.getByRole('row', { name: /Luke Skywalker, Faithful Friend/ })).toContainText('1 / 0 / 0');

    // Kylo, a Vader specialist by now, shows his experience edge on his next report.
    const res = await kyloPage.request.post('/api/matches', {
      data: {
        leaderId: 'darth-vader-dark-lord-of-the-sith',
        baseId: 'command-center',
        opponentId: rey.id,
        opponentLeaderId: 'chewbacca-walking-carpet',
        opponentBaseId: 'echo-base',
        result: 'win',
      },
    });
    expect(res.status()).toBe(201);
    await kyloPage.goto('/matches');
    await expect(kyloPage.getByRole('table', { name: 'My matches' }).getByRole('row').nth(1)).toContainText(
      'Leader experience: +24 vs +0',
    );
  });
});
