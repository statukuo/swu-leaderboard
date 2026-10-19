import { createUser, expect, logIn, test } from '../support/fixtures.js';

test.describe('leaderboard', () => {
  test('visitors see the ranked players, players see their own row highlighted', async ({ page, request, pageAs }) => {
    const rey = await createUser(request, { displayName: 'Rey' });
    const kylo = await createUser(request, { displayName: 'Kylo' });
    await createUser(request, { displayName: 'Finn' });
    await createUser(request, { displayName: 'Waiting', status: 'pending' });

    // Rey beats Kylo three times: both reach the 3 games needed to be ranked.
    const reyPage = await pageAs(rey);
    const kyloPage = await pageAs(kylo);
    for (let i = 0; i < 3; i++) {
      const report = await reyPage.request.post('/api/matches', {
        data: {
          leaderId: 'luke-skywalker-faithful-friend',
          baseId: 'echo-base',
          opponentId: kylo.id,
          opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
          opponentBaseId: 'command-center',
          result: 'win',
        },
      });
      expect((await kyloPage.request.post(`/api/matches/${(await report.json()).match.id}/confirm`)).status()).toBe(200);
    }

    // Logged out.
    await page.goto('/');
    const board = page.getByRole('table', { name: 'Leaderboard of Season 1' });
    await expect(board.getByRole('row')).toHaveCount(3);
    await expect(board.getByRole('row').nth(1)).toHaveAttribute('data-testid', 'leaderboard-Rey');
    await expect(board.getByTestId('leaderboard-Rey')).toContainText('3 / 0 / 0');
    await expect(board.getByTestId('leaderboard-Kylo')).toContainText('0 / 3 / 0');
    await expect(board.locator('[aria-current]')).toHaveCount(0);

    // Players without enough games are listed below, not ranked; pending sign-ups nowhere.
    const onTheWay = page.getByRole('region', { name: 'On the way' });
    await expect(onTheWay.getByRole('button', { name: /^Finn, rating 1200, 0 of 3 games$/ })).toBeVisible();
    await expect(board.getByTestId('leaderboard-Finn')).toHaveCount(0);
    await expect(page.getByText('Waiting')).toHaveCount(0);
    await onTheWay.getByRole('button', { name: /^Finn/ }).click();
    await expect(page.getByRole('dialog', { name: 'Finn' })).toContainText('3 more confirmed games to appear on the leaderboard.');
    await page.keyboard.press('Escape');

    // Logged in.
    await logIn(page, kylo.email, kylo.password);
    await expect(page.getByTestId('leaderboard-Kylo')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('leaderboard-Rey')).not.toHaveAttribute('aria-current');
  });

  test('the most played leaders are public', async ({ page, request, pageAs }) => {
    const rey = await createUser(request, { displayName: 'Rey' });
    const kylo = await createUser(request, { displayName: 'Kylo' });
    const reyPage = await pageAs(rey);
    const kyloPage = await pageAs(kylo);
    for (const leaderId of ['luke-skywalker-faithful-friend', 'luke-skywalker-faithful-friend', 'boba-fett-collecting-the-bounty']) {
      const res = await reyPage.request.post('/api/matches', {
        data: {
          leaderId,
          baseId: 'echo-base',
          opponentId: kylo.id,
          opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
          opponentBaseId: 'command-center',
          result: 'win',
        },
      });
      expect((await kyloPage.request.post(`/api/matches/${(await res.json()).match.id}/confirm`)).status()).toBe(200);
    }

    await page.goto('/');
    const table = page.getByRole('table', { name: 'Most played leaders in Season 1' });
    const rows = table.getByRole('row');
    await expect(rows.nth(1)).toHaveAttribute('data-testid', 'popular-leader-darth-vader-dark-lord-of-the-sith');
    await expect(rows.nth(1)).toContainText('0%');
    await expect(table.getByTestId('popular-leader-luke-skywalker-faithful-friend')).toContainText('100%');
    await expect(table.getByTestId('popular-leader-boba-fett-collecting-the-bounty')).toContainText('1 / 0 / 0');
  });
});
