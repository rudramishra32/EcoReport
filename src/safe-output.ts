// Defend exported spreadsheet cells even when values begin with whitespace/control characters.
export function csvCell(value: unknown) {
  const raw = String(value ?? '')
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw
  return '"' + safe.replace(/"/g, '""') + '"'
}

export function safeMapLink(value: string | null | undefined): string | undefined {
  if (!value || value.length > 2048) return
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return
    if (((url.hostname === 'google.com' || url.hostname === 'www.google.com') && /^\/maps(?:\/|$)/.test(url.pathname)) || url.hostname === 'maps.google.com' || url.hostname === 'maps.app.goo.gl' || (url.hostname === 'goo.gl' && /^\/maps(?:\/|$)/.test(url.pathname))) return url.href
  } catch { /* invalid URL */ }
}
