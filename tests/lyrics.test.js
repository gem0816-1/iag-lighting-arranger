import assert from 'node:assert/strict';
import test from 'node:test';
import { exportSheet, makeSheet, parseSheet, resizeSheet, setSheetLyrics } from '../src/cue-sheet.js';
import { exportLyrics, parseLyrics, readLyricsFile } from '../src/lyrics.js';

const ranges = (lyrics) => lyrics.map(({ startMs, endMs, text }) => [startMs, endMs, text]);

test('imports LRC offsets, repeated timestamps, simultaneous lines and blank boundaries', () => {
  const source = '\uFEFF[ti:排练]\r\n[00:03.60][00:01.25]第一句\r\n[00:03.600]合唱\r\n[00:04.6]\r\n[offset:+250]\r\n[00:06]结束';
  const lyrics = parseLyrics(source, 'lrc', 7500);
  assert.deepEqual(ranges(lyrics), [[1000, 3350, '第一句'], [3350, 4350, '第一句'], [3350, 4350, '合唱'], [5750, 7500, '结束']]);
  assert.deepEqual(ranges(parseLyrics(exportLyrics(lyrics, 'lrc'), 'lrc', 8000)), ranges(lyrics));
});

test('round-trips millisecond SRT with overlapping multiline captions', () => {
  const source = '\uFEFF8\r\n00:00:01,005 --> 00:00:04,004\r\n第一行\r\n第二行\r\n\r\n9\r\n00:00:02.500 --> 00:00:03.050\r\n合唱';
  const lyrics = parseLyrics(source, 'srt');
  assert.deepEqual(ranges(lyrics), [[1005, 4004, '第一行\n第二行'], [2500, 3050, '合唱']]);
  const exported = exportLyrics(lyrics, 'srt');
  assert.match(exported, /^1\n00:00:01,005 --> 00:00:04,004\n/);
  assert.deepEqual(ranges(parseLyrics(exported, 'srt')), ranges(lyrics));
});

test('reads Chinese lyrics and refuses malformed or empty imports', async () => {
  const gbk = new File(['[00:01.250]', Uint8Array.of(0xc4, 0xe3, 0xba, 0xc3)], '练习.LRC');
  assert.deepEqual(ranges(await readLyricsFile(gbk, 3000)), [[1250, 3000, '你好']]);
  assert.throws(() => parseLyrics('[00:65.1]无效', 'lrc'), /格式有误/);
  assert.throws(() => parseLyrics('[ar:无时间戳]', 'lrc'), /没有带时间戳/);
  assert.throws(() => parseLyrics('1\n00:00:01,000 --> 00:00:00,990\n无效', 'srt'), /晚于开始时间/);
});

test('extends the editor timeline to cover lyrics and preserves the v1 export schema', () => {
  const lyrics = parseLyrics('1\n00:00:29,900 --> 00:00:31,001\n结尾', 'srt');
  const sheet = setSheetLyrics(makeSheet(), lyrics);
  assert.equal(sheet.duration_frames, 1861);
  assert.throws(() => resizeSheet(sheet, 31), /覆盖最后一句歌词/);
  const exported = parseSheet(exportSheet({ ...sheet, videoUrl: 'https://cdn.example.test/video.mp4' }));
  assert.equal(exported.duration_frames, 1861);
  assert.equal(exported.lyrics, undefined);
  assert.equal(exported.videoUrl, undefined);
});
