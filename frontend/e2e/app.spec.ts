import { expect, test, type Locator } from '@playwright/test';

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
  // empty closet, no saved looks, an empty calendar and no drafts to review.
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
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

  await page.getByRole('button', { name: 'Stylist', exact: true }).click();
  await expect(page.getByText('Add a pair of shoes')).toBeVisible();

  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Looks' })).toBeVisible();

  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await expect(page.getByText('test@example.com')).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeHidden();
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

test('sign-up asks which clothes the user wears and sends the answer', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  let sent: unknown;
  await page.route('**/api/v1/users/signup', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 500, body: '' });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByLabel('Password').fill('test-password');
  const submit = page.locator('button[type="submit"]');
  await expect(submit).toBeDisabled();
  await page.getByText('Both', { exact: true }).click();
  await submit.click();
  await expect.poll(() => sent).toMatchObject({ wears: 'both' });
});

test("a user who wears men's clothes sees the men's categories and types", async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: 'mens',
        is_superuser: false,
      },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  await page.addInitScript(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.goto('/');

  const types = async (category: string) => {
    await page.getByRole('button', { name: category, exact: true }).click();
    await page.getByRole('button', { name: 'Filter by type' }).click();
    // Reading the options does not wait for the list to open.
    await expect(page.getByRole('option').first()).toBeVisible();
    const names = await page.getByRole('option').allInnerTexts();
    await page.keyboard.press('Escape');
    return names;
  };
  expect(await types('Overalls')).toEqual(['Any Type', 'Overall', 'Other']);
  expect(await types('Bags')).toEqual([
    'Any Type',
    'Shoulder / Crossbody Bag',
    'Backpack',
    'Other',
  ]);
  const accessories = await types('Accessories');
  expect(accessories).toContain('Tie / Bow Tie');
  expect(accessories).not.toContain('Hair Accessories');
});

test('a photo becomes pieces to review, which are added or rejected', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  const values = {
    category: 'tops',
    type: 'T-Shirt',
    colors: ['white'],
    styles: ['casual'],
    seasons: ['summer'],
    details: { pattern: 'solid' },
  };
  const names: Record<string, string> = { 'draft-1': 'White tee', 'draft-2': 'Lamp shade' };
  let waiting: string[] = [];
  const draft = (id: string) => ({
    id,
    values: { ...values, name: names[id] },
    warnings: [],
    image_url: null,
    image_urls: [],
    image_number: 0,
    can_make_image: false,
    created_at: '2026-12-24T10:00:00Z',
  });

  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar', 'style-photos']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  let finishUpload = () => {};
  const uploadFinished = new Promise<void>((resolve) => (finishUpload = resolve));
  await page.route('**/api/v1/photo-uploads/', async (route) => {
    await uploadFinished;
    await route.fulfill({ status: 202, json: { upload_id: 'upload-1', job_id: 'job-1' } });
  });
  let checks = 0;
  await page.route('**/api/v1/jobs/job-1', (route) => {
    checks += 1;
    const ready = checks > 1;
    if (ready) waiting = ['draft-1', 'draft-2'];
    return route.fulfill({
      json: {
        id: 'job-1',
        status: ready ? 'ready_for_review' : 'processing',
        error: null,
        draft_ids: waiting,
      },
    });
  });
  await page.route('**/api/v1/drafts/**', (route) => {
    const [id, action] = new URL(route.request().url()).pathname.split('/').slice(4);
    if (!id) return route.fulfill({ json: { data: waiting.map(draft), count: waiting.length } });
    if (route.request().method() === 'PATCH') {
      names[id] = (route.request().postDataJSON() as { name: string }).name;
      return route.fulfill({ json: draft(id) });
    }
    waiting = waiting.filter((other) => other !== id);
    if (action === 'reject') return route.fulfill({ json: draft(id) });
    return route.fulfill({
      json: {
        ...values,
        id: `item-of-${id}`,
        name: names[id],
        favorite: false,
        brand: null,
        notes: null,
        created_at: '2026-12-24T10:01:00Z',
        image_urls: {},
      },
    });
  });

  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();
  await page.getByRole('button', { name: 'Add Piece' }).click();
  await page.getByLabel('Photo to upload').setInputFiles({
    name: 'outfit.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('a photo'),
  });

  // The window closes by itself, and the photo is followed on every screen and
  // after a reload.
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Uploading your photo')).toBeVisible();
  finishUpload();
  await expect(page.getByText('Finding pieces in your photo')).toBeVisible();
  // Reload only once the app has saved the uploaded photo.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('armoire_photo_jobs')))
    .toContain('job-1');
  await page.reload();
  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await page.getByRole('button', { name: '2 new pieces are ready' }).click();

  await page.getByRole('button', { name: 'Edit White tee' }).click();
  await page.getByPlaceholder('e.g., White Linen Blouse').fill('Linen tee');
  await page.getByRole('button', { name: 'Save' }).click();

  const lamp = page.getByRole('article', { name: 'Lamp shade' });
  await lamp.getByRole('button', { name: 'Reject' }).click();
  await lamp.getByRole('button', { name: 'Reject for good?' }).click();
  await expect(lamp).toBeHidden();

  const tee = page.getByRole('article', { name: 'Linen tee' });
  await tee.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(tee).toBeHidden();

  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('status')).toBeEmpty();
  await page.getByRole('button', { name: 'Pieces', exact: true }).click();
  await expect(page.getByText(/^1 piece/)).toBeVisible();
  await expect(page.getByText('Linen tee')).toBeVisible();

  // One piece can still be added without the pipeline.
  await page.getByRole('button', { name: 'Add Piece' }).click();
  await page.getByRole('button', { name: 'Add one piece by hand' }).click();
  await expect(page.getByText('Upload your piece')).toBeVisible();
});

