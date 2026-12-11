import { expect, test } from '@playwright/test';

async function start(page) {
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
}

async function nameAndExit(page, title) {
  await page.getByRole('button', { name: '返回草稿' }).click();
  const dialog = page.getByRole('dialog', { name: '保存草稿' });
  await dialog.getByLabel('草稿名称').fill(title);
  await dialog.getByRole('button', { name: '保存并退出' }).click();
  await expect(page.getByRole('button', { name: `继续编辑 ${title}`, exact: true })).toBeVisible();
}

test('uses the desktop viewport and applies Resolve wheel gestures at the timeline', async ({ page }, info) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await start(page);
  const workspace = page.locator('.workspace');
  expect((await workspace.boundingBox()).width).toBe(1920);
  expect((await page.locator('.editor').boundingBox()).height).toBeGreaterThanOrEqual(1080);
  const timeline = page.locator('.timeline-scroll');
  const box = await timeline.boundingBox();
  const x = Math.round(box.width * 0.46);
  await page.mouse.move(box.x + x, box.y + 15);
  await page.keyboard.down('Alt');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Alt');
  await expect.poll(() => timeline.evaluate((node) => node.scrollWidth / node.clientWidth)).toBeCloseTo(1.25, 2);
  const zoomed = await timeline.evaluate((node, mouseX) => ({
    left: node.scrollLeft, point: (node.scrollLeft + mouseX) / node.scrollWidth, width: node.clientWidth,
  }), x);
  expect(zoomed.point).toBeCloseTo(x / zoomed.width, 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await expect.poll(() => timeline.evaluate((node) => node.scrollLeft)).toBeGreaterThan(zoomed.left + 70);
  expect(await page.evaluate(() => innerWidth)).toBe(1920);
  await page.keyboard.press('Shift+Z');
  await expect.poll(() => timeline.evaluate((node) => node.scrollWidth / node.clientWidth)).toBe(1);
  await page.keyboard.press('Shift+Z');
  await expect.poll(() => timeline.evaluate((node) => node.scrollWidth / node.clientWidth)).toBeGreaterThan(1.2);
  await page.getByRole('button', { name: '全屏', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
  await page.getByRole('button', { name: '退出全屏', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await page.screenshot({ path: info.outputPath('desktop-workspace.png') });
});

test('pans a zoomed timeline and keeps paused keyboard seeks visible in fullscreen', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: '全屏', exact: true }).click();
  const fullscreen = () => page.evaluate(() => document.fullscreenElement === document.documentElement);
  await expect.poll(fullscreen).toBe(true);

  const viewport = page.locator('.timeline-scroll');
  const scrollLeft = () => viewport.evaluate((element) => element.scrollLeft);
  const time = page.getByLabel('播放位置').locator('strong');
  for (let step = 0; step < 5; step += 1) await page.keyboard.press('=');
  await expect.poll(() => viewport.evaluate((element) => element.scrollWidth / element.clientWidth)).toBeCloseTo(4, 2);
  await page.keyboard.down('PageDown');
  await page.keyboard.down('PageDown');
  await page.keyboard.up('PageDown');
  await expect.poll(() => viewport.evaluate((element) => element.scrollLeft / element.clientWidth)).toBeCloseTo(1.6, 1);
  await expect(time).toHaveText('00:00.000');

  await page.keyboard.press('ArrowRight');
  await expect(time).toHaveText('00:00.017');
  await expect.poll(scrollLeft).toBe(0);
  await page.keyboard.press('End');
  await expect(time).toHaveText('00:30.000');
  await expect.poll(() => viewport.evaluate((element) => element.scrollWidth - element.clientWidth - element.scrollLeft)).toBeLessThanOrEqual(1);
  const atEnd = await scrollLeft();
  await page.keyboard.press('PageUp');
  await expect.poll(scrollLeft).toBeLessThan(atEnd);
  await expect(time).toHaveText('00:30.000');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(time).toHaveText('00:29.833');
  await expect.poll(scrollLeft).toBeGreaterThan(atEnd - 60);

  const lyricsMenu = page.getByRole('button', { name: '歌词文件' });
  await lyricsMenu.click();
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement.closest('[role="menu"]')))).toBe(true);
  await page.keyboard.press('Home');
  await expect(time).toHaveText('00:29.833');
  await page.keyboard.press('Escape');
  await expect(lyricsMenu).toHaveAttribute('aria-expanded', 'false');
  await expect(lyricsMenu).toBeFocused();

  const helpButton = page.getByRole('button', { name: '快捷键', exact: true });
  const help = page.getByRole('dialog', { name: 'DaVinci Resolve 快捷键' });
  await helpButton.click();
  await expect(help.getByText('时间轴视图向左横移')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(time).toHaveText('00:29.833');
  await help.getByRole('button', { name: '关闭' }).click();
  await expect(helpButton).toBeFocused();
  await helpButton.click();
  await expect(help).toBeVisible();
  await help.getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '退出全屏', exact: true }).click();
  await expect.poll(fullscreen).toBe(false);
});

