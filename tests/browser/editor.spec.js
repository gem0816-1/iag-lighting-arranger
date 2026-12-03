import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

function referenceAudio() {
  const rate = 8000;
  const frames = rate * 6;
  const buffer = Buffer.alloc(44 + frames * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(frames * 2, 40);
  for (let frame = 0; frame < frames; frame += 1) {
    const envelope = Math.exp(-((frame % (rate / 2)) / (rate / 18)));
    const pulse = Math.sin(2 * Math.PI * 180 * frame / rate) * envelope;
    buffer.writeInt16LE(Math.round(pulse * 6000), 44 + frame * 2);
  }
  return { name: '排练节拍.wav', mimeType: 'audio/wav', buffer };
}

async function downloadCue(page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出给 IAG' }).click();
  return download;
}

async function loadReference(page, url) {
  await page.getByRole('button', { name: '导入网址', exact: true }).click();
  await page.getByLabel('视频网址', { exact: true }).fill(url);
  await page.getByRole('button', { name: '载入视频', exact: true }).click();
}

test('opens from a Pages subdirectory and creates a cue in sync with local WAV', async ({ page }, testInfo) => {
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByLabel('选择本地媒体文件').setInputFiles(referenceAudio());
  await expect(page.locator('.waveform path')).toBeVisible();
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await expect.poll(() => page.locator('audio').evaluate((audio) => audio.currentTime)).toBeGreaterThan(0.06);
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const ruler = page.locator('.ruler');
  const bounds = await ruler.boundingBox();
  await ruler.click({ position: { x: bounds.width / 4, y: 15 } });
  await page.getByRole('button', { name: '添加灯效' }).click();
  await expect(page.getByLabel('开始（秒）')).toHaveValue('1.5');
  await page.getByLabel('灯效类型').click();
  await page.getByRole('option', { name: '渐变', exact: true }).click();
  const endColor = page.getByRole('button', { name: '结束颜色', exact: true });
  await endColor.press('Enter');
  await page.locator('.ant-color-picker-presets-color').nth(5).click();
  await expect(endColor).toContainText('#FFF1A3');
  await page.getByRole('heading', { name: '灯效属性' }).click();
  const duration = page.getByLabel('结束（秒）');
  await duration.fill('4.2');
  await duration.press('Enter');
  const down = await downloadCue(page);
  const output = testInfo.outputPath('web-download.iagcue.json');
  await down.saveAs(output);
  expect(down.suggestedFilename()).toBe('未命名编排.iagcue.json');
  const sheet = JSON.parse(await readFile(output, 'utf8'));
  expect(sheet.fps).toEqual({ numerator: 60, denominator: 1 });
  expect(sheet.duration_frames).toBe(360);
  expect(sheet.cues).toEqual([{ start_frame: 90, end_frame: 252, mode: 'gradient', color: '#67E6B1', end_color: '#FFF1A3', brightness: 100 }]);
  expect(requests.filter((url) => !url.startsWith('http://127.0.0.1:4187/') && !url.startsWith('blob:'))).toEqual([]);
  expect(errors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('desktop.png'), fullPage: true });
});

