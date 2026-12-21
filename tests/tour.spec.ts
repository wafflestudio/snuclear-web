import { expect, test } from '@playwright/test';

for (const [width, loggedIn] of [
  [900, true],
  [900, false],
  [375, true],
  [375, false],
] as const) {
  test(`${width}px ${loggedIn ? '회원' : '비회원'} 수강신청 튜토리얼은 예시 강좌만 사용한다`, async ({
    page,
  }) => {
    const requests: string[] = [];
    await page.setViewportSize({ width, height: 600 });
    if (loggedIn)
      await page.addInitScript(() => {
        sessionStorage.setItem(
          'userInfo',
          JSON.stringify({ id: '1', nickname: '학생', admin: false })
        );
        sessionStorage.setItem('authToken', 'test');
      });
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (!path.startsWith('/api/')) return route.continue();
      if (
        route.request().method() !== 'GET' ||
        /^\/api\/(tour|pre-enrolls|practice|courses)(\/|$)/.test(path)
      )
        requests.push(path);
      return path === '/api/tour/status'
        ? route.fulfill({
            json: { shouldShow: true, publishedAt: '2026-07-20' },
          })
        : route.fulfill({ status: 204 });
    });
    await page.route('https://fonts.**', (route) => route.abort());
    await page.goto('http://127.0.0.1:5173/', {
      waitUntil: 'domcontentloaded',
    });
    const target = (id: string) =>
      page.locator(`[data-tour-id="${id}"]:visible`);
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true });
    if (!loggedIn && width <= 768) await button('메뉴 열기').click();
    await button(loggedIn ? '튜토리얼 시작' : '튜토리얼').click();
    await button('튜토리얼 종료').click();
    await button('종료하기').click();
    if (width <= 768) await button('메뉴 열기').click();
    await button('튜토리얼').click();
    const search = target('header-search-input');
    await expect(search).toBeFocused();
    await search.fill('미시');
    await search.press('Enter');
    await expect(page.locator('.tourError')).toBeVisible();
    await search.fill('경제');
    await search.press('Enter');
    await target('search-course-check').click();
    if (width === 375 && loggedIn) {
      await page.setViewportSize({ width: 900, height: 600 });
      await expect(target('search-add-cart')).toBeVisible();
      await page.setViewportSize({ width, height: 600 });
    }
    await target('search-add-cart').click();
    await button('장바구니로 이동').click();
    const count = target('cart-count');
    await expect(count).toBeFocused();
    await count.fill('60');
    await count.press('Enter');
    await expect(page.locator('.tourError')).toBeVisible();
    await count.fill('73');
    await count.press('Enter');
    await expect(count).toHaveValue('73');
    await target('nav-registration').click();
    await expect(page.locator('.timeSettingDropdown')).toBeHidden();
    await expect(page.locator('.tourTooltip')).toContainText(
      '15초, 30초, 60초'
    );
    const openClock = async () => {
      const opened = page.context().waitForEvent('page');
      await target('registration-start').click();
      return opened;
    };
    if (loggedIn) {
      const firstClock = await openClock();
      await expect(firstClock.locator('.utck-window')).toBeVisible();
      await firstClock.close();
      await expect(target('registration-start')).toHaveText(
        '연습 모드 (Start)'
      );
    }
    const clock = await openClock();
    const time = clock.locator('.utck-time-fg');
    await expect(time).toHaveText('08:29:55');
    await expect(button('대기 건너뛰기')).toHaveCount(0);
    await expect(time).toHaveText(/^08:30:/, { timeout: 8000 });
    await target('registration-course-check').click();
    const captcha = target('registration-captcha');
    const code = (
      await captcha.locator('.regCaptchaDigit').allTextContents()
    ).join('');
    await captcha.locator('input').fill(code === '00' ? '01' : '00');
    await expect(page.locator('.tourError')).toBeVisible();
    await captcha.locator('input').fill(code);
    await target('registration-submit').click();
    await target('nav-enrollment-history').click();
    await expect(target('enrollment-result').locator('.c-title')).toHaveText(
      '경제'
    );
    await expect.poll(() => clock.isClosed()).toBe(true);
    expect(requests).toEqual(loggedIn ? ['/api/tour/status'] : []);
    await button('튜토리얼 마치기').click();
    if (loggedIn)
      await expect
        .poll(() => requests.filter((path) => path.startsWith('/api/tour/')))
        .toEqual(['/api/tour/status', '/api/tour/completion']);
    else {
      await expect(page).toHaveURL('http://127.0.0.1:5173/');
      expect(requests).toEqual([]);
      await page.goto('http://127.0.0.1:5173/registration');
      await expect(page).toHaveURL('http://127.0.0.1:5173/');
    }
    await expect(page.locator('.tourLayer')).toHaveCount(0);
  });
}

test('연습 미지원 기기는 넓은 창에서도 튜토리얼을 숨긴다', async ({
  browser,
}) => {
  const page = await browser.newPage({ userAgent: 'Mozilla/5.0 (iPad)' });
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('navigation', { name: '메인 메뉴' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '튜토리얼' })).toHaveCount(0);
  await page.close();
});
