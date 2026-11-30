const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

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