test('opens existing Resolve cues, rejects overlaps, moves cues, and restores the draft', async ({ page }) => {
  const original = {
    version: 1,
    fps: { numerator: 30_000, denominator: 1001 },
    start_frame: 107_892,
    timecode_start: '01:00:00;00',
    timeline_name: '旧工程',
    duration_frames: 300,
    cues: [
      { start_frame: 0, end_frame: 60, mode: 'solid', color: '#67E6B1', brightness: 100 },
      { start_frame: 120, end_frame: 180, mode: 'breathing', color: '#FFAD66', speed: 5, brightness: 80 },
    ],
  };
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  const input = page.getByLabel('选择灯光工程文件');
  await input.setInputFiles({ name: '旧工程.iagcue.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original)) });
  await expect(page.getByLabel('工程名称')).toHaveValue('旧工程');
  const cue = page.getByRole('button', { name: /^呼吸 ·/ });
  await cue.click();
  const start = page.getByLabel('开始（秒）');
  await expect(start).toHaveValue('4.004');
  await start.fill('1');
  await start.press('Enter');
  await expect(page.getByText('灯效时间有重叠。请移到空白处，或先缩短灯效。')).toBeVisible();
  await expect(start).toHaveValue('4.004');

  const box = await cue.boundingBox();
  await page.mouse.move(box.x + 12, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 15, { steps: 6 });
  await page.mouse.up();
  await expect(start).not.toHaveValue('4.004');
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(start).toHaveValue('4.004');
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect(start).not.toHaveValue('4.004');

  const edited = JSON.parse(await readFile(await (await downloadCue(page)).path(), 'utf8'));
  expect(edited.fps).toEqual(original.fps);
  expect(edited.timecode_start).toEqual(original.timecode_start);
  expect(edited.start_frame).toEqual(original.start_frame);
  expect(edited.cues[1].start_frame).toBeGreaterThan(120);
  expect(edited.cues[1].end_frame - edited.cues[1].start_frame).toBe(60);

  await input.setInputFiles({ name: '错误.iagcue.json', mimeType: 'application/json', buffer: Buffer.from('{bad}') });
  await expect(page.getByText('文件不是有效的 JSON。')).toBeVisible();
  await expect(page.locator('.save-state')).toHaveText('草稿已存本机');
  await page.reload();
  await page.getByRole('button', { name: '继续编辑 旧工程' }).click();
  await expect(page.getByLabel('工程名称')).toHaveValue('旧工程');
  await expect(cue).toHaveCount(1);
});

test('keeps all editing controls within a narrow viewport', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByRole('button', { name: '试用示例' }).click();
  await page.getByRole('button', { name: /^渐变 ·/ }).click();
  await expect(page.getByRole('heading', { name: '灯效属性' })).toBeVisible();
  const viewport = await page.evaluate(() => ({ inner: window.innerWidth, width: document.documentElement.scrollWidth }));
  expect(viewport.width).toBe(viewport.inner);
  await expect(page.getByRole('button', { name: '导出给 IAG' })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('mobile.png'), fullPage: true });
});

test('plays and seeks direct HTTPS media and leaves its URL out of the IAG file', async ({ page }) => {
  const source = 'https://media.example.test/clip.wav?sig=fixture';
  const { buffer } = referenceAudio();
  await page.route(source, async (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
    const headers = { 'content-type': 'audio/wav', 'accept-ranges': 'bytes' };
    if (!range) return route.fulfill({ body: buffer, headers });
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), buffer.length - 1) : buffer.length - 1;
    headers['content-range'] = `bytes ${start}-${end}/${buffer.length}`;
    await route.fulfill({ status: 206, body: buffer.subarray(start, end + 1), headers });
  });
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await loadReference(page, source);

  const play = page.getByRole('button', { name: '播放', exact: true });
  await play.click();
  await expect.poll(() => page.locator('audio').evaluate((media) => media.currentTime)).toBeGreaterThan(0.06);
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const ruler = page.locator('.ruler');
  const { width } = await ruler.boundingBox();
  await ruler.click({ position: { x: width / 2, y: 10 } });
  await expect.poll(() => page.locator('audio').evaluate((media) => media.currentTime)).toBeCloseTo(3, 1);
  await page.getByRole('button', { name: '添加灯效' }).click();
  const downloaded = await downloadCue(page);
  const json = await readFile(await downloaded.path(), 'utf8');
  expect(JSON.parse(json).cues[0].start_frame).toBe(180);
  expect(json).not.toContain('media.example.test');
  await page.getByRole('button', { name: '移除参考媒体' }).click();
  await expect(page.locator('audio')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导出给 IAG' })).toBeEnabled();
});

