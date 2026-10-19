import { test as base, expect, type APIRequestContext, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ADMIN, PASSWORD } from './constants.js';

export { expect, ADMIN, PASSWORD };

export interface TestUser {
  id: string;
  email: string;
  displayName: string;
  password: string;
}

interface SentEmail {
  to: string;
  subject: string;
  text: string;
}

type Credentials = { email: string; password: string };

export const test = base.extend<{ resetApp: void; pageAs: (user: Credentials) => Promise<Page> }>({
  /** Every test starts from an empty app: just the admin and an active "Season 1". */
  resetApp: [
    async ({ request }, use) => {
      expect((await request.post('/__e2e/reset')).status()).toBe(204);
      await use();
    },
    { auto: true },
  ],

  /** A page in its own browser context (own cookies), logged in as `user`. Closed after the test. */
  pageAs: async ({ browser }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (user) => {
      const context = await browser.newContext();
      contexts.push(context);
      const page = await context.newPage();
      await logIn(page, user.email, user.password);
      return page;
    });
    await Promise.all(contexts.map((c) => c.close()));
  },
});

export async function emailsTo(request: APIRequestContext, to: string): Promise<SentEmail[]> {
  const res = await request.get(`/__e2e/emails?to=${encodeURIComponent(to)}`);
  return ((await res.json()) as { emails: SentEmail[] }).emails;
}

/** The path of the confirmation link in the latest verification email to `to`. */
export async function verificationLink(request: APIRequestContext, to: string): Promise<string> {
  const email = (await emailsTo(request, to)).filter((e) => e.subject.startsWith('Confirm your email')).at(-1);
  const link = email?.text.match(/https?:\/\/\S+\/verify-email\?token=\S+/)?.[0];
  if (!link) throw new Error(`No verification email to ${to}`);
  return new URL(link).pathname + new URL(link).search;
}

/** Creates an approved, verified player straight in the database. */
export async function createUser(
  request: APIRequestContext,
  input: Partial<Omit<TestUser, 'id'>> & { role?: 'player' | 'admin'; status?: 'pending' | 'approved' | 'rejected'; emailVerified?: boolean } & { displayName: string },
): Promise<TestUser> {
  const user = {
    email: `${input.displayName.toLowerCase().replace(/\W+/g, '.')}@example.com`,
    password: PASSWORD,
    ...input,
  };
  const res = await request.post('/__e2e/users', { data: user });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return { id, email: user.email, displayName: user.displayName, password: user.password };
}

export async function logIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  // The bell is in the header bar on every screen size (Log out moves into the menu on phones).
  await expect(page.getByRole('link', { name: /^Notifications/ }).first()).toBeVisible();
}

export async function logOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Create account' }).first()).toBeVisible();
}

/** Accepts the next window.confirm (Playwright dismisses dialogs by default). */
export function acceptNextDialog(page: Page): void {
  page.once('dialog', (dialog) => void dialog.accept());
}

export function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

/**
 * Picks a card in a CardPicker: opens the picker labelled `label`, searches for `search` and clicks the card
 * whose name starts with `cardName`.
 */
export async function pickCard(
  scope: Page | Locator,
  label: string,
  cardName: string,
  search = cardName.replace(/,/g, ''),
): Promise<void> {
  const page = 'page' in scope ? scope.page() : scope;
  await scope.getByRole('button', { name: label, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: label });
  await dialog.getByRole('searchbox').fill(search);
  const escaped = cardName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await dialog.getByRole('button', { name: new RegExp(`^${escaped}(,|$)`) }).click();
  await expect(dialog).toBeHidden();
}