test('another image can be made of a piece, and the user chooses one', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar', 'style-photos']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  const images = ['first', 'second'].map(
    (name) => `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" id="${name}"/>`,
  );
  const draft = {
    id: 'draft-1',
    values: { name: 'Striped cardigan', category: 'knitwear', type: 'Cardigan' },
    warnings: [],
    image_url: images[0],
    image_urls: images.slice(0, 1),
    image_number: 0,
    can_make_image: true,
    created_at: '2026-12-24T10:00:00Z',
  };
  const choose = (number: number) =>
    Object.assign(draft, { image_number: number, image_url: images[number] });
  let asked = 0;
  let finishImage = () => {};
  const imageFinished = new Promise<void>((resolve) => (finishImage = resolve));
  await page.route('**/api/v1/drafts/**', async (route) => {
    const request = route.request();
    if (request.url().endsWith('/images')) {
      asked += 1;
      if (asked === 1) {
        const message = 'The image could not be made. Try again';
        return route.fulfill({
          status: 503,
          json: { error: { code: 'error', message, fields: {} } },
        });
      }
      await imageFinished;
      Object.assign(draft, { image_urls: images, can_make_image: false });
      choose(1);
    } else if (request.method() === 'PUT') {
      choose((request.postDataJSON() as { number: number }).number);
    } else {
      return route.fulfill({ json: { data: [draft], count: 1 } });
    }
    return route.fulfill({ json: draft });
  });
  await page.addInitScript(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.goto('/');

  const review = page.getByRole('button', { name: 'A new piece is ready' });
  await review.click();
  const card = page.getByRole('article', { name: 'Striped cardigan' });
  const make = card.getByRole('button', { name: 'Make another image' });
  await make.click();
  await expect(card.getByText('The image could not be made. Try again')).toBeVisible();

  // Closing the window does not stop it, and the piece waits until the image is there.
  await make.click();
  await expect(card.getByText('Making another image')).toBeVisible();
  await expect(card.getByText('The image could not be made')).toBeHidden();
  await page.getByRole('button', { name: 'Close' }).click();
  await review.click();
  await expect(card.getByText('Making another image')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  finishImage();
  await expect(card.getByAltText('Striped cardigan')).toHaveAttribute('src', images[1]);
  await expect(card.getByText('No more images for this piece')).toBeVisible();

  const first = card.getByRole('button', { name: 'Image 1' });
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByAltText('Striped cardigan')).toHaveAttribute('src', images[0]);
  await expect(card.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
});

