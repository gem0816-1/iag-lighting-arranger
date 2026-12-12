import { test, expect } from '@playwright/test';

test('keeps the timeline across both columns in a short desktop window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  await page.getByRole('button', { name: '加载示例工程' }).click();
  await page.getByRole('button', { name: /^渐变 ·/ }).click();
  await expect(page.getByLabel('结束颜色')).toBeVisible();

  const preview = await page.getByRole('region', { name: '灯光预览' }).boundingBox();
  const properties = await page.getByRole('complementary').boundingBox();
  const timeline = await page.getByRole('region', { name: '时间轴' }).boundingBox();
  expect(properties.x).toBeGreaterThan(preview.x + preview.width);
  expect(timeline.x).toBeCloseTo(preview.x, 0);
  expect(timeline.x + timeline.width).toBeCloseTo(properties.x + properties.width, 0);
  // Check the bottom of the track without counting horizontal subpixel rounding in its scroller.
  const bottom = await page.locator('.cue-lane').evaluate((lane) => lane.getBoundingClientRect().bottom + window.scrollY);
  expect(bottom).toBeLessThanOrEqual(page.viewportSize().height);
});

test('keeps start actions and the editor reachable at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./');
  const demo = page.getByRole('button', { name: '加载示例工程' });
  await expect(demo).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: '打开工程', exact: true })).toBeVisible();
  const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await pageWidth()).toBe(320);
  await demo.click();
  await page.getByRole('button', { name: /^渐变 ·/ }).click();
  await expect(page.getByLabel('结束颜色')).toBeVisible();
  expect(await pageWidth()).toBe(320);
  const timeline = await page.getByRole('region', { name: '时间轴' }).boundingBox();
  const properties = await page.getByRole('complementary').boundingBox();
  expect(properties.y).toBeGreaterThan(timeline.y + timeline.height);
});
