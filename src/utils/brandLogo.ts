export function buildAveslutionIconSvg(highlightHex = '#60a5fa'): string {
  const safeHighlight = /^#[0-9a-f]{6}$/i.test(highlightHex) ? highlightHex : '#60a5fa';
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 28 28" fill="none">',
    '  <rect width="28" height="28" rx="7" fill="#0f172a" />',
    '  <path d="M7 19.5L13.4 7.5C13.7 6.95 14.48 6.98 14.74 7.55L18.1 14.9C16.2 14.15 13.7 14.35 11.4 15.8L9.5 19.5H7Z" fill="#ffffff" />',
    `  <path d="M12.9 18.6C14.7 16.9 17.5 16.4 21 17.6L19.4 20.5C17.1 19.6 15.0 19.6 12.9 20.5V18.6Z" fill="${safeHighlight}" />`,
    '</svg>',
  ].join('\n');
}

export function buildAveslutionLockupSvg(
  highlightHex = '#60a5fa',
  accentHex = '#1d4ed8'
): string {
  const safeHighlight = /^#[0-9a-f]{6}$/i.test(highlightHex) ? highlightHex : '#60a5fa';
  const safeAccent = /^#[0-9a-f]{6}$/i.test(accentHex) ? accentHex : '#1d4ed8';
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="560" height="128" viewBox="0 0 280 64" fill="none">',
    '  <g transform="translate(8, 10) scale(1.57)">',
    '    <rect width="28" height="28" rx="7" fill="#0f172a" />',
    '    <path d="M7 19.5L13.4 7.5C13.7 6.95 14.48 6.98 14.74 7.55L18.1 14.9C16.2 14.15 13.7 14.35 11.4 15.8L9.5 19.5H7Z" fill="#ffffff" />',
    `    <path d="M12.9 18.6C14.7 16.9 17.5 16.4 21 17.6L19.4 20.5C17.1 19.6 15.0 19.6 12.9 20.5V18.6Z" fill="${safeHighlight}" />`,
    '  </g>',
    '  <text x="68" y="40" fill="#0f172a" font-family="Plus Jakarta Sans, Inter, system-ui, -apple-system, sans-serif" font-size="24" font-weight="700" letter-spacing="-0.03em">Aveslution</text>',
    '  <line x1="196" y1="22" x2="196" y2="42" stroke="#cbd5e1" stroke-width="1.5" />',
    `  <text x="208" y="39" fill="${safeAccent}" font-family="Plus Jakarta Sans, Inter, system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" letter-spacing="-0.01em">Voice</text>`,
    '</svg>',
  ].join('\n');
}
