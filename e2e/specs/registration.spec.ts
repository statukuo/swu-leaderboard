import { ADMIN, PASSWORD, createUser, emailsTo, expect, logIn, logOut, nav, test, verificationLink } from '../support/fixtures.js';

test.describe('registration', () => {
  test('a new player registers, confirms their email, gets approved and logs in', async ({ page, request }) => {
    const email = 'jyn@example.com';

    // Register.
    await page.goto('/register');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Display name').fill('Jyn Erso');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Request account' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText(`We sent a confirmation link to ${email}`);

    // Logging in before confirming asks for the email, and can resend the link.
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toContainText('Please confirm your email address first');
    await page.getByRole('button', { name: 'Resend confirmation email' }).click();
    await expect(page.getByRole('status')).toHaveText('A new confirmation link is on its way.');
    expect(await emailsTo(request, email)).toHaveLength(2);

    // Confirm with the latest link.
    await page.goto(await verificationLink(request, email));
    await expect(page.getByRole('status')).toContainText('Your email is confirmed. An admin will review your account');

    // Still waiting for an admin.
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Your account is pending approval by an admin');

    // The admin approves the request.
    await logIn(page, ADMIN.email, ADMIN.password);
    await nav(page).getByRole('link', { name: 'Admin' }).click();
    const row = page.getByTestId(`user-row-${email}`);
    await expect(row).toContainText('Jyn Erso');
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('No users.')).toBeVisible();
    await logOut(page);

    const approval = (await emailsTo(request, email)).at(-1);
    expect(approval?.subject).toBe('Your SWU Leaderboard account was approved');

    // Now the player can log in.
    await logIn(page, email, PASSWORD);
    await expect(nav(page).getByText('Jyn Erso')).toBeVisible();
    await expect(page.getByTestId('home').getByRole('heading', { name: 'Leaderboard' })).toBeVisible();
    await expect(page.getByTestId('leaderboard-Jyn Erso')).toHaveAttribute('aria-current', 'true');
  });

  test('an email that is already registered is refused', async ({ page, request }) => {
    await createUser(request, { displayName: 'Rey', email: 'rey@example.com' });
    await page.goto('/register');
    await page.getByLabel('Email').fill('REY@example.com');
    await page.getByLabel('Display name').fill('Another Rey');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Request account' }).click();
    await expect(page.getByRole('alert')).toHaveText('Email already in use');
  });

  test('a display name that is already taken is refused', async ({ page, request }) => {
    await createUser(request, { displayName: 'Rey' });
    await page.goto('/register');
    await page.getByLabel('Email').fill('another.rey@example.com');
    await page.getByLabel('Display name').fill('rey');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Request account' }).click();
    await expect(page.getByRole('alert')).toHaveText('This display name is already taken');
  });

  test('a confirmation link only works once', async ({ page, request }) => {
    await page.goto('/register');
    await page.getByLabel('Email').fill('cassian@example.com');
    await page.getByLabel('Display name').fill('Cassian');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Request account' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

    const link = await verificationLink(request, 'cassian@example.com');
    await page.goto(link);
    await expect(page.getByRole('status')).toContainText('Your email is confirmed');
    await page.goto(link);
    await expect(page.getByRole('alert')).toHaveText('This verification link is invalid or has expired');
    await expect(page.getByRole('link', { name: 'log in', exact: true })).toBeVisible();
  });

  test('the admin cannot approve someone who has not confirmed their email', async ({ page, request }) => {
    await createUser(request, { displayName: 'Bodhi', status: 'pending', emailVerified: false });
    await logIn(page, ADMIN.email, ADMIN.password);
    await page.goto('/admin');
    const row = page.getByTestId('user-row-bodhi@example.com');
    await expect(row).toContainText('email not confirmed');
    await expect(row.getByRole('button', { name: 'Approve' })).toBeDisabled();
  });
});
