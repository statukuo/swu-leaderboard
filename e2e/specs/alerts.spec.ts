import { ADMIN, createUser, expect, nav, test } from '../support/fixtures.js';

test.describe('suspicious activity alerts', () => {
  test('a burst of reports alerts the admins, who can review and dismiss it', async ({ request, pageAs }) => {
    const rey = await createUser(request, { displayName: 'Rey' });
    const kylo = await createUser(request, { displayName: 'Kylo' });

    // Four reports within the hour (the default threshold).
    const reyPage = await pageAs(rey);
    for (let i = 0; i < 4; i++) {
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
      expect(res.status()).toBe(201);
    }

    // Players are not told.
    await reyPage.goto('/notifications');
    await expect(reyPage.getByText('Nothing to do right now.')).toBeVisible();

    // The admin sees it in the notifications.
    const adminPage = await pageAs(ADMIN);
    await adminPage.getByRole('link', { name: 'Notifications (1)' }).click();
    const card = adminPage.getByRole('article', { name: 'Rey reported 4 matches within an hour' });
    await expect(card).toContainText('made-up results');

    // And in Admin → Alerts, where it can be dismissed.
    await adminPage.goto('/admin');
    await adminPage.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Alerts' }).click();
    const alert = adminPage.getByRole('article', { name: 'Rey reported 4 matches within an hour' });
    await alert.getByRole('button', { name: 'Dismiss' }).click();
    await expect(adminPage.getByText('No open alerts.')).toBeVisible();
    await expect(adminPage.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();

    await adminPage.getByRole('group', { name: 'Filter alerts' }).getByRole('button', { name: 'dismissed' }).click();
    await expect(adminPage.getByRole('article', { name: 'Rey reported 4 matches within an hour' })).toContainText(
      `by ${ADMIN.displayName}`,
    );
  });

  test('players cannot reach the alerts', async ({ request, pageAs }) => {
    const rey = await createUser(request, { displayName: 'Rey' });
    const page = await pageAs(rey);
    await page.goto('/admin/alerts');
    await expect(page).toHaveURL('/');
    expect((await page.request.get('/api/admin/alerts')).status()).toBe(403);
  });
});
