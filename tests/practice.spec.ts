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
