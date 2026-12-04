export const MAX_LYRIC_MS = 86_400_000;
export const MAX_LYRIC_TEXT = 2_000;
const MAX_LYRICS = 5_000;
const MAX_LYRIC_FILE_BYTES = 2 * 1024 * 1024;
const LRC_STAMP = /^\[(\d{1,4}):([0-5]\d)(?:[.:](\d{1,3}))?\][ \t]*/;
const LRC_OFFSET = /^[ \t]*\[offset:[ \t]*([+-]?\d{1,9})[ \t]*\][ \t]*$/im;
const SRT_STAMP = '(\\d{1,2}):([0-5]\\d):([0-5]\\d)[,.](\\d{3})';
const SRT_RANGE = new RegExp(`^${SRT_STAMP}\\s*-->\\s*${SRT_STAMP}(?:[ \\t]+.*)?$`);
let nextId = 0;

export function makeLyric({ startMs, endMs, text, id }) {
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs <= startMs || endMs > MAX_LYRIC_MS) {
    throw new Error('歌词结束时间须晚于开始时间，并在 24 小时内。');
  }
  const words = typeof text === 'string' ? text.replace(/\r\n?/g, '\n').split('\n').filter((line) => line.trim()).join('\n').trim() : '';
  if (!words || words.length > MAX_LYRIC_TEXT) throw new Error('请输入 1–2000 字的歌词。');
  return { id: id ?? ++nextId, startMs, endMs, text: words };
}

export function sortLyrics(lyrics) {
  if (lyrics.length > MAX_LYRICS) throw new Error('歌词轨最多支持 5000 段。');
  return lyrics.toSorted((left, right) => left.startMs - right.startMs);
}

export function lyricEndMs(lyrics) {
  return lyrics.reduce((end, lyric) => Math.max(end, lyric.endMs), 0);
}

function parseLrc(source, durationMs) {
  const offset = Number(LRC_OFFSET.exec(source)?.[1] ?? 0);
  const rows = [];
  for (let line of source.split('\n')) {
    line = line.trim();
    const times = [];
    let match;
    while ((match = LRC_STAMP.exec(line))) {
      const [, minutes, seconds, fraction = ''] = match;
      const ms = Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(fraction.padEnd(3, '0')) - offset;
      if (ms > MAX_LYRIC_MS) throw new Error('LRC 时间戳超出 24 小时。');
      times.push(Math.max(0, ms));
      if (rows.length + times.length > MAX_LYRICS * 2) throw new Error('LRC 的时间戳过多。');
      line = line.slice(match[0].length);
    }
    if (/^\[\d+:/.test(line)) throw new Error('LRC 时间戳格式有误，例如 [01:23.45]。');
    for (const startMs of new Set(times)) rows.push({ startMs, text: line });
  }
  rows.sort((left, right) => left.startMs - right.startMs);
  const lyrics = [];
  let nextStart = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const { startMs, text } = rows[index];
    if (!text) continue;
    nextStart = Math.max(index + 1, nextStart);
    while (rows[nextStart]?.startMs === startMs) nextStart += 1;
    const endMs = rows[nextStart]?.startMs ?? Math.min(MAX_LYRIC_MS, durationMs > startMs ? durationMs : startMs + 2000);
    lyrics.push(makeLyric({ startMs, endMs, text }));
  }
  return lyrics;
}

function timeInMs(hours, minutes, seconds, milliseconds) {
  return ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + Number(milliseconds);
}

function parseSrt(source) {
  return source.trim().split(/\n[ \t]*\n+/).map((block, index) => {
    const lines = block.trimStart().split('\n');
    if (/^\d+$/.test(lines[0]?.trim())) lines.shift();
    const range = SRT_RANGE.exec(lines.shift()?.trim());
    if (!range) throw new Error(`SRT 第 ${index + 1} 段的时间格式有误。`);
    return makeLyric({ startMs: timeInMs(...range.slice(1, 5)), endMs: timeInMs(...range.slice(5, 9)), text: lines.join('\n') });
  });
}

export function parseLyrics(source, format, durationMs) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.trim()) throw new Error('歌词文件为空。');
  const lyrics = sortLyrics(format === 'lrc' ? parseLrc(text, durationMs) : parseSrt(text));
  if (!lyrics.length) throw new Error('文件中没有带时间戳的歌词。');
  return lyrics;
}

export async function readLyricsFile(file, durationMs) {
  const format = /\.(lrc|srt)$/i.exec(file.name)?.[1].toLowerCase();
  if (!format) throw new Error('请选择 .lrc 或 .srt 歌词文件。');
  if (file.size > MAX_LYRIC_FILE_BYTES) throw new Error('歌词文件须小于 2 MiB。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let source;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) source = new TextDecoder('utf-16le').decode(bytes);
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) source = new TextDecoder('utf-16be').decode(bytes);
  else {
    try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { source = new TextDecoder('gb18030').decode(bytes); }
  }
  return parseLyrics(source, format, durationMs);
}

function timestamp(ms, format) {
  const pad = (value, length = 2) => String(value).padStart(length, '0');
  const minutes = Math.floor(ms / 60_000);
  const seconds = pad(Math.floor(ms / 1000) % 60);
  const fraction = pad(ms % 1000, 3);
  return format === 'srt' ? `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:${seconds},${fraction}`
    : `[${pad(minutes)}:${seconds}.${fraction}]`;
}

export function exportLyrics(lyrics, format) {
  if (format === 'srt') {
    return lyrics.map(({ startMs, endMs, text }, index) => (
      `${index + 1}\n${timestamp(startMs, 'srt')} --> ${timestamp(endMs, 'srt')}\n${text}\n`
    )).join('\n');
  }
  const lines = [];
  let end = null;
  for (const { startMs, endMs, text } of lyrics) {
    if (end !== null && end < startMs) lines.push(timestamp(end, 'lrc'));
    lines.push(`${timestamp(startMs, 'lrc')}${text.replace(/\n/g, ' / ')}`);
    end = Math.max(end ?? 0, endMs);
  }
  if (end !== null) lines.push(timestamp(end, 'lrc'));
  return lines.length ? `${lines.join('\n')}\n` : '';
}
