import { ADMIN, PASSWORD, acceptNextDialog, createUser, emailsTo, expect, logIn, logOut, nav, test, verificationLink } from '../support/fixtures.js';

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
    await expect(page.getByRole('status')).toContainText(`If ${email} has an account waiting for confirmation`);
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
    // No games yet: listed under "On the way", with how many she still needs.
    const mine = page.getByRole('region', { name: 'On the way' }).getByRole('button', { name: /^Jyn Erso,/ });
    await expect(mine).toContainText('3 more games');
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
    await expect(page.getByRole('heading', { name: 'Get a new link' })).toBeVisible();
  });

  test('the admin cannot approve someone who has not confirmed their email', async ({ page, request }) => {
    await createUser(request, { displayName: 'Bodhi', status: 'pending', emailVerified: false });
    await logIn(page, ADMIN.email, ADMIN.password);
    await page.goto('/admin');
    const row = page.getByTestId('user-row-bodhi@example.com');
    await expect(row).toContainText('email not confirmed');
    await expect(row.getByRole('button', { name: 'Approve' })).toBeDisabled();
  });

  test('anyone can ask for a new confirmation link from the login page', async ({ page, request }) => {
    await page.goto('/register');
    await page.getByLabel('Email').fill('bodhi@example.com');
    await page.getByLabel('Display name').fill('Bodhi');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Request account' }).click();
    await expect(page.getByRole('heading', { name: "Didn't get the email?" })).toBeVisible();

    await page.goto('/login');
    await page.getByRole('button', { name: "Didn't get the confirmation email?" }).click();
    const form = page.getByRole('form', { name: 'Resend confirmation email' });
    await form.getByLabel('Email').fill('bodhi@example.com');
    await form.getByRole('button', { name: 'Send me a new link' }).click();
    await expect(form.getByRole('status')).toContainText('If bodhi@example.com has an account');
    expect(await emailsTo(request, 'bodhi@example.com')).toHaveLength(2);

    // The newest link works.
    await page.goto(await verificationLink(request, 'bodhi@example.com'));
    await expect(page.getByRole('status')).toContainText('Your email is confirmed');
  });

  test('an admin can resend the link or confirm the email by hand', async ({ page, request }) => {
    await createUser(request, { displayName: 'Saw', status: 'pending', emailVerified: false });
    await logIn(page, ADMIN.email, ADMIN.password);
    await page.goto('/admin');
    const row = page.getByTestId('user-row-saw@example.com');

    await row.getByRole('button', { name: 'Resend email' }).click();
    await expect(page.getByRole('status')).toHaveText('A new confirmation link was sent to saw@example.com.');
    expect(await emailsTo(request, 'saw@example.com')).toHaveLength(1);

    acceptNextDialog(page);
    await row.getByRole('button', { name: 'Mark confirmed' }).click();
    await expect(row).not.toContainText('email not confirmed');
    await expect(row.getByRole('button', { name: 'Mark confirmed' })).toHaveCount(0);
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('No users.')).toBeVisible();

    await logOut(page);
    await logIn(page, 'saw@example.com', PASSWORD);
  });
});