test('embeds Bilibili and locates the editor at the time entered from the video', async ({ page }) => {
  await page.route('https://player.bilibili.com/player.html?*', (route) => route.fulfill({ body: 'Bilibili frame fixture', contentType: 'text/html' }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await loadReference(page, 'https://www.bilibili.com/video/BV1B7411m7LV/?p=2');
  const frame = page.locator('iframe[title="B 站参考视频"]');
  await expect(frame).toHaveAttribute('src', 'https://player.bilibili.com/player.html?bvid=BV1B7411m7LV&p=2&poster=1&autoplay=0&danmaku=0');
  const time = page.getByLabel('B 站视频进度', { exact: true });
  await time.fill('1:60');
  await time.press('Enter');
  await expect(page.getByRole('alert')).toContainText('请输入秒数或视频时间');
  await time.fill('1:15.5');
  await page.getByRole('button', { name: '定位时间轴', exact: true }).click();
  await expect(page.getByLabel('播放位置')).toContainText('01:15.500');
  await page.getByRole('button', { name: '添加灯效' }).click();
  await expect(page.getByLabel('开始（秒）')).toHaveValue('75.5');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('opens the setup page for the current browser from the Bilibili download link', async ({ page }) => {
  await page.route('https://player.bilibili.com/player.html?*', (route) => route.fulfill({ body: 'Bilibili frame fixture', contentType: 'text/html' }));
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await loadReference(page, 'https://www.bilibili.com/video/BV1GJ411x7h7/');
  const agent = await page.evaluate(() => navigator.userAgent);
  const firefox = /Firefox\//.test(agent);
  const browser = firefox ? 'firefox' : /Edg\//.test(agent) ? 'edge' : 'chrome';
  const popup = page.waitForEvent('popup');
  await page.getByRole('link', { name: '下载同步扩展', exact: true }).click();
  const setup = await popup;
  await expect(setup).toHaveURL(new RegExp(`\\?install=${browser}$`));
  await expect(setup.getByRole('heading', { name: '安装 B 站同步扩展' })).toBeVisible();
  const address = firefox ? 'about:debugging#/runtime/this-firefox' : `${browser}://extensions/`;
  await expect(setup.getByLabel('扩展管理地址')).toHaveValue(address);
  await expect(setup.getByRole('link', { name: /^下载 (Firefox|Edge|Chrome) 扩展/ })).toHaveAttribute('href', firefox ? /\.xpi$/ : /\.zip$/);
});

test('switches presets, cuts with the blade, and makes a ripple trim with the pointer', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByRole('button', { name: '试用示例', exact: true }).click();
  await page.keyboard.press('b');
  await expect(page.getByRole('button', { name: '刀片', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const first = page.locator('.cue-block').first();
  const block = await first.boundingBox();
  await first.click({ position: { x: block.width / 2, y: 18 } });
  await expect(page.locator('.cue-block')).toHaveCount(5);
  await expect(page.getByLabel('播放位置')).toContainText('00:01.600');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.cue-block')).toHaveCount(4);

  await page.keyboard.press('Alt+Shift+2');
  await expect(page.locator('.shortcut-preset')).toContainText('Premiere Pro');
  await page.keyboard.press('b');
  await expect(page.getByRole('button', { name: '波纹修剪', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const edge = await first.locator('.cue-edge-end').boundingBox();
  const ruler = await page.locator('.ruler').boundingBox();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 - ruler.width / 15, edge.y + edge.height / 2, { steps: 16 });
  await page.mouse.up();
  await expect(page.getByLabel('结束（秒）')).toHaveValue('2.2');
  await expect(page.getByRole('button', { name: /^渐变 · 00:03\.000/ })).toBeVisible();
  await page.keyboard.press('s');
  await expect(page.getByRole('button', { name: '吸附', exact: true })).toHaveAttribute('aria-pressed', 'false');

  await page.keyboard.press('Alt+Shift+3');
  await expect(page.locator('.shortcut-preset')).toContainText('Final Cut Pro');
  await page.keyboard.press('a');
  await expect(page.getByRole('button', { name: '选择', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.cue-block')).toHaveCount(3);
  await expect(page.locator('.save-state')).toHaveText('草稿已存本机');
  await page.reload();
  await page.getByRole('button', { name: '继续编辑 色彩排练' }).click();
  await expect(page.locator('.shortcut-preset')).toContainText('Final Cut Pro');
});

test('follows the Bilibili bridge in both directions and retains existing cues', async ({ page }) => {
  const frameCode = `
    window.addEventListener('message', (event) => {
      if (event.data?.type !== 'iag-bilibili-sync-v1') return;
      const [port] = event.ports;
      let state = { type: 'state', duration: 120, time: 0, paused: true, ended: false, running: false, rate: 1, command: 0 };
      window.reportVideo = (fields) => { state = { ...state, ...fields }; port.postMessage(state); };
      window.receivedCommands = [];
      port.onmessage = ({ data }) => {
        window.receivedCommands.push(data.type);
        if (data.type === 'disconnect') return;
        if (data.type === 'seek') window.reportVideo({ time: data.time, command: data.id });
        if (data.type === 'play') window.reportVideo({ paused: false, running: true, command: data.id });
        if (data.type === 'pause') window.reportVideo({ paused: true, running: false, command: data.id });
        port.postMessage({ type: 'result', id: data.id, ok: true });
      };
      port.postMessage({ type: 'connected' });
      window.reportVideo({});
    });
  `;
  await page.route('https://player.bilibili.com/player.html?*', (route) => route.fulfill({
    body: `<body><script>${frameCode}</script></body>`,
    contentType: 'text/html',
  }));
  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await page.getByRole('button', { name: '添加灯效', exact: true }).click();
  await loadReference(page, 'https://www.bilibili.com/video/BV1GJ411x7h7/');
  await expect(page.getByText('B 站已自动同步')).toBeVisible();
  await expect(page.getByLabel('播放位置')).toContainText('/ 02:00.000');
  await expect(page.locator('.cue-block')).toHaveCount(1);
  await expect(page.getByLabel('B 站视频进度', { exact: true })).toHaveCount(0);

  const frameBody = page.frameLocator('iframe[title="B 站参考视频"]').locator('body');
  await frameBody.evaluate(() => window.reportVideo({ time: 11, paused: false, running: true }));
  await expect(page.getByRole('button', { name: '暂停', exact: true })).toBeVisible();
  await expect(page.getByLabel('播放位置')).toContainText('00:11.');
  await frameBody.evaluate(() => window.reportVideo({ time: 12.5, paused: true, running: false }));
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeVisible();
  await expect(page.getByLabel('播放位置')).toContainText('00:12.500');
  await frameBody.evaluate(() => window.reportVideo({ time: 20 }));
  await expect(page.getByLabel('播放位置')).toContainText('00:20.000');

  const ruler = page.locator('.ruler');
  const box = await ruler.boundingBox();
  await ruler.click({ position: { x: box.width / 2, y: 10 } });
  const time = page.getByLabel('播放位置').locator('strong');
  const chosen = await time.textContent();
  const [minutes, seconds] = chosen.split(':').map(Number);
  expect(Math.abs(minutes * 60 + seconds - 60)).toBeLessThan(0.2);
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await expect.poll(() => frameBody.evaluate(() => window.receivedCommands)).toEqual(['seek', 'play', 'pause']);
  await expect(time).toHaveText(chosen);
});

test('uses the YouTube clock when duration arrives after play and handles blocked videos', async ({ page }) => {
  await page.route('https://www.youtube.com/embed/**', (route) => route.fulfill({ body: 'YouTube frame fixture', contentType: 'text/html' }));
  await page.addInitScript(() => {
    class FakePlayer {
      constructor(frame, { events }) {
        this.frame = frame;
        this.events = events;
        this.duration = 0;
        this.position = 0;
        this.state = -1;
        window.testYouTubePlayer = this;
        queueMicrotask(() => events.onReady({ target: this }));
      }
      getDuration() { return this.duration; }
      getPlayerState() { return this.state; }
      getCurrentTime() { return this.state === 1 ? this.position + (performance.now() - this.started) / 1000 : this.position; }
      seekTo(seconds) { this.position = seconds; this.started = performance.now(); }
      cueVideoById({ startSeconds }) { this.seekTo(startSeconds); this.state = 5; }
      playVideo() {
        this.started = performance.now();
        this.duration = 126;
        this.state = 1;
        queueMicrotask(() => this.events.onStateChange({ data: 1 }));
      }
      pauseVideo() {
        if (this.state !== 1) return;
        this.position = this.getCurrentTime();
        this.state = 2;
        queueMicrotask(() => this.events.onStateChange({ data: 2 }));
      }
      destroy() { this.frame.remove(); }
    }
    window.YT = { Player: FakePlayer };
  });

  await page.goto('./');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  await loadReference(page, 'https://youtu.be/M7lc1UVf-VE');
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await expect(page.getByLabel('播放位置')).toContainText('/ 02:06.000');
  await expect.poll(() => page.evaluate(() => window.testYouTubePlayer.getCurrentTime())).toBeGreaterThan(0.05);
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  const ruler = page.locator('.ruler');
  const { width } = await ruler.boundingBox();
  await ruler.click({ position: { x: width / 2, y: 10 } });
  const displayed = await page.getByLabel('播放位置').locator('strong').textContent();
  const [minutes, seconds] = displayed.split(':').map(Number);
  const chosen = minutes * 60 + seconds;
  expect(Math.abs(chosen - 63)).toBeLessThan(0.2);
  await expect.poll(() => page.evaluate(() => window.testYouTubePlayer.getCurrentTime())).toBeCloseTo(chosen, 3);

  await page.evaluate(() => window.testYouTubePlayer.events.onError({ data: 101 }));
  await expect(page.getByText('这条 YouTube 视频限制了站外播放。请换一条允许嵌入的视频。')).toBeVisible();
  await expect(page.getByRole('link', { name: '打开原视频' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=M7lc1UVf-VE');
});
