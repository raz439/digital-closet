import { expect, test } from '@playwright/test';

// Fails if the app crashes in the browser (for example a blank white screen),
// even when the server still sends the page. Requests to other sites (fonts,
// weather) are blocked, so the test never depends on outside services.
test('the app draws the login, Pieces, Looks and Settings screens without errors', async ({
  page,
}) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );

  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`Uncaught error: ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    // Blocked outside requests log this; it is expected here.
    if (message.type() === 'error' && !text.startsWith('Failed to load resource')) {
      errors.push(`Console error: ${text}`);
    }
  });

  // No backend runs here: answer the login check with a made-up user, an
  // empty closet, no saved looks and an empty calendar.
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: { id: 'test-user', email: 'test@example.com', full_name: null, is_superuser: false },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My Pieces' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a Piece' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Looks' })).toBeVisible();

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('test@example.com');
  await expect(page.getByRole('button', { name: 'Export' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('the login screen explains a wrong password and a server that is down', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  // What the backend answers for a wrong password.
  await page.route('**/api/v1/login/access-token', (route) =>
    route.fulfill({
      status: 400,
      json: { error: { code: 'bad_request', message: 'Incorrect email or password', fields: {} } },
    }),
  );
  await page.goto('/');
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Wrong email or password.')).toBeVisible();

  // What the Vite proxy answers when the backend is not running.
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 500, body: '' }));
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('The server is not available right now.')).toBeVisible();

  // A server that is down does not log the user out.
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('armoire_access_token'))).toBe(
    'test-token',
  );
});
