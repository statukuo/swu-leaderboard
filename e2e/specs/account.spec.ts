import { PASSWORD, createUser, expect, logIn, logOut, nav, test } from '../support/fixtures.js';

test.describe('account', () => {
  test.beforeEach(async ({ page, request }) => {
    await createUser(request, { displayName: 'Rey', email: 'rey@example.com' });
    await logIn(page, 'rey@example.com', PASSWORD);
    await nav(page).getByRole('link', { name: 'Account' }).click();
    await expect(page.getByRole('heading', { name: 'My account' })).toBeVisible();
  });

  test('shows the player’s rating in the current season', async ({ page }) => {
    const seasons = page.getByRole('table', { name: 'My seasons' });
    await expect(seasons.getByRole('row').nth(1)).toContainText('Season 1');
    await expect(seasons.getByRole('row').nth(1)).toContainText('current');
    // No games yet, so no position (3 confirmed games are needed to be ranked).
    await expect(seasons.getByRole('row').nth(1).getByRole('cell').nth(1)).toHaveText('—');
    await expect(seasons.getByRole('row').nth(1)).toContainText('1200');
  });

  test('changes the display name', async ({ page }) => {
    const profile = page.getByRole('form', { name: 'Profile' });
    await profile.getByLabel('Display name').fill('Rey Skywalker');
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(profile.getByRole('status')).toHaveText('Profile updated');
    await expect(nav(page).getByText('Rey Skywalker')).toBeVisible();
  });

  test('the email cannot be changed', async ({ page }) => {
    const email = page.getByRole('form', { name: 'Profile' }).getByLabel('Email');
    await expect(email).toHaveValue('rey@example.com');
    await expect(email).toBeDisabled();
  });

  test('display names are unique, ignoring case', async ({ page, request }) => {
    await createUser(request, { displayName: 'Kylo' });
    const profile = page.getByRole('form', { name: 'Profile' });
    await profile.getByLabel('Display name').fill('KYLO');
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(profile.getByRole('alert')).toHaveText('This display name is already taken');
    await expect(nav(page).getByText('Rey', { exact: true })).toBeVisible();
  });

  test('changes the password', async ({ page }) => {
    const form = page.getByRole('form', { name: 'Change password' });
    await form.getByLabel('Current password').fill('wrong-password');
    await form.getByLabel('New password').fill('new-password-1');
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(form.getByRole('alert')).toHaveText('Current password is incorrect');

    await form.getByLabel('Current password').fill(PASSWORD);
    await form.getByLabel('New password').fill('new-password-1');
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(form.getByRole('status')).toHaveText('Password changed');

    await logOut(page);
    await logIn(page, 'rey@example.com', 'new-password-1');
  });
});
