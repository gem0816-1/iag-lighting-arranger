import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cloudUploadConfig } from '../../src/cloud-upload.js';

test('links the reference video, saves it locally, and only confirms an acknowledged cloud link', async ({ page }) => {
  const uploads = [];
  const referenceVideo = 'https://www.bilibili.com/video/BV1GJ411x7h7/?p=2';
  const linkedVideo = 'https://cdn.example.test/performance.mp4';
  await page.route('https://player.bilibili.com/player.html?*', (route) => route.fulfill({ body: 'Bilibili frame fixture', contentType: 'text/html' }));
  const config = cloudUploadConfig(process.env.VITE_IAG_CLOUD_URL, 'http://127.0.0.1:4187/iag-lighting-arranger/');
  const cloudVideoLinks = Boolean(config) && process.env.VITE_IAG_CLOUD_VIDEO_LINKS === 'true';
  await page.route('**/api/arrangements/upload', async (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.url()).toBe(config?.uploadUrl);
    expect(request.headers()['content-type']).toBe('application/json; charset=utf-8');
    expect(request.headers().authorization).toBeUndefined();
    expect(request.headers().cookie).toBeUndefined();
    uploads.push(request.postDataJSON());
    if (cloudVideoLinks && uploads.length === 1) return route.fulfill({ status: 401, json: { code: 401, data: {} } });
    if (cloudVideoLinks && uploads.length === 2) return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>Website</html>' });
    if (cloudVideoLinks && uploads.length === 3) return route.fulfill({ status: 400, json: { code: 400, data: {} } });
    return route.fulfill({ status: 200, json: { code: 200, data: {
      id: '9d11d0cc-5293-47c2-8c0b-3fd25d7f7a5e', name: '联调工程', created_at: 1796029200000,
      ...(cloudVideoLinks && uploads.length >= 5 ? { video_url: linkedVideo } : {}),
    } } });
  });

  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  const trigger = page.getByRole('button', { name: '上传到云端', exact: true });
  await expect(trigger).toBeDisabled();
  await page.getByRole('button', { name: '试用示例', exact: true }).click();
  await page.getByRole('button', { name: '导入网址', exact: true }).click();
  await page.getByLabel('视频网址', { exact: true }).fill(referenceVideo);
  await page.getByRole('button', { name: '载入视频', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出给 IAG' }).click();
  const expected = JSON.parse(await readFile(await (await downloading).path(), 'utf8'));

  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '上传到云端' });
  const video = dialog.getByLabel('关联视频链接');
  await expect(video).toHaveValue(referenceVideo);
  if (!config) {
    await expect(dialog.getByText(/云端上传尚未配置/)).toBeVisible();
    await expect(dialog.getByLabel('登录密钥')).toHaveCount(0);
    await video.fill('https://example.test/audio.mp3');
    await dialog.getByRole('button', { name: '保存视频关联' }).click();
    await expect(video).toBeFocused();
    await expect(dialog.getByText('请填写视频链接。', { exact: true })).toBeVisible();
    await video.fill(linkedVideo);
    await dialog.getByRole('button', { name: '保存视频关联' }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: '保存草稿', exact: true }).click();
    await expect(page.locator('.save-state')).toHaveText('草稿已存本机');
    await page.reload();
    await page.getByRole('button', { name: '继续编辑 色彩排练' }).click();
    await trigger.click();
    await expect(video).toHaveValue(linkedVideo);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: '导出给 IAG' })).toBeEnabled();
    expect(uploads).toHaveLength(0);
    return;
  }
  const submit = dialog.getByRole('button', { name: '确认上传' });
  const account = dialog.getByLabel('IAG 账号（openId）');
  const secret = dialog.getByLabel('登录密钥');
  if (!cloudVideoLinks) {
    await expect(dialog.getByText(/视频链接保存在本机草稿/)).toBeVisible();
    const saveLink = dialog.getByRole('button', { name: '保存视频关联' });
    await video.fill('');
    await saveLink.click();
    await expect(video).toBeFocused();
    await expect(video).toHaveAttribute('aria-invalid', 'true');
    await video.fill(linkedVideo);
    await saveLink.click();
    await expect(page.getByText('视频链接已存到本机草稿。', { exact: true })).toBeVisible();
    expect(uploads).toHaveLength(0);

    const payload = { openId: 'browser-test-owner', secret: 'browser-test-secret', project: expected };
    await account.fill(payload.openId);
    await secret.fill(payload.secret);
    await submit.click();
    await expect(dialog.getByRole('status')).toContainText('已保存到云端「联调工程」');
    await expect(dialog.getByRole('status')).not.toContainText('并关联视频');
    expect(uploads).toEqual([payload]);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(video).toHaveValue(linkedVideo);
    await expect(secret).toHaveValue('');
    await video.fill('');
    await account.fill(payload.openId);
    await secret.fill(payload.secret);
    await submit.click();
    await expect(dialog.getByRole('status')).toContainText('已保存到云端「联调工程」');
    expect(uploads).toEqual([payload, payload]);
    return;
  }
  await video.fill('');
  await submit.click();
  await expect(video).toBeFocused();
  await expect(video).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByRole('button', { name: '使用参考视频' }).click();
  await expect(video).toHaveValue(referenceVideo);
  await submit.click();
  await expect(account).toBeFocused();
  await expect(account).toHaveAttribute('aria-invalid', 'true');
  expect(uploads).toHaveLength(0);

  await video.fill(linkedVideo);
  await account.fill('browser-test-owner');
  await secret.fill('short');
  await submit.click();
  await expect(dialog.getByText('登录密钥须为 12–256 个字符。')).toBeVisible();
  expect(uploads).toHaveLength(0);

  await secret.fill('invalid-dummy-secret');
  await submit.click();
  await expect(dialog.getByRole('status')).toHaveText('账号或登录密钥有误。');
  await expect(submit).toBeEnabled();
  await secret.fill('browser-test-secret');
  await submit.click();
  await expect(dialog.getByRole('status')).toContainText('云端返回的格式有误');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(dialog.getByRole('status')).toContainText('请确认云端接口已支持视频关联');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(dialog.getByRole('status')).toContainText('云端未确认这条视频链接');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(dialog.getByRole('status')).toContainText('已保存到云端「联调工程」');
  await expect(dialog.getByRole('status')).toContainText('「公开到 App」');
  await expect(dialog.getByRole('status')).toContainText('刷新并下载');
  expect(uploads[4]).toEqual({ openId: 'browser-test-owner', secret: 'browser-test-secret', project: { ...expected, video_url: linkedVideo } });
  const adminLink = dialog.getByRole('link', { name: '打开编排管理页' });
  if (config.adminUrl) await expect(adminLink).toHaveAttribute('href', config.adminUrl);
  else await expect(adminLink).toHaveCount(0);
  await expect(secret).toHaveValue('');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(video).toHaveValue(linkedVideo);
  await expect(secret).toHaveValue('');
  await expect(submit).toBeEnabled();
  await dialog.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导出给 IAG' })).toBeEnabled();
  const drafts = await page.evaluate(() => JSON.stringify(localStorage));
  expect(drafts).not.toContain('browser-test-secret');
  expect(drafts).not.toContain('browser-test-owner');
});
