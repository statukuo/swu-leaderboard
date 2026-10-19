import { PASSWORD, createUser, expect, logIn, logOut, nav, test } from '../support/fixtures.js';

test.describe('login', () => {
  test('wrong credentials are refused', async ({ page, request }) => {
    await createUser(request, { displayName: 'Rey' });
    await page.goto('/login');
    await page.getByLabel('Email').fill('rey@example.com');
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
    await expect(page.getByRole('button', { name: 'Resend confirmation email' })).toHaveCount(0);
  });

  test('rejected players cannot log in', async ({ page, request }) => {
    await createUser(request, { displayName: 'Saw', status: 'rejected' });
    await page.goto('/login');
    await page.getByLabel('Email').fill('saw@example.com');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Your account request was rejected');
  });

  test('the session survives a reload and ends on log out', async ({ page, request }) => {
    await createUser(request, { displayName: 'Rey' });
    await logIn(page, 'rey@example.com', PASSWORD);
    await expect(nav(page).getByText('Rey')).toBeVisible();

    await page.reload();
    await expect(nav(page).getByText('Rey')).toBeVisible();
    await page.goto('/login');
    await expect(page).toHaveURL('/');

    await page.goto('/account');
    await logOut(page);
    await expect(page).toHaveURL('/');
    await page.goto('/account');
    await expect(page).toHaveURL('/login');
  });

  test('players do not see or reach the admin panel', async ({ page, request }) => {
    await createUser(request, { displayName: 'Rey' });
    await logIn(page, 'rey@example.com', PASSWORD);
    await expect(nav(page).getByRole('link', { name: 'Admin' })).toHaveCount(0);
    await page.goto('/admin');
    await expect(page).toHaveURL('/');
    expect((await page.request.get('/api/admin/users')).status()).toBe(403);
  });
});
