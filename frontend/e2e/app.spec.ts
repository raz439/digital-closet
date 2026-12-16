import { expect, test } from '@playwright/test';

// Fails if the app crashes in the browser (for example a blank white screen),
// even when the server still sends the page. Requests to other sites (fonts,
// weather) are blocked, so the test never depends on outside services.
test('the app draws the Pieces and Looks screens without errors', async ({ page }) => {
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

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'My Pieces' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a Piece' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Looks' })).toBeVisible();

  expect(errors).toEqual([]);
});
