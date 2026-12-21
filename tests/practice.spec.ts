import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'userInfo',
      JSON.stringify({ id: '1', nickname: '학생', admin: false })
    );
    sessionStorage.setItem('authToken', 'test');
  });
  await page.route('**/api/**', (route) =>
    new URL(route.request().url()).pathname.startsWith('/api/')
      ? route.fulfill({ status: 204 })
      : route.continue()
  );
});

test('연습 시작 응답 전에 튜토리얼로 이동하면 세션만 종료한다', async ({
  page,
}) => {
  const calls: string[] = [];
  let respond!: () => void;
  const pending = new Promise<void>((resolve) => {
    respond = resolve;
  });
  await page.route('**/api/practice/*', async (route) => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    if (path.endsWith('/start')) await pending;
    await route.fulfill({ status: 204 });
  });
  await page.goto('http://127.0.0.1:5173/registration', {
    waitUntil: 'domcontentloaded',
  });
  await page.locator('.practiceToggleBtn').click();
  await expect.poll(() => calls).toEqual(['/api/practice/start']);
  await page.getByRole('button', { name: '튜토리얼', exact: true }).click();
  await expect(page.locator('.tourLayer')).toBeVisible();
  respond();
  await expect.poll(() => calls).toEqual([
    '/api/practice/start',
    '/api/practice/end',
  ]);
  expect(page.context().pages()).toHaveLength(1);
});

test('일반 장바구니에서 담은 수를 지우면 0으로 저장한다', async ({ page }) => {
  const item = {
    preEnrollId: 1,
    cartCount: 72,
    course: { id: 47, courseTitle: '통계학', quota: 60, placeAndTime: '{}' },
  };
  await page.route('**/api/pre-enrolls?*', (route) =>
    route.fulfill({ json: [item] })
  );
  await page.route('**/api/pre-enrolls/47/cart-count', (route) => {
    item.cartCount = route.request().postDataJSON().cartCount;
    return route.fulfill({ json: item });
  });
  await page.goto('http://127.0.0.1:5173/cart', { waitUntil: 'domcontentloaded' });
  const input = page.getByLabel('통계학 담은 수', { exact: true });
  await expect(input).toHaveValue('72');
  await input.fill('');
  await input.press('Enter');
  await expect.poll(() => item.cartCount).toBe(0);
  await expect(input).toHaveValue('0');
});

test('모바일 연습은 초 선택 칸에 시계를 표시하고 종료하면 선택값을 복원한다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' });
  });
  await page.goto('http://127.0.0.1:5173/registration', {
    waitUntil: 'domcontentloaded',
  });
  const controls = page.locator('.mobilePracticeControls');
  const offset = controls.getByRole('combobox');
  const clock = controls.getByRole('timer');
  await offset.selectOption('15');
  await controls.getByRole('button').click();
  await expect(clock).toHaveText('08:29:45');
  await expect(offset).toBeHidden();
  await expect(clock).toHaveText('08:29:46');
  expect(page.context().pages()).toHaveLength(1);
  const ended = page.waitForRequest('**/api/practice/end');
  await controls.getByRole('button', { name: /연습 종료/ }).click();
  await ended;
  await expect(clock).toBeHidden();
  await expect(offset).toHaveValue('15');
});
