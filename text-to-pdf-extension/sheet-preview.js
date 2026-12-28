// sheet-preview.js
// Draws the small page on the mat, to scale: real paper shape, margins, columns, text size and line spacing.

const BOX = { w: 128, h: 138, mark: 9 };
const make = (name, attrs) => { const el = document.createElementNS('http://www.w3.org/2000/svg', name); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };
const blend = (color, amount) => `color-mix(in srgb, ${color} ${amount}%, transparent)`;

/** w and h: the paper in centimetres. found: what the open page contains. */
export function drawSheet(svg, config, found, w, h) {
    const k = Math.min((BOX.w - BOX.mark * 2 - 4) / w, (BOX.h - BOX.mark * 2 - 4) / h); // pixels per centimetre
    const pw = w * k, ph = h * k, px = (BOX.w - pw) / 2, py = (BOX.h - ph) / 2, ink = config.textColor;
    const parts = [];
    const box = (x, y, width, height, fill, extra) => { if (width > 0 && height > 0) parts.push(make('rect', { x, y, width, height, fill, ...extra })); };

    // Crop marks, as in the icon.
    const a = 3, b = BOX.mark;
    let marks = '';
    for (const [x, sx] of [[px, -1], [px + pw, 1]]) for (const [y, sy] of [[py, -1], [py + ph, 1]]) marks += `M${x + sx * a} ${y}h${sx * (b - a)}M${x} ${y + sy * a}v${sy * (b - a)}`;
    parts.push(make('path', { d: marks, stroke: 'var(--mark)', 'stroke-width': 1.25, fill: 'none' }));
    box(px, py, pw, ph, config.bgColor);

    const cm = (pt) => pt / 28.35 * k;
    const { top, bottom, left, right } = config.margins, n = config.columnCount, gap = cm(16);
    const colW = (pw - (left + right) * k - (n - 1) * gap) / n, end = py + ph - bottom * k;
    const fromPage = config.fontMode === 'original' || config.fontMode === 'relative';
    const size = cm(Math.max(5, fromPage ? 12 + (config.fontMode === 'relative' ? config.fontScale : 0) : config.fontSize));
    const pitch = Math.max(1.1, size * config.lineHeightMultiplier), bar = Math.max(0.6, size * 0.45);
    let col = 0, y = py + top * k;
    const x = () => px + left * k + col * (colW + gap);
    const room = (height) => { if (y + height <= end) return true; col++; y = py + top * k; return col < n; };

    const line = (share, strong) => { if (!room(pitch)) return false; box(x(), y + (pitch - bar) / 2, colW * share, strong ? bar * 1.35 : bar, strong ? ink : blend(ink, 42)); y += pitch; return true; };
    const block = (height, draw) => { if (height > end - py - top * k || !room(height)) return; draw(x(), y); y += height + pitch * 0.4; };
    const has = (key, on) => on && found[key] !== 0;

    const story = [
        () => line(0.5, true), () => line(1), () => line(0.96), () => line(0.6),
        () => has('math', config.fixMath) && block(pitch * 2, (bx, by) => box(bx + colW * 0.3, by + pitch * 0.6, colW * 0.4, bar * 1.5, ink)),
        () => line(1), () => line(0.93), () => line(0.98), () => line(0.4),
        () => has('code', config.includeCode) && block(pitch * 5, (bx, by) => {
            box(bx, by, colW, pitch * 5, blend(ink, 9));
            [0.45, 0.6, 0.35, 0.2].forEach((s, i) => box(bx + colW * (i % 3 ? 0.12 : 0.05), by + pitch * (i + 0.65), colW * s, bar, blend(ink, 50)));
        }),
        () => line(0.4, true), () => line(1), () => line(0.94), () => line(0.97), () => line(0.7),
        () => has('images', config.includeImages) && block(Math.min(colW * 0.45, ph * 0.18), (bx, by) => {
            const height = Math.min(colW * 0.45, ph * 0.18);
            box(bx + colW * 0.12, by, colW * 0.76, height, blend('#1a5fb4', 28));
            parts.push(make('path', { d: `M${bx + colW * 0.12} ${by + height}l${colW * 0.25} ${-height * 0.6}l${colW * 0.18} ${height * 0.35}l${colW * 0.12} ${-height * 0.2}l${colW * 0.21} ${height * 0.45}z`, fill: blend('#1a5fb4', 55) }));
        }),
        () => line(1), () => line(0.9), () => line(0.55),
        () => has('tables', true) && block(pitch * 4, (bx, by) => {
            box(bx, by, colW, pitch, blend(ink, 14));
            let d = '';
            for (let i = 0; i <= 4; i++) d += `M${bx} ${by + pitch * i}h${colW}`;
            for (let i = 0; i <= 3; i++) d += `M${bx + colW / 3 * i} ${by}v${pitch * 4}`;
            parts.push(make('path', { d, stroke: blend(ink, 40), 'stroke-width': 0.5, fill: 'none' }));
        })
    ];
    if (colW > 4 && end - y > 4) for (let i = 0; col < n && i < 400; i++) story[i % story.length]();
    if (config.showPageNumbers) box(px + pw / 2 - 2, py + ph - Math.max(2.5, bottom * k * 0.5), 4, 1, blend(ink, 60));
    svg.replaceChildren(...parts);
}