test('undo takes back changes in the look builder', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  const item = {
    id: 'item-1',
    name: 'White tee',
    category: 'tops',
    type: 'T-Shirt',
    colors: ['white'],
    styles: ['casual'],
    seasons: ['summer'],
    details: {},
    favorite: false,
    brand: null,
    notes: null,
    created_at: '2026-12-24T10:00:00Z',
    image_urls: {},
  };
  await page.route('**/api/v1/items/**', (route) =>
    route.fulfill({ json: { data: [item], count: 1 } }),
  );
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();
  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await page.getByRole('button', { name: 'Create a Look' }).click();

  const undo = page.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeDisabled();
  await page.getByRole('button', { name: 'White tee' }).first().click();

  const piece = page.getByRole('button', { name: 'Move White tee', exact: true });
  const start = (await piece.boundingBox())!;
  const dragBy = async (handle: Locator, distance: number) => {
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + distance, box.y + distance, { steps: 5 });
    await page.mouse.up();
  };

  await dragBy(piece, 120);
  const moved = (await piece.boundingBox())!;
  expect(moved.x).not.toBeCloseTo(start.x, 0);
  await dragBy(page.getByRole('button', { name: 'Resize White tee' }).last(), 40);
  expect((await piece.boundingBox())!.width).not.toBeCloseTo(moved.width, 0);

  // Each drag is one step back, and the first step was adding the piece.
  await undo.click();
  expect((await piece.boundingBox())!.width).toBeCloseTo(moved.width, 0);
  // Ctrl+Z does the same, except while typing in a text field.
  await page.getByPlaceholder('e.g. Autumn Sunday').focus();
  await page.keyboard.press('Control+KeyZ');
  expect((await piece.boundingBox())!.x).toBeCloseTo(moved.x, 0);
  await page.getByPlaceholder('e.g. Autumn Sunday').blur();
  await page.keyboard.press('Control+KeyZ');
  await expect.poll(async () => (await piece.boundingBox())!.x).toBeCloseTo(start.x, 0);
  await undo.click();
  await expect(piece).toBeHidden();
  await expect(undo).toBeDisabled();
});

test('the screens fit a small phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();

  const account = page.getByRole('button', { name: 'Account', exact: true });
  for (const screen of ['Pieces', 'Stylist', 'Looks', 'Settings']) {
    if (screen === 'Settings') await account.click();
    await page.getByRole('button', { name: screen, exact: true }).click();
    await expect(account).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    if (screen === 'Looks') {
      await page.getByRole('button', { name: 'My Style' }).click();
      await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    }
  }

  await account.click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('the closet can be sorted', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  // The backend answers newest first.
  const items = ['Coat 2', 'Blouse', 'Coat 1'].map((name, index) => ({
    id: `item-${index}`,
    name,
    category: 'tops',
    type: 'T-Shirt',
    colors: ['white'],
    styles: ['casual'],
    seasons: ['summer'],
    details: {},
    favorite: false,
    brand: null,
    notes: null,
    created_at: `2026-12-2${5 - index}T10:00:00Z`,
    image_urls: {},
  }));
  await page.route('**/api/v1/items/**', (route) =>
    route.fulfill({ json: { data: items, count: items.length } }),
  );
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();

  const names = page.getByText(/^(Coat \d|Blouse)$/);
  await expect(names).toHaveText(['Coat 2', 'Blouse', 'Coat 1']);
  await page.getByRole('button', { name: 'Sort pieces' }).click();
  await page.getByRole('option', { name: 'Oldest First' }).click();
  await expect(names).toHaveText(['Coat 1', 'Blouse', 'Coat 2']);
  await page.getByRole('button', { name: 'Sort pieces' }).click();
  await page.getByRole('option', { name: 'Name A–Z' }).click();
  await expect(names).toHaveText(['Blouse', 'Coat 1', 'Coat 2']);
});

test('an archived piece leaves the closet and can be restored', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  const item = {
    id: 'item-1',
    name: 'White tee',
    category: 'tops',
    type: 'T-Shirt',
    colors: ['white'],
    styles: ['casual'],
    seasons: ['summer'],
    details: {},
    favorite: false,
    archived: false,
    brand: null,
    notes: null,
    created_at: '2026-12-24T10:00:00Z',
    image_urls: {
      cutout: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    },
  };
  const look = {
    id: 'look-1',
    name: 'Summer look',
    occasion: 'casual',
    season: 'summer',
    created_at: '2026-12-24T10:00:00Z',
    items: [
      {
        clothing_item_id: 'item-1',
        position: 0,
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotation: 0,
        z_index: 0,
      },
    ],
  };
  for (const [path, data] of Object.entries({ outfits: [look], calendar: [], drafts: [] })) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data, count: data.length } }),
    );
  }
  await page.route('**/api/v1/items/**', (route) => {
    if (route.request().method() !== 'PATCH') {
      return route.fulfill({ json: { data: [item], count: 1 } });
    }
    Object.assign(item, route.request().postDataJSON());
    return route.fulfill({ json: item });
  });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();

  await page.getByRole('button', { name: 'Delete White tee' }).click();
  await page.getByRole('button', { name: 'Move to archive' }).click();
  await expect(page.getByText('White tee')).toBeHidden();

  // The look keeps the piece, but a new look does not offer it.
  await page.reload();
  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await expect(page.getByAltText('White tee')).toBeVisible();
  await page.getByRole('button', { name: 'New Look' }).click();
  await expect(page.getByText('Tap to select')).toBeVisible();
  await expect(page.getByText('White tee')).toBeHidden();
  await page.reload();

  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: 'Restore White tee' }).click();
  await expect(page.getByText('Nothing in the archive')).toBeVisible();
  await page.getByRole('button', { name: 'Pieces', exact: true }).click();
  await expect(page.getByText('White tee')).toBeVisible();
});

