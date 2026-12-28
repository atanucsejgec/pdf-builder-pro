// text-layout.js
// Turns styled runs into measured lines. Characters the PDF standard fonts have are kept as real, selectable text;
// everything else (Bengali, Hindi, Chinese, Arabic, emoji, √ ≤ → α ...) is drawn by the browser's own fonts.

import { CHARS, WIDTHS } from './font-widths.js';

const BROWSER_FONTS = {
    helvetica: 'Arial, "Liberation Sans", "Noto Sans", sans-serif',
    times: '"Times New Roman", "Liberation Serif", "Noto Serif", serif',
    courier: '"Courier New", "Liberation Mono", "Noto Sans Mono", monospace'
};
const NO_SPACES = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3000-\u30FF\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/; // scripts written without spaces
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
export const MATH_GAP = 0.07; // breathing room on each side of a formula, in em
const known = new Set(CHARS);
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const wordParts = new Intl.Segmenter(undefined, { granularity: 'word' });

const tables = {};
function widthTable(font, style) {
    const key = `${font}-${font === 'helvetica' ? style.replace('italic', '') || 'normal' : style}`;
    return tables[key] ||= new Map(WIDTHS[key].split(' ').map((w, i) => [CHARS[i], +w / 1000]));
}

const pen = document.createElement('canvas').getContext('2d');
const cssFont = (st, px) => `${st.style.includes('italic') ? 'italic ' : ''}${st.style.includes('bold') ? 'bold ' : ''}${px}px ${BROWSER_FONTS[st.font]}`;
const measured = new Map();

/** Width of text in points. drawn = painted by the browser instead of a PDF font. */
export function textWidth(text, st, drawn) {
    if (!drawn) {
        if (st.font === 'courier') return text.length * 0.6 * st.size;
        const table = widthTable(st.font, st.style);
        let w = 0;
        for (const ch of text) w += table.get(ch) ?? 0.5;
        return w * st.size;
    }
    const key = `${st.font}|${st.style}|${text}`;
    let em = measured.get(key);
    if (em === undefined) { pen.font = cssFont(st, 100); measured.set(key, em = pen.measureText(text).width / 100); }
    return em * st.size;
}

/** Splits text into stretches that are either all PDF-font characters or all browser-drawn. */
export function splitDrawable(text) {
    let plain = true;
    for (const ch of text) if (!known.has(ch)) { plain = false; break; }
    if (plain) return [{ text, drawn: false }];
    const out = [];
    for (const { segment } of graphemes.segment(text)) {
        const drawn = segment.length > 1 || !known.has(segment);
        const last = out[out.length - 1];
        if (last && last.drawn === drawn) last.text += segment; else out.push({ text: segment, drawn });
    }
    return out;
}

const sameLook = (a, b) => a.st.key === b.st.key && a.drawn === b.drawn;

/** Runs -> unbreakable words. Each word: { atoms, w, space (width of the space before it), br } */
function toWords(runs, styleFor, allDrawn) {
    const words = [];
    let glue = false, pendingSpace = null;
    const start = () => { const word = { atoms: [], w: 0, space: 0 }; if (pendingSpace) { word.space = pendingSpace.w; word.spaceSt = pendingSpace.st; } pendingSpace = null; words.push(word); return word; };
    const add = (atom, fresh) => { const word = !fresh && glue && !pendingSpace && words.length ? words[words.length - 1] : start(); word.atoms.push(atom); word.w += atom.w; glue = true; };
    for (const run of runs) {
        if (run.br) { words.push({ br: true, atoms: [], w: 0, space: 0 }); glue = false; pendingSpace = null; continue; }
        const st = styleFor(run);
        if (run.img) {
            const { w, h, depth } = run.em, size = st.size;
            add({ img: run.img, w: w * size + size * MATH_GAP * 2, h: h * size, depth: depth * size, st });
            continue;
        }
        for (const chunk of run.text.split(/( +)/)) {
            if (!chunk) continue;
            if (chunk[0] === ' ') { pendingSpace = { w: textWidth(' ', st, allDrawn), st }; continue; }
            const pieces = NO_SPACES.test(chunk) ? [...wordParts.segment(chunk)].reduce((list, s) => {
                if (list.length && !s.isWordLike) list[list.length - 1] += s.segment; else list.push(s.segment); // punctuation stays with its word
                return list;
            }, []) : [chunk];
            pieces.forEach((piece, i) => (allDrawn ? [{ text: piece, drawn: true }] : splitDrawable(piece)).forEach((part, j) =>
                add({ ...part, st, w: textWidth(part.text, st, part.drawn) }, i > 0 && j === 0)));
        }
    }
    return words;
}

