// pdf-generator.js
import { MATH_GAP, layoutRuns, measureRuns, paintText, splitDrawable, textWidth } from './text-layout.js';
import { mix, readable, sizeOf, withSpeakers, SPEAKER_COLOR } from './blocks.js';

const CM = 72 / 2.54;
const COLUMN_GAP = 16;
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Short columns get the width they want; the long ones share the rest. */
function shareWidth(min, max, total) {
    const widths = Array(min.length).fill(0);
    let open = min.map((_, i) => i), left = total;
    for (let again = true; again && open.length;) {
        again = false;
        for (const i of open) {
            const others = open.reduce((n, j) => n + (j === i ? 0 : min[j]), 0);
            if (max[i] <= left / open.length && max[i] + others <= left) { widths[i] = max[i]; left -= max[i]; open = open.filter(j => j !== i); again = true; break; }
        }
    }
    const lo = open.reduce((n, i) => n + min[i], 0), hi = open.reduce((n, i) => n + max[i], 0);
    const k = hi > lo ? (left - lo) / (hi - lo) : 0;
    for (const i of open) widths[i] = min[i] + (max[i] - min[i]) * k;
    return widths;
}

/**
 * Builds the PDF. pictures: Map of id -> data URL. onProgress gets a number from 0 to 1.
 * Resolves to { blob, pages }.
 */