test('an admin follows a photo through its steps', async ({ page }) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  let isAdmin = false;
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: isAdmin,
      },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  const picture = (name: string) =>
    `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" id="${name}"/>`;
  const photo = {
    id: 'photo-1',
    owner: 'Dana',
    created_at: '2026-12-28T10:00:00Z',
    status: 'ready_for_review',
    attempts: 2,
    error: null,
    photo_url: picture('photo'),
    garments: [
      {
        name: 'Red tee',
        category: 'tops',
        type: 'T-Shirt',
        colors: ['red'],
        warnings: ['The details could not be detected'],
        image_url: picture('catalog'),
        review_state: 'approved',
      },
    ],
    failed_steps: ['read_details'],
    interrupted: [1],
    ai_calls: 4,
    seconds: 84,
    cost_usd: 0.036,
  };
  const step = (name: string, start: number, values: object) => ({
    attempt: 2,
    garment: 0,
    name,
    model: name,
    prompt: null,
    answer: null,
    input_urls: [],
    output_urls: [],
    error: null,
    started_at: new Date(Date.parse(photo.created_at) + start * 1000).toISOString(),
    seconds: 20,
    cost_usd: null,
    another_image: false,
    ...values,
  });
  const steps = [
    // The first try was cut off after this step.
    step('find_person', -9, { attempt: 1, garment: null, input_urls: [picture('photo')] }),
    step('find_person', 0, { garment: null, input_urls: [picture('photo')], seconds: 2 }),
    step('find_listed_garments', 2, {
      garment: null,
      model: 'sam-3',
      prompt: 'red tee\nthin belt\nblue jeans',
      answer: '{"found": 2, "scores": {"red tee": [0.9], "thin belt": [], "blue jeans": [0.8]}}',
      input_urls: [picture('part')],
      output_urls: [picture('marked-tee'), picture('marked-jeans')],
      seconds: 2,
    }),
    step('cut_out_garments', 4, {
      garment: null,
      model: null,
      input_urls: [picture('photo')],
      output_urls: [picture('cutout')],
      answer: '[{"category": "tops"}]',
      seconds: 40,
    }),
    step('make_catalog_image', 44, {
      model: 'maker/seedream-5-5',
      prompt: 'Draw this shirt',
      input_urls: [picture('cutout')],
      output_urls: [picture('catalog')],
      cost_usd: 0.036,
    }),
    step('read_details', 64, { input_urls: [picture('catalog')], error: 'TimeoutError: busy' }),
    // The user asked for two more images the next day.
    ...[86400, 86500].map((start) =>
      step('make_catalog_image', start, { another_image: true, cost_usd: 0.036 }),
    ),
  ];
  const fine = {
    ...photo,
    id: 'photo-2',
    owner: 'Noa',
    failed_steps: [],
    attempts: 1,
    interrupted: [],
    garments: photo.garments.map((garment) => ({ ...garment, review_state: 'rejected' })),
  };
  await page.route('**/api/v1/admin/users', (route) =>
    route.fulfill({
      json: [
        { id: 'user-1', name: 'Dana', email: 'dana@example.com' },
        { id: 'user-2', name: 'Noa', email: 'noa@example.com' },
      ],
    }),
  );
  await page.route('**/api/v1/admin/photos', (route) =>
    route.fulfill({ json: { data: [photo, fine], count: 2 } }),
  );
  await page.route('**/api/v1/admin/photos?owner_id=user-2', (route) =>
    route.fulfill({ json: { data: [fine], count: 1 } }),
  );
  await page.route('**/api/v1/admin/photos/photo-1', (route) =>
    route.fulfill({ json: { ...photo, steps } }),
  );
  await page.route('**/api/v1/admin/totals*', (route) =>
    route.fulfill({
      json: {
        photos: 2,
        average_seconds: 84,
        steps: [
          {
            name: 'make_catalog_image',
            model: 'maker/seedream-5-5',
            runs: 2,
            failed: 0,
            seconds: 40,
            slowest: 25,
            cost_usd: 0.072,
          },
        ],
        days: [{ day: '2026-12-28', cost_usd: 0.072 }],
      },
    }),
  );

  // Other users have no link to the panel, and its address shows their closet.
  await page.goto('/#admin');
  await page.evaluate(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My Pieces' })).toBeVisible();
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toBeHidden();

  isAdmin = true;
  await page.goto('/');
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(3);

  // Typing a part of an email finds the user, and the other filters keep the choice.
  const user = page.getByRole('combobox', { name: 'Filter by user' });
  await user.fill('noa@');
  await expect(page.getByRole('option')).toHaveCount(1);
  await user.press('Enter');
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('link', { name: 'Had a problem 0' }).click();
  await expect(page.getByText('No photo had a problem.')).toBeVisible();
  await page.reload();
  await expect(user).toHaveValue('Noa');
  await page.getByRole('link', { name: 'Totals' }).click();
  await expect(page).toHaveURL(/#admin\/totals\/user-2$/);
  await expect(page.getByText('$0.036 for each photo')).toBeVisible();
  await page.getByRole('link', { name: 'Photos', exact: true }).click();
  await user.click();
  await page.getByRole('option', { name: 'All users' }).click();
  await expect(page.getByRole('row')).toHaveCount(3);

  // One photo had a problem, and the user rejected the garment of the other one.
  await page.getByRole('link', { name: 'Rejected 1' }).click();
  await expect(page.getByRole('row', { name: 'Noa' })).toContainText('Rejected');
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('link', { name: 'Had a problem 1' }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('row', { name: 'Dana' }).getByRole('link').click();

  await expect(page.getByRole('heading', { name: 'Red tee', exact: true })).toBeVisible();
  await expect(page.getByText('Step 6 failed: Read the details')).toBeVisible();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  await expect(page.getByText('Try 1 was interrupted after step 1')).toBeVisible();
  await expect(page.getByText('Try 1 was interrupted here')).toBeVisible();
  await page.getByRole('button', { name: /Find 3 garments/ }).click();
  await expect(page.getByText('The part of the photo that was sent')).toBeVisible();
  await expect(page.getByText('"red tee", in blue')).toBeVisible();
  await expect(page.getByText('"blue jeans", in blue')).toBeVisible();
  await expect(page.getByText('Another image of garment 1: Red tee')).toHaveCount(2);
  await page
    .getByRole('button', { name: /Make the catalog image/ })
    .first()
    .click();
  await expect(page.getByText('Draw this shirt')).toBeVisible();
  await expect(page.getByText('The cut-out, from step 4')).toBeVisible();

  // Pressing a picture shows it on the whole screen, and pressing it again zooms in.
  await page.getByRole('button', { name: 'Enlarge: The catalog image' }).click();
  const large = page.getByRole('dialog', { name: 'The catalog image' });
  await large.getByRole('button', { name: 'Zoom in' }).click();
  await large.getByRole('button', { name: 'Show the whole picture' }).click();
  await expect(large.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toBeHidden();

  // The address keeps the chosen step, and Back returns to the filtered list.
  await page.reload();
  await expect(page.getByText('Step 5 of 8')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('TimeoutError: busy')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.goBack();
  await expect(page.getByRole('row')).toHaveCount(2);

  await page.getByRole('link', { name: 'Totals' }).click();
  await expect(page.getByText('$0.036 for each photo')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Pieces', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Pieces' })).toBeVisible();
});

test('the taste quiz opens after sign-up, sends the answers and shows them again in Settings', async ({
  page,
}) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  const user = {
    id: 'test-user',
    email: 'test@example.com',
    full_name: null,
    wears: 'both',
    is_superuser: false,
  };
  await page.route('**/api/v1/users/signup', (route) => route.fulfill({ json: user }));
  await page.route('**/api/v1/login/access-token', (route) =>
    route.fulfill({ json: { access_token: 'test-token', token_type: 'bearer' } }),
  );
  await page.route('**/api/v1/users/me', (route) => route.fulfill({ json: user }));
  for (const path of ['items', 'outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  let answers: { color_preference: string | null; liked_looks: string[] } = {
    color_preference: null,
    liked_looks: [],
  };
  let serverDown = true;
  await page.route('**/api/v1/taste-quiz/', (route) => {
    if (route.request().method() === 'PUT') {
      if (serverDown) return route.fulfill({ status: 502, body: '' });
      answers = route.request().postDataJSON() as typeof answers;
    }
    return route.fulfill({ json: answers });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByLabel('Password').fill('test-password');
  await page.getByText('Both', { exact: true }).click();
  await page.locator('button[type="submit"]').click();

  const quiz = page.getByRole('dialog', { name: 'Taste quiz' });
  const next = quiz.getByRole('button', { name: 'Next' });
  await expect(next).toBeDisabled();
  await quiz.getByLabel('Mostly neutral').check({ force: true });
  await next.click();

  // Women's and men's pages take turns, one page per season.
  const seen = new Set<string | null>();
  for (const count of [12, 10, 12, 10, 12, 10]) {
    const looks = quiz.getByRole('button', { name: /^Look \d+$/ });
    await expect(looks).toHaveCount(count);
    const pictures = quiz.locator('img');
    for (const picture of await pictures.all()) {
      await expect(picture).toHaveJSProperty('naturalWidth', 540);
      seen.add(await picture.getAttribute('src'));
    }
    await expect(quiz.getByText('Pick at least one')).toBeVisible();
    await looks.first().click();
    await expect(quiz.getByText('1 selected')).toBeVisible();
    if (seen.size < 66) await next.click();
  }
  expect(seen.size).toBe(66);

  // A failed save keeps the answers, so the user can try again.
  const finish = quiz.getByRole('button', { name: 'Finish' });
  await finish.click();
  await expect(quiz.getByText('The server is not available right now.')).toBeVisible();
  serverDown = false;
  await finish.click();
  await expect(quiz.getByRole('heading', { name: 'Thank you' })).toBeVisible();
  expect(answers).toEqual({
    color_preference: 'mostly_neutral',
    liked_looks: [
      'womens-goth-summer',
      'mens-streetwear-summer',
      'womens-vintage-midseason',
      'mens-hipster-midseason',
      'womens-minimalist-winter',
      'mens-athleisure-winter',
    ],
  });
  await quiz.getByRole('button', { name: 'Upload looks I love' }).click();
  await expect(page.getByRole('heading', { name: 'Looks I love' })).toBeInViewport();

  // It does not open by itself again, but Settings has it, with the earlier answers.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My Pieces' })).toBeVisible();
  await expect(quiz).toBeHidden();
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Open the taste quiz' }).click();
  await expect(quiz.getByLabel('Mostly neutral')).toBeChecked();
  await next.click();
  await expect(quiz.getByText('1 selected')).toBeVisible();
});

test('the My Style tab keeps daily outfits and loved looks, and a reminder leads to it', async ({
  page,
}) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: 'womens',
        is_superuser: false,
      },
    }),
  );
  for (const path of ['items', 'outfits', 'calendar', 'drafts']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  interface Photo {
    id: string;
    kind: string | null;
    day: string | null;
    note: string | null;
    sent_to_closet: boolean;
    image_url: string;
    preview_url: string;
  }
  let photos: Photo[] = [];
  const image = '/api/v1/media/photo.png';
  await page.route('**/api/v1/media/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: 'a photo' }),
  );
  await page.route('**/api/v1/style-photos/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const id = url.pathname.split('/')[4];
    if (request.method() === 'GET') {
      const data = photos.filter(
        (photo) =>
          photo.kind === url.searchParams.get('kind') &&
          (photo.day ?? '') >= (url.searchParams.get('start') ?? ''),
      );
      return route.fulfill({ json: { data, count: data.length } });
    }
    if (request.method() === 'DELETE') {
      photos = photos.filter((photo) => photo.id !== id);
      return route.fulfill({ json: { message: 'Photo deleted successfully' } });
    }
    if (request.method() === 'PATCH') {
      const photo = photos.find((other) => other.id === id);
      Object.assign(photo ?? {}, request.postDataJSON());
      return route.fulfill({ json: photo });
    }
    const photo: Photo = {
      id: `photo-${photos.length + 1}`,
      kind: url.searchParams.get('kind'),
      day: url.searchParams.get('day'),
      note: null,
      sent_to_closet: false,
      image_url: image,
      preview_url: image,
    };
    photos = [photo, ...photos];
    return route.fulfill({ status: 201, json: photo });
  });
  let pipelineOpen = false;
  await page.route('**/api/v1/photo-uploads/', (route) =>
    pipelineOpen
      ? route.fulfill({ status: 202, json: { upload_id: 'upload-1', job_id: 'job-1' } })
      : route.fulfill({
          status: 403,
          json: { error: { code: 'forbidden', message: 'Not open to all accounts', fields: {} } },
        }),
  );
  await page.route('**/api/v1/jobs/job-1', (route) =>
    route.fulfill({ json: { id: 'job-1', status: 'processing', error: null, draft_ids: [] } }),
  );
  const file = (name: string) => ({ name, mimeType: 'image/jpeg', buffer: Buffer.from(name) });

  await page.addInitScript(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.goto('/');
  const reminder = page.getByRole('region', { name: 'Reminder' });
  await reminder.getByRole('button', { name: 'Add a photo' }).click();
  await expect(page.getByRole('heading', { name: 'What I wore' })).toBeVisible();
  await expect(reminder).toBeHidden();

  await page.getByLabel("Add today's outfit").setInputFiles(file('today.jpg'));
  await expect(page.getByText('Saved for today')).toBeVisible();
  // A refused photo can be sent again.
  const send = page.getByRole('button', { name: 'Add these clothes to my closet' });
  await send.click();
  await expect(page.getByText('A photo did not work')).toBeVisible();
  await expect(send).toBeEnabled();
  pipelineOpen = true;
  await send.click();
  await expect(page.getByText('were sent to Add Piece')).toBeVisible();

  // An earlier day can be filled in, opened and deleted.
  const yesterday = page.getByLabel(/^Add a photo for/).last();
  await yesterday.setInputFiles(file('yesterday.jpg'));
  const saved = page.getByRole('button', { name: /^Open / });
  await expect(saved).toHaveCount(2);
  await saved.first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete photo' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(saved).toHaveCount(1);

  await page.getByLabel('Add looks you love').setInputFiles([file('a.jpg'), file('b.jpg')]);
  await expect(page.getByRole('button', { name: /^Delete look/ })).toHaveCount(2);
  await page.getByLabel('Note for look 1').fill('The long coat');
  await page.getByLabel('Note for look 1').press('Enter');
  await expect.poll(() => photos.find(({ note }) => note === 'The long coat')).toBeTruthy();

  await page.reload();
  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await page.getByRole('button', { name: 'My Style' }).click();
  await expect(page.getByLabel('Note for look 1')).toHaveValue('The long coat');
  await expect(page.getByText('Saved for today')).toBeVisible();
});

