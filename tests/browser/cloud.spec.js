import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cloudUploadConfig } from '../../src/cloud-upload.js';

test('uploads the exported project and explains publication when cloud upload is configured', async ({ page }) => {
  const uploads = [];
  const config = cloudUploadConfig(process.env.VITE_IAG_CLOUD_URL, 'http://127.0.0.1:4187/iag-lighting-arranger/');
  await page.route('**/api/arrangements/upload', async (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.url()).toBe(config?.uploadUrl);
    expect(request.headers()['content-type']).toBe('application/json; charset=utf-8');
    expect(request.headers().authorization).toBeUndefined();
    expect(request.headers().cookie).toBeUndefined();
    uploads.push(request.postDataJSON());
    if (uploads.length === 1) return route.fulfill({ status: 401, json: { code: 401, data: {} } });
    if (uploads.length === 2) return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>Website</html>' });
    return route.fulfill({ status: 200, json: { code: 200, data: {
      id: '9d11d0cc-5293-47c2-8c0b-3fd25d7f7a5e', name: '联调工程', created_at: 1796029200000,
    } } });
  });

  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  const trigger = page.getByRole('button', { name: '上传到云端', exact: true });
  await expect(trigger).toBeDisabled();
  await page.getByRole('button', { name: '试用示例', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出给 IAG' }).click();
  const expected = JSON.parse(await readFile(await (await downloading).path(), 'utf8'));

  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '上传到云端' });
  if (!config) {
    await expect(dialog.getByText(/云端上传尚未配置/)).toBeVisible();
    await expect(dialog.getByLabel('登录密钥')).toHaveCount(0);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: '导出给 IAG' })).toBeEnabled();
    expect(uploads).toHaveLength(0);
    return;
  }
  const submit = dialog.getByRole('button', { name: '确认上传' });
  const account = dialog.getByLabel('IAG 账号（openId）');
  const secret = dialog.getByLabel('登录密钥');
  await submit.click();
  await expect(account).toBeFocused();
  await expect(account).toHaveAttribute('aria-invalid', 'true');
  expect(uploads).toHaveLength(0);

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
  await expect(dialog.getByRole('status')).toContainText('已保存到云端「联调工程」');
  await expect(dialog.getByRole('status')).toContainText('「公开到 App」');
  await expect(dialog.getByRole('status')).toContainText('刷新并下载');
  expect(uploads[2]).toEqual({ openId: 'browser-test-owner', secret: 'browser-test-secret', project: expected });
  const adminLink = dialog.getByRole('link', { name: '打开编排管理页' });
  if (config.adminUrl) await expect(adminLink).toHaveAttribute('href', config.adminUrl);
  else await expect(adminLink).toHaveCount(0);
  await expect(secret).toHaveValue('');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('button', { name: '导出给 IAG' })).toBeEnabled();
  const drafts = await page.evaluate(() => JSON.stringify(localStorage));
  expect(drafts).not.toContain('browser-test-secret');
  expect(drafts).not.toContain('browser-test-owner');
});
