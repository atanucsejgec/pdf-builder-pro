// blocks.js
// Small helpers shared by the PDF and Word writers.

const toRgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const luminance = (hex) => { const [r, g, b] = toRgb(hex).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

export const mix = (a, b, amount) => { const x = toRgb(a), y = toRgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * amount)); };

/** Moves a colour towards black (or white on a dark page) until it reads well on back. */
export function readable(color, back, target = 4.5) {
    const m = String(color).match(/[\d.]+/g);
    let hex = String(color).startsWith('#') ? color : m && /^rgb/.test(color) ? toHex(m.slice(0, 3).map(Number)) : null;
    if (!hex) return null; // oklch() and friends: leave to the text colour
    const goal = luminance(back) > 0.4 ? '#000000' : '#ffffff';
    for (let i = 0; i < 20 && contrast(hex, back) < target; i++) hex = mix(hex, goal, 0.1);
    return hex;
}

export const HEADING_SCALE = { h1: 1.55, h2: 1.3, h3: 1.15, h4: 1.05, h5: 1, h6: 1 };
export const SPEAKER_COLOR = { You: '#1a5fb4', Ai: '#1c7048' };

/** Font size in points for a run, following the popup's size mode. */
export function sizeOf(run, kind, config) {
    let size = config.fontSize;
    if (config.fontMode === 'original') size = run.size || 12;
    else if (config.fontMode === 'relative') size = (run.size || 12) + config.fontScale;
    else if (config.fontMode !== 'uniform') size = config.fontSize * (HEADING_SCALE[kind] || 1);
    return Math.max(5, Math.min(72, size));
}

/** Joins a speaker label to the paragraph after it, so it does not cost a line of its own. */
export function withSpeakers(blocks) {
    const out = [];
    for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i], next = blocks[i + 1];
        if (b.type !== 'speaker') { out.push(b); continue; }
        const label = { text: `${b.who}: `, b: true, who: b.who, size: next?.runs?.find(r => r.size)?.size || 12 };
        const turn = b.who === 'You' && out.length > 0;
        if (next?.type === 'para' && next.kind === 'p' && !next.marker && !next.quote) { out.push({ ...next, runs: [label, ...next.runs], turn, who: b.who }); i++; }
        else out.push({ type: 'para', kind: 'p', indent: 0, quote: 0, runs: [{ ...label, text: `${b.who}:` }], turn, who: b.who, keepNext: true });
    }
    return out;
}

const SITE_ENDING = /\s*[-|–—·]\s*(ChatGPT|Claude|Gemini|Google Gemini|Grok|DeepSeek|Perplexity|Copilot|Microsoft Copilot|Poe|Mistral|Le Chat)\s*$/i;
const NO_TITLE = /^(ChatGPT|Claude|Gemini|Google Gemini|Grok|DeepSeek|Perplexity|Copilot|Microsoft Copilot|New chat|Untitled|localhost.*)?$/i;

export const cleanTitle = (title) => { const t = (title || '').replace(/^\(\d+\+?\)\s*/, '').replace(SITE_ENDING, '').trim(); return NO_TITLE.test(t) ? '' : t; };
export const safeFilename = (name) => name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 120).trim();

export function dataUrlBytes(src) {
    const comma = src.indexOf(',');
    return { type: src.slice(5, comma).split(';')[0], bytes: Uint8Array.from(atob(src.slice(comma + 1)), c => c.charCodeAt(0)) };
}