/** Cuts a word that is wider than a whole line into pieces that fit. */
function breakWord(word, first, width) {
    const out = [];
    let piece = { atoms: [], w: 0, space: word.space, spaceSt: word.spaceSt }, room = first;
    const next = () => { if (piece.atoms.length) out.push(piece); piece = { atoms: [], w: 0, space: 0 }; room = width; };
    for (const atom of word.atoms) {
        if (atom.img) {
            if (piece.w + atom.w > room) next();
            if (atom.w > width) { const k = width / atom.w; atom.w *= k; atom.h *= k; atom.depth *= k; }
            piece.atoms.push(atom); piece.w += atom.w;
            continue;
        }
        let part = null;
        for (const { segment } of graphemes.segment(atom.text)) {
            const w = textWidth(segment, atom.st, atom.drawn);
            if (piece.w + w > room && piece.atoms.length) { next(); part = null; }
            if (!part) piece.atoms.push(part = { ...atom, text: '', w: 0 });
            part.text += segment; part.w += w; piece.w += w;
        }
    }
    if (piece.atoms.length) out.push(piece);
    return out;
}

/**
 * Lays runs out in lines no wider than width.
 * Each line: { atoms: [{ x, w, text | img, drawn, st }], w, asc, desc, rtl }
 */
export function layoutRuns(runs, width, styleFor, lineHeight, baseSize) {
    const sample = runs.map(r => r.text || '').join('');
    const rtl = RTL.test(sample.match(/\p{L}/u)?.[0] || '');
    const queue = toWords(runs, styleFor, rtl);
    const lines = [];
    let line = null;
    const begin = () => { line = { words: [], w: 0 }; lines.push(line); };
    begin();
    for (let i = 0; i < queue.length; i++) {
        const word = queue[i];
        if (word.br) { begin(); continue; }
        const space = line.words.length ? word.space : 0;
        if (line.w + space + word.w <= width + 0.01) { line.words.push(word); line.w += space + word.w; continue; }
        if (word.w > width) {
            const left = width - line.w - space;
            const pieces = breakWord(word, line.words.length && left > width * 0.3 ? left : width, width);
            queue.splice(i, 1, ...pieces);
            if (line.words.length && !(left > width * 0.3)) begin();
            line.words.push(queue[i]); line.w += (line.words.length > 1 ? space : 0) + queue[i].w;
            if (pieces.length > 1) begin();
            continue;
        }
        begin(); line.words.push(word); line.w = word.w;
    }

    return lines.map(({ words }) => {
        const atoms = [];
        words.forEach((word, n) => word.atoms.forEach((a, k) => {
            const atom = { ...a }, last = atoms[atoms.length - 1];
            const gap = n > 0 && k === 0 && word.space > 0;
            const joins = last && !last.img && !atom.img && sameLook(last, atom) && (!gap || word.spaceSt.key === atom.st.key);
            if (joins) {
                last.text += (gap ? ' ' : '') + atom.text;
                last.w = textWidth(last.text, last.st, last.drawn);
            } else { atom.gap = gap ? word.space : 0; atoms.push(atom); }
        }));
        let x = 0, asc = 0, desc = 0;
        for (const a of atoms) {
            x += a.gap; a.x = x; x += a.w;
            const size = a.st.lineSize, lead = size * (lineHeight - 1) / 2;
            asc = Math.max(asc, 0.78 * size + lead, a.img ? a.h - a.depth + 1 : 0);
            desc = Math.max(desc, 0.22 * size + lead, a.img ? a.depth + 1 : 0);
        }
        if (!atoms.length) { asc = 0.78 * baseSize * lineHeight; desc = 0.22 * baseSize * lineHeight; }
        if (rtl) for (const a of atoms) a.x = x - a.x - a.w;
        return { atoms, w: x, asc, desc, h: asc + desc, rtl };
    });
}

/** Widest word and full unwrapped width, for sizing table columns. */
export function measureRuns(runs, styleFor) {
    let min = 0, max = 0, line = 0;
    for (const word of toWords(runs, styleFor, false)) {
        if (word.br) { line = 0; continue; }
        min = Math.max(min, word.w);
        line += (line ? word.space : 0) + word.w;
        max = Math.max(max, line);
    }
    return { min, max };
}

/** Paints text the PDF fonts cannot show. Returns a picture plus where it sits relative to the text's origin. */
export function paintText(text, st, rtl) {
    const scale = st.size > 18 ? 3 : 4.5; // pixels per point: about 325 dpi
    const px = st.size * scale;
    pen.font = cssFont(st, px);
    const m = pen.measureText(text);
    const left = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + 2, asc = Math.ceil(m.actualBoundingBoxAscent) + 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, left + Math.ceil(Math.max(m.width, m.actualBoundingBoxRight)) + 2);
    canvas.height = Math.max(1, asc + Math.ceil(m.actualBoundingBoxDescent) + 2);
    const c = canvas.getContext('2d');
    c.font = cssFont(st, px); c.fillStyle = st.color; c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillText(text, left, asc);
    return { src: canvas.toDataURL('image/png'), dx: -left / scale, dy: -asc / scale, w: canvas.width / scale, h: canvas.height / scale };
}
