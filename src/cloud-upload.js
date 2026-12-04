import { parseReferenceLink } from './reference-links.js';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function arrangementVideoUrl(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('请填写与灯效对应的视频链接。');
  const reference = parseReferenceLink(value);
  if (reference.kind === 'audio') throw new Error('请填写视频链接。');
  if (reference.url.length > 2048) throw new Error('视频链接最长为 2048 个字符。');
  return reference.url;
}

export function cloudUploadConfig(configuredBase, pageUrl) {
  const value = configuredBase?.trim();
  if (!value || value.startsWith('//')) return null;
  const sameOriginPath = value.startsWith('/');
  if (!sameOriginPath && !/^https?:\/\//i.test(value)) return null;

  try {
    const page = new URL(pageUrl);
    const base = sameOriginPath ? new URL(value, page.origin) : new URL(value);
    const localTest = base.protocol === 'http:' && LOOPBACK.has(base.hostname) && LOOPBACK.has(page.hostname);
    if ((sameOriginPath && base.origin !== page.origin) ||
        (base.protocol !== 'https:' && !localTest) || base.username || base.password || base.search || base.hash) {
      return null;
    }
    base.pathname = `${base.pathname.replace(/\/+$/, '')}/`;
    return {
      uploadUrl: new URL('api/arrangements/upload', base).href,
      adminUrl: sameOriginPath ? null : new URL('/iag-admin/', base).href,
    };
  } catch {
    return null;
  }
}