export async function generatePDF(blocks, pictures, config, onProgress = () => {}) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: config.orientation, unit: 'pt', format: config.paperSize, compress: true, putOnlyUsedFonts: true });
    doc.setProperties({ title: config.title || config.filename, creator: 'PDF Builder Pro' });

    const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
    const left = config.margins.left * CM, top = config.margins.top * CM, bottom = pageH - config.margins.bottom * CM;
    const columns = Math.max(1, config.columnCount);
    const colW = (pageW - left - config.margins.right * CM - (columns - 1) * COLUMN_GAP) / columns;
    const colH = bottom - top;
    if (colW < 72 || colH < 80) throw new Error('The margins leave no room for text. Make them smaller.');

    const S = config.fontSize, LH = config.lineHeightMultiplier;
    const paper = config.bgColor, inkColor = config.textColor;
    const tint = mix(paper, inkColor, 0.055), hairline = mix(paper, inkColor, 0.28), soft = mix(paper, inkColor, 0.62);

    // -------------------------------------------------------- pages and columns
    let column = 0, y = top, fresh = true, owed = 0; // owed: space the last block wants below it
    const colX = () => left + column * (colW + COLUMN_GAP);
    const paintPaper = () => { if (paper.toLowerCase() !== '#ffffff') { doc.setFillColor(paper); doc.rect(0, 0, pageW, pageH, 'F'); } };
    const nextColumn = () => {
        if (++column >= columns) { doc.addPage(); paintPaper(); column = 0; }
        y = top; fresh = true; owed = 0;
    };
    const need = (h) => { if (!fresh && y + h > bottom + 0.01) nextColumn(); };
    const space = (before, after) => { if (!fresh) y += Math.max(before, owed); owed = after; };
    paintPaper();

    // --------------------------------------------------------------- drawing
    const styleFor = (kind, scale = 1) => (run) => {
        const heading = /^h\d$/.test(kind);
        const lineSize = sizeOf(run, kind, config) * scale;
        const small = run.sub || run.sup ? 0.68 : run.code ? 0.92 : 1;
        const style = ((run.b || heading ? 'bold' : '') + (run.i ? 'italic' : '')) || 'normal';
        const st = {
            font: run.code ? 'courier' : config.fontStyle, style, size: lineSize * small, lineSize,
            dy: run.sub ? lineSize * 0.16 : run.sup ? -lineSize * 0.34 : 0,
            color: run.who ? readable(SPEAKER_COLOR[run.who], paper) : inkColor,
            u: !!run.u, s: !!run.s, code: !!run.code, href: run.href || ''
        };
        st.key = `${st.font}|${st.style}|${st.size}|${st.dy}|${st.color}|${st.u}|${st.s}|${st.code}|${st.href}`;
        return st;
    };

    const painted = new Map();
    function drawText(text, st, x, baseline, drawn, rtl) {
        if (!drawn) {
            doc.setFont(st.font, st.style); doc.setFontSize(st.size); doc.setTextColor(st.color);
            doc.text(text, x, baseline);
            return;
        }
        const key = `${st.font}|${st.style}|${st.size}|${st.color}|${text}`;
        let p = painted.get(key);
        if (!p) { p = paintText(text, st, rtl); p.alias = 't' + painted.size; painted.set(key, p); }
        doc.addImage(p.src, 'PNG', x + p.dx, baseline + p.dy, p.w, p.h, p.alias, 'FAST');
    }
    function drawPicture(id, x, yTop, w, h) {
        const src = pictures.get(id);
        if (src) doc.addImage(src, src.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', x, yTop, w, h, 'p' + id, 'FAST');
    }
    function drawLine(line, x, yTop) {
        const baseline = yTop + line.asc;
        for (const a of line.atoms) {
            const ax = x + a.x;
            if (a.img) { drawPicture(a.img.id, ax + a.st.size * MATH_GAP, baseline + a.depth - a.h, a.w - a.st.size * MATH_GAP * 2, a.h); continue; }
            const { st } = a;
            if (st.code) { doc.setFillColor(tint); doc.rect(ax - 1, baseline - st.size * 0.82, a.w + 2, st.size * 1.12, 'F'); }
            drawText(a.text, st, ax, baseline + st.dy, a.drawn, line.rtl);
            if (st.u || st.s) {
                doc.setDrawColor(st.color); doc.setLineWidth(Math.max(0.4, st.size / 22));
                if (st.u) doc.line(ax, baseline + st.dy + st.size * 0.13, ax + a.w, baseline + st.dy + st.size * 0.13);
                if (st.s) doc.line(ax, baseline + st.dy - st.size * 0.27, ax + a.w, baseline + st.dy - st.size * 0.27);
            }
            if (st.href) doc.link(ax, baseline - st.size * 0.8, a.w, st.size, { url: st.href });
        }
    }

    // ---------------------------------------------------------------- blocks
    const indentOf = (b) => Math.min((b.indent || 0) * S * 1.75, colW * 0.4);
    const bookmarks = [];

    function drawParagraph(b, follower) {
        const heading = /^h\d$/.test(b.kind), math = b.kind === 'math', style = styleFor(b.kind);
        const bars = Math.min(b.quote || 0, 4) * S * 0.9;
        const inset = indentOf(b) + bars;
        const lines = layoutRuns(b.runs, colW - inset, style, heading ? Math.min(LH, 1.2) : LH, S);

        if (b.turn) { space(S * 0.9, 0); need(lines[0].h * 2 + S); if (!fresh) { doc.setDrawColor(hairline); doc.setLineWidth(0.5); doc.line(colX(), y, colX() + colW, y); y += S * 0.6; } }
        else space(heading ? S * 0.85 : b.marker ? S * 0.12 : math ? S * 0.5 : S * 0.3, heading ? S * 0.25 : math ? S * 0.5 : b.indent ? S * 0.15 : S * 0.42);

        // Headings and labels stay with what follows; a paragraph never leaves one line behind.
        const lead = heading || b.keepNext ? lines.reduce((n, l) => n + l.h, 0) + (follower ? S * LH * 2 + S * 0.4 : 0) : lines.length > 2 ? lines[0].h + lines[1].h : lines[0].h;
        need(Math.min(lead, colH));

        if (heading && +b.kind[1] <= 3 || b.who === 'You') bookmarks.push({ title: b.runs.map(r => r.text || '').join('').trim().slice(0, 90), page: doc.internal.getNumberOfPages() });

        lines.forEach((line, i) => {
            if (i > 0) need(line.h + (i === lines.length - 2 && lines.length > 3 ? lines[i + 1].h : 0));
            const x = colX() + inset;
            if (bars) { doc.setFillColor(hairline); for (let q = 0; q < Math.min(b.quote, 4); q++) doc.rect(colX() + indentOf(b) + q * S * 0.9, y, 1.2, line.h, 'F'); }
            if (i === 0 && b.marker) {
                const st = style({ size: b.runs.find(r => r.size)?.size }), [part] = splitDrawable(b.marker);
                drawText(b.marker, st, x - textWidth(b.marker, st, part.drawn) - S * 0.42, y + line.asc, part.drawn);
            }
            drawLine(line, math ? x + Math.max(0, (colW - inset - line.w) / 2) : line.rtl ? x + colW - inset - line.w : x, y);
            y += line.h; fresh = false;
        });
    }

    function drawCode(b) {
        const size = Math.max(5, Math.min(S, 14) * 0.86), cell = size * 0.6, lineH = size * 1.22, pad = S * 0.55;
        const inset = indentOf(b), w = colW - inset, room = Math.max(8, Math.floor((w - pad * 2) / cell));
        const back = tint;
        const st = (color) => ({ font: 'courier', style: 'normal', size, color: color && readable(color, back) || inkColor });
        // Everything sits on a character grid, so indentation and ASCII drawings keep their shape.
        const rows = [];
        for (const line of b.lines) {
            const text = line.map(p => p.text).join('');
            const hang = Math.min(text.search(/\S|$/) + 2, Math.floor(room / 2));
            const units = []; // the smallest pieces that may not be cut: { text, color, drawn, span }
            for (const piece of line) for (const part of splitDrawable(piece.text)) {
                const single = !part.drawn || /[\u2500-\u259F]/.test(part.text);
                const whole = Math.max(1, Math.ceil(textWidth(part.text, st(), true) / cell - 0.15));
                if (!single && whole <= room / 2) units.push({ text: part.text, color: piece.color, drawn: true, span: whole });
                else for (const { segment } of characters.segment(part.text)) units.push({ text: segment, color: piece.color, drawn: part.drawn, span: single ? 1 : Math.max(1, Math.ceil(textWidth(segment, st(), true) / cell - 0.15)) });
            }
            for (let i = 0, first = true; i < units.length || first; first = false) {
                const start = first ? 0 : hang;
                let end = i, at = start;
                while (end < units.length && at + units[end].span <= room) at += units[end++].span;
                end = Math.max(end, Math.min(i + 1, units.length));
                if (end < units.length) { // too long: break after a space or a bracket when there is one nearby
                    for (let k = end; k > i + (end - i) * 0.6; k--) if (/[\s,;({[|&=/]/.test(units[k - 1].text)) { end = k; break; }
                }
                const row = [];
                at = start;
                for (; i < end; i++) {
                    const u = units[i], last = row[row.length - 1];
                    if (!u.drawn && last && !last.drawn && last.color === u.color) last.text += u.text;
                    else row.push({ text: u.text, color: u.color, drawn: u.drawn, at });
                    at += u.span; row[row.length - 1].end = at;
                }
                rows.push(row);
            }
        }
        space(S * 0.4, S * 0.65);
        for (let i = 0; i < rows.length;) {
            let fit = Math.floor((bottom - y - pad * 2) / lineH);
            if (fit < Math.min(3, rows.length - i) && !fresh) { nextColumn(); continue; }
            fit = Math.max(1, Math.min(fit, rows.length - i));
            const x = colX() + inset, h = fit * lineH + pad * 2;
            doc.setFillColor(back); doc.setDrawColor(mix(paper, inkColor, 0.14)); doc.setLineWidth(0.5);
            doc.roundedRect(x, y, w, h, 2.5, 2.5, 'FD');
            if (i === 0 && b.language) {
                const tag = { font: config.fontStyle, style: 'normal', size: size * 0.82, color: soft }, tw = textWidth(b.language, tag);
                const firstEnd = Math.max(0, ...rows[0].map(p => p.end)) * cell;
                if (firstEnd + tw + pad * 3 < w && [...b.language].every(c => c < '\x7f')) drawText(b.language, tag, x + w - pad - tw, y + pad + size * 0.8);
            }
            for (let k = 0; k < fit; k++) for (const p of rows[i + k]) if (p.text.trim()) drawText(p.text, st(p.color), x + pad + p.at * cell, y + pad + k * lineH + size * 0.86, p.drawn);
            y += h; fresh = false; i += fit;
            if (i < rows.length) nextColumn();
        }
    }

    function drawImage(b) {
        const inset = indentOf(b), max = colW - inset;
        let w = Math.min(b.img.w * 0.75, max), h = w * b.img.h / b.img.w;
        if (h > colH) { w *= colH / h; h = colH; }
        space(S * 0.4, S * 0.6);
        const left = bottom - y;
        if (h > left && left > h * 0.72) { w *= left / h; h = left; } // a little smaller beats a big hole in the page
        need(h);
        drawPicture(b.img.id, colX() + inset + (max - w) / 2, y, w, h);
        y += h; fresh = false;
    }

    function drawTable(b) {
        const n = b.columns;
        const styleCell = (scale) => { const plain = styleFor('p', scale); return (cell) => (run) => plain(cell.head ? { ...run, b: true } : run); };
        // Place every cell on a grid, so merged cells line up.
        const taken = [], cells = [];
        b.rows.forEach((row, r) => {
            let c = 0;
            for (const cell of row) {
                while (taken[r]?.[c]) c++;
                if (c >= n) break;
                const cs = Math.min(cell.colspan, n - c), rs = Math.min(cell.rowspan || 1, b.rows.length - r);
                for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) (taken[r + i] ||= [])[c + j] = true;
                cells.push({ ...cell, r, c, cs, rs });
                c += cs;
            }
        });
        const pad = S * 0.4, inner = pad * 2 + 0.5;
        let scale = 1, style, widths;
        for (scale of [0.95, 0.85, 0.75, 0.65]) {
            style = styleCell(scale);
            const min = Array(n).fill(inner + S), max = Array(n).fill(inner + S);
            for (const cell of [...cells].sort((a, z) => a.cs - z.cs)) {
                const m = measureRuns(cell.runs, style(cell));
                const share = (list, want) => { const have = list.slice(cell.c, cell.c + cell.cs).reduce((x, v) => x + v, 0); if (want > have) for (let j = 0; j < cell.cs; j++) list[cell.c + j] += (want - have) / cell.cs; };
                share(min, Math.min(m.min, colW * 0.5) + inner); share(max, m.max + inner);
            }
            const sum = (l) => l.reduce((x, v) => x + v, 0), lo = sum(min), hi = sum(max);
            if (hi <= colW) { const k = hi > colW * 0.6 ? colW / hi : 1; widths = max.map(v => v * k); break; }
            if (lo <= colW) { widths = shareWidth(min, max, colW); break; }
            widths = min.map(v => v * colW / lo);
        }
        const xs = [0]; widths.forEach((w, i) => xs.push(xs[i] + w));
        const rows = b.rows.map((_, r) => {
            const own = cells.filter(c => c.r === r).map(c => ({ ...c, at: 0, lines: layoutRuns(c.runs, xs[c.c + c.cs] - xs[c.c] - inner, style(c), Math.min(LH, 1.25), S * scale) }));
            const under = cells.filter(c => c.r < r && c.r + c.rs > r);
            return { own, under, h: Math.max(S * scale * 1.2, ...own.map(c => c.lines.reduce((t, l) => t + l.h, 0))) + pad * 1.4 };
        });
        let heads = 0;
        while (heads < Math.min(2, rows.length - 1) && rows[heads].own.length && rows[heads].own.every(c => c.head)) heads++;
        const headH = rows.slice(0, heads).reduce((t, r) => t + r.h, 0);

        const drawRow = (row, avail, last) => {
            // Take the lines of each cell that fit; what is left goes to the next column.
            const parts = row.own.map(c => { let h = 0; const from = c.at; let to = from; while (to < c.lines.length && h + c.lines[to].h <= avail - pad * 1.4 + 0.01) h += c.lines[to++].h; if (to === from && fresh && to < c.lines.length) h += c.lines[to++].h; return { c, from, to, h }; });
            const h = Math.max(...parts.map(p => p.h), 0) + pad * 1.4;
            const more = parts.some(p => p.to < p.c.lines.length);
            const rowH = more ? h : Math.max(h, parts.every(p => p.from === 0) ? row.h : 0);
            doc.setDrawColor(hairline); doc.setLineWidth(0.5);
            for (const c of row.under) if (c.head) { doc.setFillColor(tint); doc.rect(colX() + xs[c.c], y, xs[c.c + c.cs] - xs[c.c], rowH, 'F'); }
            for (const p of parts) {
                const x = colX() + xs[p.c.c], w = xs[p.c.c + p.c.cs] - xs[p.c.c];
                if (p.c.head) { doc.setFillColor(tint); doc.rect(x, y, w, rowH, 'F'); }
                doc.line(x, y, x + w, y);
                let ly = y + pad * 0.7;
                for (let i = p.from; i < p.to; i++) { drawLine(p.c.lines[i], x + pad, ly); ly += p.c.lines[i].h; }
            }
            doc.setDrawColor(hairline); doc.setLineWidth(0.5);
            const edges = new Set([0, n]);
            for (const c of [...row.own, ...row.under]) { edges.add(c.c); edges.add(c.c + c.cs); }
            for (const e of edges) doc.line(colX() + xs[e], y, colX() + xs[e], y + rowH);
            if (last || more) doc.line(colX(), y + rowH, colX() + xs[n], y + rowH);
            y += rowH; fresh = false;
            for (const p of parts) p.c.at = p.to;
            return more;
        };
        const reset = (row) => row.own.forEach(c => { c.at = 0; });

        space(S * 0.4, S * 0.7);
        need(Math.min(colH, headH + (rows[heads]?.h || 0)));
        rows.forEach((row, r) => {
            const lastRow = r === rows.length - 1;
            const moveOn = () => {
                doc.setDrawColor(hairline); doc.setLineWidth(0.5); doc.line(colX(), y, colX() + xs[n], y);
                nextColumn();
                if (r >= heads && headH < colH * 0.3) rows.slice(0, heads).forEach(h => { reset(h); drawRow(h, colH, false); });
            };
            if (y + row.h > bottom + 0.01 && !fresh && row.h + headH <= colH) moveOn();
            while (drawRow(row, bottom - y, lastRow)) moveOn();
        });
    }

    // ------------------------------------------------------------------- run
    const list = withSpeakers(blocks);
    let tick = performance.now();
    for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b.type === 'para') drawParagraph(b, list[i + 1]);
        else if (b.type === 'code') drawCode(b);
        else if (b.type === 'table') drawTable(b);
        else if (b.type === 'image') { if (pictures.has(b.img.id)) drawImage(b); }
        else if (b.type === 'rule') { space(S * 0.6, S * 0.6); need(1); if (!fresh) { doc.setDrawColor(hairline); doc.setLineWidth(0.5); doc.line(colX(), y, colX() + colW, y); y += 0.5; } }
        if (performance.now() - tick > 30) { onProgress((i + 1) / list.length); await new Promise(r => setTimeout(r)); tick = performance.now(); }
    }

    const pages = doc.internal.getNumberOfPages();
    if (config.showPageNumbers) {
        for (let p = 1; p <= pages; p++) {
            doc.setPage(p); doc.setFont(config.fontStyle, 'normal'); doc.setFontSize(8); doc.setTextColor(soft);
            doc.text(pages > 1 ? `${p} / ${pages}` : String(p), pageW / 2, pageH - Math.max(8, Math.min(16, (pageH - bottom) / 2 - 3)), { align: 'center' });
        }
    }
    if (bookmarks.length > 1) for (const mark of bookmarks) if (mark.title) doc.outline.add(null, mark.title, { pageNumber: mark.page });
    onProgress(1);
    return { blob: doc.output('blob'), pages };
}