test('nudges an active cue by one frame and stops at touching cues', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: '加载示例工程' }).click();
  await page.getByRole('button', { name: '全屏', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
  await page.locator('.timeline-content').focus();
  await page.keyboard.press('Enter');

  const startTime = page.getByLabel('开始（秒）');
  const endTime = page.getByLabel('结束（秒）');
  const time = page.getByLabel('播放位置').locator('strong');
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await expect(startTime).toHaveValue('0');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await expect(startTime).toHaveValue('0.017');
  await expect(endTime).toHaveValue('3.217');
  await expect(time).toHaveText('00:00.017');
  await page.keyboard.press('Control+z');
  await expect(startTime).toHaveValue('0');

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(startTime).toHaveValue('4');
  await expect(endTime).toHaveValue('7.367');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await expect(startTime).toHaveValue('4');
  await expect(page.locator('.cue-block')).toHaveCount(4);

  await page.getByLabel('工程名称').focus();
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await expect(startTime).toHaveValue('4');
  await page.locator('.timeline-content').focus();
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await expect(startTime).toHaveValue('3.983');
  await expect(endTime).toHaveValue('7.35');
  await expect(page.locator('.cue-block')).toHaveCount(4);
});

test('names drafts on exit and resumes each project independently after reload', async ({ page }, info) => {
  await start(page);
  await page.getByRole('button', { name: '添加灯效' }).click();
  await expect(page.locator('.save-state')).toHaveText('草稿待命名');
  await page.getByRole('button', { name: '返回草稿' }).click();
  await expect(page.getByRole('dialog', { name: '保存草稿' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.editor-dialog')).toHaveCount(0);
  await page.locator('.timeline-content').focus();
  await expect(page.locator('.timeline-content')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('.time-readout strong')).toHaveText(/^00:30/);
  await nameAndExit(page, '第一场');

  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByRole('button', { name: '添加灯效' }).click();
  await page.locator('.timeline-content').focus();
  await page.keyboard.press('Control+s');
  const dialog = page.getByRole('dialog', { name: '保存草稿' });
  await dialog.getByLabel('草稿名称').fill('第二场');
  await dialog.getByRole('button', { name: '保存草稿', exact: true }).click();
  await expect(page.getByLabel('工程名称')).toHaveValue('第二场');
  await nameAndExit(page, '第二场');
  await page.reload();
  await expect(page.getByRole('list', { name: '本机草稿' }).getByRole('listitem')).toHaveCount(2);
  await page.screenshot({ path: info.outputPath('drafts-start.png') });
  await page.getByRole('button', { name: '继续编辑 第一场' }).click();
  await expect(page.getByLabel('工程名称')).toHaveValue('第一场');
  await expect(page.locator('.time-readout strong')).toHaveText(/^00:30/);
  await expect(page.locator('.cue-block')).toHaveCount(1);
});

test('Resolve keys select editing tools and can copy, paste, cut and undo cues', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: '添加灯效' }).click();
  const timeline = page.locator('.timeline-content');
  await timeline.focus();
  await page.keyboard.press('b');
  await expect(page.getByRole('button', { name: '刀片', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('t');
  await expect(page.getByRole('button', { name: '波纹修剪', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('a');
  await expect(page.getByRole('button', { name: '选择', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('n');
  await expect(page.getByRole('button', { name: '吸附', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Control+v');
  await expect(page.locator('.cue-block')).toHaveCount(2);
  await page.keyboard.press('Control+x');
  await expect(page.locator('.cue-block')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.cue-block')).toHaveCount(2);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.cue-block')).toHaveCount(1);
});

test('migrates the old single draft once and keeps it selectable', async ({ page }) => {
  const legacy = JSON.stringify({
    version: 1, fps: { numerator: 30_000, denominator: 1001 }, timeline_name: '旧版自动草稿', duration_frames: 120,
    cues: [{ start_frame: 10, end_frame: 50, mode: 'solid', color: '#AABBCC' }],
  });
  await page.addInitScript((source) => localStorage.setItem('iag-web-arranger:draft:v1', source), legacy);
  await page.goto('./');
  await page.getByRole('button', { name: '继续编辑 旧版自动草稿' }).click();
  await expect(page.getByLabel('工程名称')).toHaveValue('旧版自动草稿');
  await expect(page.locator('.cue-block')).toHaveCount(1);
  await nameAndExit(page, '迁移后继续编辑');
  await page.reload();
  await expect(page.getByRole('list', { name: '本机草稿' }).getByRole('listitem')).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('iag-web-arranger:draft:v1'))).toBe(legacy);
});

test('asks for browser confirmation when closing an unnamed draft and offers it on start', async ({ page, context }) => {
  await start(page);
  await page.getByRole('button', { name: '添加灯效' }).click();
  await expect(page.locator('.save-state')).toHaveText('草稿待命名');
  const url = page.url();
  const warning = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const prompt = await warning;
  expect(prompt.type()).toBe('beforeunload');
  await prompt.accept();
  const next = await context.newPage();
  await next.goto(url);
  await next.getByRole('button', { name: '继续编辑 未命名编排' }).click();
  await expect(next.locator('.cue-block')).toHaveCount(1);
});

test('a second tab preserves both versions of a concurrently edited draft', async ({ page, context }) => {
  await start(page);
  await page.getByRole('button', { name: '添加灯效' }).click();
  await nameAndExit(page, '双窗口');
  const other = await context.newPage();
  await other.goto(page.url());
  await page.getByRole('button', { name: '继续编辑 双窗口' }).click();
  await other.getByRole('button', { name: '继续编辑 双窗口' }).click();
  const first = page.getByLabel('工程名称');
  await first.fill('窗口甲');
  await first.press('Enter');
  await expect(page.locator('.save-state')).toHaveText('草稿已存本机');
  const second = other.getByLabel('工程名称');
  await second.fill('窗口乙');
  await second.press('Enter');
  await expect(other.getByText('本次编辑已另存为一份草稿。', { exact: false })).toBeVisible();
  await nameAndExit(other, '窗口乙');
  await expect(other.getByRole('button', { name: '继续编辑 窗口甲' })).toBeVisible();
});
