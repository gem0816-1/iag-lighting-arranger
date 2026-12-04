import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function start(page) {
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
}

async function exportFile(page, button) {
  const download = page.waitForEvent('download');
  await button.click();
  return download;
}

test('creates and edits lyrics on the common timeline, exports both formats and restores the draft', async ({ page }, info) => {
  await start(page);
  await page.getByRole('button', { name: '添加灯效' }).click();
  const title = page.getByLabel('工程名称');
  await title.fill('歌词练习');
  await title.press('Enter');
  const ruler = page.locator('.ruler');
  await ruler.click({ position: { x: (await ruler.boundingBox()).width / 5, y: 14 } });
  await page.getByRole('button', { name: '添加歌词', exact: true }).click();
  const create = page.getByRole('dialog', { name: '添加歌词' });
  await expect(create.getByLabel('开始时间（秒）')).toHaveAttribute('aria-valuenow', '6');
  await create.getByLabel('歌词文本').fill('手写第一句');
  await create.getByRole('button', { name: '保存歌词' }).click();
  const lane = page.getByRole('group', { name: '歌词轨' });
  const preview = page.getByRole('region', { name: '歌词预览' });
  await expect(preview).toHaveText('手写第一句');
  await expect(lane.getByRole('button', { name: /00:06.000 手写第一句/ })).toBeVisible();
  const lyricFiles = page.getByRole('button', { name: '歌词文件' });
  await lyricFiles.click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: '导入 LRC / SRT' }).click();
  await (await chooser).setFiles({ name: '导入.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:01.250]导入第一句\n[00:03.500]导入第二句\n[00:05.000]') });
  await expect(lane.getByRole('button')).toHaveCount(2);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(lane.getByRole('button', { name: /手写第一句/ })).toHaveCount(1);
  await page.getByRole('button', { name: '重做', exact: true }).click();

  const first = lane.getByRole('button', { name: /导入第一句/ });
  await first.click();
  const edit = page.getByRole('dialog', { name: '编辑歌词' });
  await expect(edit.getByLabel('歌词文本')).toHaveValue('导入第一句');
  await edit.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(edit).toHaveCount(0);
  await expect(first).toBeFocused();
  await first.press('Enter');
  await edit.getByLabel('歌词文本').fill('改好的第一句\n第二行');
  await edit.getByLabel('结束时间（秒）').fill('1');
  await edit.getByRole('button', { name: '保存歌词' }).click();
  await expect(edit.getByRole('alert')).toContainText('晚于开始时间');
  await edit.getByLabel('结束时间（秒）').fill('3.2');
  await edit.getByRole('button', { name: '保存歌词' }).click();
  await expect(edit).toHaveCount(0);
  await expect(preview).toHaveText('改好的第一句 第二行');
  await page.screenshot({ path: info.outputPath('lyrics-workspace.png'), fullPage: true });

  await lyricFiles.click();
  const srt = await exportFile(page, page.getByRole('menuitem', { name: '导出 SRT' }));
  expect(srt.suggestedFilename()).toBe('歌词练习.srt');
  expect(await readFile(await srt.path(), 'utf8')).toContain('00:00:01,250 --> 00:00:03,200\n改好的第一句\n第二行');
  await lyricFiles.click();
  const lrc = await exportFile(page, page.getByRole('menuitem', { name: '导出 LRC' }));
  expect(lrc.suggestedFilename()).toBe('歌词练习.lrc');
  expect(await readFile(await lrc.path(), 'utf8')).toContain('[00:01.250]改好的第一句 / 第二行\n[00:03.200]\n[00:03.500]导入第二句');
  await page.getByRole('button', { name: '保存草稿', exact: true }).click();
  await expect(page.locator('.save-state')).toHaveText('草稿已存本机');
  await page.reload();
  await page.getByRole('button', { name: '继续编辑 歌词练习' }).click();
  await expect(lane.getByRole('button', { name: /改好的第一句/ })).toBeVisible();
  await expect(preview).toHaveText('改好的第一句 第二行');
  await expect(page.locator('.cue-block')).toHaveCount(1);

  await page.getByLabel('选择歌词文件').setInputFiles({ name: '合唱.srt', mimeType: 'text/plain', buffer: Buffer.from(
    '1\n00:00:01,000 --> 00:00:05,000\n主旋律\n\n2\n00:00:02,000 --> 00:00:04,000\n和声',
  ) });
  const melody = lane.getByRole('button', { name: /主旋律/ });
  const harmony = lane.getByRole('button', { name: /和声/ });
  await expect(harmony).toBeVisible();
  expect((await harmony.boundingBox()).y).toBeGreaterThan((await melody.boundingBox()).y);
  await harmony.click();
  await edit.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(preview).toHaveText('主旋律 和声');
});

test('builds a red-yellow sequence on a phone-sized screen and keeps each cue editable', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  const pattern = page.getByRole('button', { name: '多色灯效', exact: true });
  await pattern.click();
  const dialog = page.getByRole('dialog', { name: '多色灯效' });
  await expect(dialog.getByLabel('颜色 1')).toHaveValue('#ff0000');
  await expect(dialog.getByLabel('颜色 2')).toHaveValue('#ffff00');
  await dialog.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(pattern).toBeFocused();
  await pattern.click();
  await dialog.getByRole('button', { name: /^彩\s*虹$/ }).click();
  await expect(dialog.getByLabel('颜色 6', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: /^红\s*黄$/ }).click();
  await dialog.getByRole('button', { name: '生成灯效' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.cue-block')).toHaveCount(4);
  await expect(page.getByRole('button', { name: '颜色', exact: true })).toContainText('#FF0000');
  await page.locator('.cue-block').nth(1).click();
  await expect(page.getByRole('button', { name: '颜色', exact: true })).toContainText('#FFFF00');
  const ruler = page.locator('.ruler');
  await ruler.click({ position: { x: (await ruler.boundingBox()).width * 0.75 / 30, y: 14 } });
  await expect(page.locator('.stage-status code')).toHaveText('#FFFF00');
  const download = await exportFile(page, page.getByRole('button', { name: '导出给 IAG' }));
  const { cues } = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(cues.map((cue) => [cue.mode, cue.color])).toEqual([
    ['solid', '#FF0000'], ['solid', '#FFFF00'], ['solid', '#FF0000'], ['solid', '#FFFF00'],
  ]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: info.outputPath('colors-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(page.locator('.cue-block')).toHaveCount(0);
});
