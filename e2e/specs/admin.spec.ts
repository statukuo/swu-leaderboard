import { ADMIN, PASSWORD, acceptNextDialog, createUser, expect, logIn, nav, test } from '../support/fixtures.js';

test.describe('admin users', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page, ADMIN.email, ADMIN.password);
  });

  test('filters users by status', async ({ page, request }) => {
    await createUser(request, { displayName: 'Pending One', status: 'pending' });
    await createUser(request, { displayName: 'Approved One' });
    await createUser(request, { displayName: 'Rejected One', status: 'rejected' });
    await page.goto('/admin');

    const filters = page.getByRole('group', { name: 'Filter by status' });
    await expect(page.getByTestId('user-row-pending.one@example.com')).toBeVisible();
    await expect(page.getByTestId('user-row-approved.one@example.com')).toHaveCount(0);

    await filters.getByRole('button', { name: 'approved' }).click();
    await expect(page.getByTestId('user-row-approved.one@example.com')).toBeVisible();
    await expect(page.getByTestId(`user-row-${ADMIN.email}`)).toBeVisible();

    await filters.getByRole('button', { name: 'rejected' }).click();
    await expect(page.getByTestId('user-row-rejected.one@example.com')).toBeVisible();

    await filters.getByRole('button', { name: 'all' }).click();
    await expect(page.getByRole('row')).toHaveCount(5);
  });

  test('rejects a request', async ({ page, request }) => {
    await createUser(request, { displayName: 'Krennic', status: 'pending' });
    await page.goto('/admin');
    await page.getByTestId('user-row-krennic@example.com').getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByText('No users.')).toBeVisible();

    await page.getByRole('button', { name: 'rejected' }).click();
    await expect(page.getByTestId('user-row-krennic@example.com')).toContainText('rejected');
  });

  test('promotes a player to admin', async ({ page, request, pageAs }) => {
    const finn = await createUser(request, { displayName: 'Finn' });
    await page.goto('/admin');
    await page.getByRole('button', { name: 'approved' }).click();
    await page.getByTestId('user-row-finn@example.com').getByRole('button', { name: 'Edit' }).click();

    const form = page.getByRole('form', { name: 'Edit finn@example.com' });
    await form.getByLabel('Display name').fill('FN-2187');
    await form.getByLabel('Role').selectOption('admin');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('user-row-finn@example.com')).toContainText('FN-2187');
    await expect(page.getByTestId('user-row-finn@example.com')).toContainText('admin');

    const finnPage = await pageAs(finn);
    await expect(nav(finnPage).getByRole('link', { name: 'Admin' })).toBeVisible();
  });

  test('cannot demote, reject or deactivate themselves', async ({ page }) => {
    await page.goto('/admin');
    await page.getByRole('button', { name: 'approved' }).click();
    const row = page.getByTestId(`user-row-${ADMIN.email}`);
    await expect(row.getByRole('button', { name: 'Deactivate' })).toHaveCount(0);
    await row.getByRole('button', { name: 'Edit' }).click();

    const form = page.getByRole('form', { name: `Edit ${ADMIN.email}` });
    await expect(form.getByLabel('Role')).toBeDisabled();
    await expect(form.getByLabel('Status')).toBeDisabled();
  });

  test('deactivates a user, keeping their results and freeing their name', async ({ page, request, pageAs }) => {
    const rey = await createUser(request, { displayName: 'Rey' });
    const tarkin = await createUser(request, { displayName: 'Tarkin' });

    // Rey beats Tarkin.
    const tarkinPage = await pageAs(tarkin);
    const reyPage = await pageAs(rey);
    const report = await reyPage.request.post('/api/matches', {
      data: {
        leaderId: 'luke-skywalker-faithful-friend',
        baseId: 'echo-base',
        opponentId: tarkin.id,
        opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
        opponentBaseId: 'command-center',
        result: 'win',
      },
    });
    const { match } = await report.json();
    expect((await tarkinPage.request.post(`/api/matches/${match.id}/confirm`)).status()).toBe(200);

    await page.goto('/admin');
    await page.getByRole('button', { name: 'approved' }).click();
    const row = page.getByTestId('user-row-tarkin@example.com');

    // Cancelling the dialog keeps the user.
    await row.getByRole('button', { name: 'Deactivate' }).click();
    await expect(row).toBeVisible();

    acceptNextDialog(page);
    await row.getByRole('button', { name: 'Deactivate' }).click();
    await expect(row).toHaveCount(0);

    await page.getByRole('button', { name: 'deactivated' }).click();
    const legacyRow = page.getByTestId('user-row-legacy_tarkin@example.com');
    await expect(legacyRow).toContainText('legacy_Tarkin');
    await expect(legacyRow.getByRole('button')).toHaveCount(0);

    // Tarkin is logged out and cannot log back in.
    await tarkinPage.reload();
    await expect(tarkinPage.getByRole('button', { name: 'Log out' })).toHaveCount(0);
    const login = await page.request.post('/api/auth/login', { data: { email: 'tarkin@example.com', password: PASSWORD } });
    expect(login.status()).toBe(401);

    // Rey keeps the win, and the match is still listed.
    await reyPage.goto('/account');
    await expect(reyPage.getByRole('table', { name: 'My seasons' }).getByRole('row').nth(1)).toContainText('1216');
    await reyPage.goto('/matches');
    await expect(reyPage.getByRole('table', { name: 'My matches' }).getByRole('row').nth(1)).toContainText('legacy_Tarkin');

    // The email and name are free for a new account.
    await reyPage.context().clearCookies();
    await reyPage.goto('/register');
    await reyPage.getByLabel('Email').fill('tarkin@example.com');
    await reyPage.getByLabel('Display name').fill('Tarkin');
    await reyPage.getByLabel('Password').fill(PASSWORD);
    await reyPage.getByRole('button', { name: 'Request account' }).click();
    await expect(reyPage.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  });
});