test('the Stylist page suggests looks, answers messages, and keeps what the user likes and rejects', async ({
  page,
}) => {
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['calendar', 'drafts', 'style-photos']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  const piece = (id: string, category: string, type: string, color: string) => ({
    id,
    name: `${color} ${type}`,
    category,
    type,
    colors: [color],
    styles: ['casual', 'classic'],
    seasons: ['all year'],
    details: {},
    favorite: false,
    brand: null,
    notes: null,
    created_at: '2026-12-24T10:00:00Z',
    image_urls: {},
  });
  const items = [
    ...['white', 'black', 'blue', 'beige'].map((c) => piece(`top-${c}`, 'tops', 'T-Shirt', c)),
    ...['blue', 'black', 'beige'].map((c) => piece(`jeans-${c}`, 'bottoms', 'Jeans', c)),
    ...['white', 'black'].map((c) => piece(`shoe-${c}`, 'shoes', 'Sneakers', c)),
  ];
  await page.route('**/api/v1/items/**', (route) =>
    route.fulfill({ json: { data: items, count: items.length } }),
  );
  const outfits: object[] = [];
  await page.route('**/api/v1/outfits/**', (route) => {
    if (route.request().method() === 'POST') {
      const look = route.request().postDataJSON();
      outfits.push({
        ...look,
        id: `look-${outfits.length}`,
        created_at: '2026-12-24T10:00:00Z',
        items: look.items.map((item: object, position: number) => ({ ...item, position })),
      });
      return route.fulfill({ status: 201, json: outfits[outfits.length - 1] });
    }
    return route.fulfill({ json: { data: outfits, count: outfits.length } });
  });
  const rejected: { item_ids: string[]; reason: string | null; request: string | null }[] = [];
  await page.route('**/api/v1/rejected-looks/**', (route) => {
    if (route.request().method() === 'PUT') {
      rejected.push(route.request().postDataJSON());
      return route.fulfill({ json: rejected[rejected.length - 1] });
    }
    return route.fulfill({ json: { data: rejected, count: rejected.length } });
  });
  await page.addInitScript(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Stylist', exact: true }).click();

  const looks = page.getByRole('article');
  const like = looks.getByRole('button', { name: 'Save to My Looks' });
  await expect(looks).toHaveCount(8);
  await like.first().click();
  await expect(page.getByText('Saved to My Looks')).toBeVisible();
  await expect(like.first()).toHaveAttribute('aria-pressed', 'true');

  // A rejected look gives its place to another one.
  await looks.nth(1).getByRole('button', { name: 'Not for me' }).click();
  await looks.nth(1).getByRole('button', { name: 'The colors' }).click();
  await expect.poll(() => rejected[0]).toMatchObject({ reason: 'colors', request: null });
  await expect(looks).toHaveCount(8);

  // The first message turns the page into a conversation, which builds on earlier messages.
  const message = page.getByLabel('Message to the stylist');
  await message.fill('Dinner outside');
  await message.press('Enter');
  await expect(page.getByText('Here are looks for: dinner.')).toBeVisible();
  await expect(looks).toHaveCount(4);
  await message.fill('warmer');
  await message.press('Enter');
  await expect(page.getByText('Here are looks for: dinner, cold weather.')).toBeVisible();
  await message.fill('blah');
  await message.press('Enter');
  await expect(page.getByText('I do not understand that yet.')).toBeVisible();

  await looks.first().getByRole('button', { name: 'Not for me' }).click();
  await looks.first().getByRole('button', { name: 'Skip' }).click();
  await expect.poll(() => rejected[1]).toMatchObject({ reason: null, request: 'Dinner outside' });

  // The conversation is still there after a visit to another page.
  await page.getByRole('button', { name: 'Looks', exact: true }).click();
  await expect(page.getByText('1 look saved')).toBeVisible();
  await page.getByRole('button', { name: 'Stylist', exact: true }).click();
  await expect(page.getByText('Here are looks for: dinner.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to ideas' }).click();
  await expect(page.getByRole('heading', { name: 'Ideas for today' })).toBeVisible();
});

test('on a phone the closet is filtered from a window below, and a piece is archived from its details', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/v1/users/me', (route) =>
    route.fulfill({
      json: {
        id: 'test-user',
        email: 'test@example.com',
        full_name: null,
        wears: null,
        is_superuser: false,
      },
    }),
  );
  for (const path of ['outfits', 'calendar', 'drafts', 'style-photos', 'rejected-looks']) {
    await page.route(`**/api/v1/${path}/**`, (route) =>
      route.fulfill({ json: { data: [], count: 0 } }),
    );
  }
  const items = ['White tee', 'Red tee'].map((name, index) => ({
    id: `item-${index}`,
    name,
    category: 'tops',
    type: 'T-Shirt',
    colors: [name.split(' ')[0].toLowerCase()],
    styles: ['casual'],
    seasons: ['summer'],
    details: {},
    favorite: false,
    archived: false,
    brand: null,
    notes: null,
    created_at: '2026-12-24T10:00:00Z',
    image_urls: {},
  }));
  await page.route('**/api/v1/items/**', (route) => {
    if (route.request().method() !== 'PATCH') {
      return route.fulfill({ json: { data: items, count: items.length } });
    }
    return route.fulfill({
      json: Object.assign(items[1], route.request().postDataJSON() as object),
    });
  });
  await page.addInitScript(() => localStorage.setItem('armoire_access_token', 'test-token'));
  await page.goto('/');

  await expect(page.getByText('2 pieces')).toBeVisible();
  await page.getByRole('button', { name: 'Filter and sort' }).click();
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  await page.getByRole('button', { name: 'Show 1 piece' }).click();
  await expect(page.getByText('1 of 2')).toBeVisible();
  await expect(page.getByText('White tee')).toBeHidden();

  await page.getByText('Red tee').click();
  await page.getByRole('button', { name: 'Archive or delete' }).click();
  await page.getByRole('button', { name: 'Move to archive' }).click();
  await expect(page.getByText('0 of 1')).toBeVisible();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByText('White tee')).toBeVisible();
});
