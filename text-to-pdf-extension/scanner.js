// scanner.js
// Both functions are injected into the page with chrome.scripting.executeScript, so each one must be
// self-contained: no imports and no references to anything outside its own body.

/** Quick look at the page, used by the popup to show what is on it. */
export function probePage() {
    const math = 'mjx-container, .katex, .MathJax, .mwe-math-element, math';
    const outermost = (sel) => [...document.querySelectorAll(sel)].filter(el => !el.parentElement?.closest(sel)).length;
    const big = (el) => { const r = el.getBoundingClientRect(); return r.width > 24 && r.height > 24; };
    const selection = String(window.getSelection() || '').trim();
    return {
        math: outermost(math),
        code: document.querySelectorAll('pre').length,
        tables: [...document.querySelectorAll('table, [role="table"], [role="grid"]')].filter(t => !t.closest('pre')).length,
        images: [...document.images].filter(big).length,
        chat: !!document.querySelector('[data-message-author-role="user"], [data-testid="user-message"], user-query, [data-content="user-message"]'),
        selectedWords: selection ? selection.split(/\s+/).length : 0
    };
}

/**
 * Reads the page into a list of blocks (paragraphs, code, tables, images, rules).
 * Pictures are sent to the popup one by one as {action:'image', id, src}; blocks refer to them by id.
 */
export async function scanPageContent(options) {
    const { selectionOnly, cleanMode, includeCode, fixMath, textColor, tableAsImage, includeImages, speakerLabels } = options;

    const MATH = 'mjx-container, .katex-display, .katex, .MathJax_Display, .MathJax, .mwe-math-element, math';
    const USER = '[data-message-author-role="user"], [data-testid="user-message"], user-query, [data-content="user-message"]';
    const AI = '[data-message-author-role="assistant"], .font-claude-response, .font-claude-message, model-response, [data-content="ai-message"]';
    const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'VIDEO', 'AUDIO', 'SELECT', 'TEXTAREA', 'PROGRESS', 'METER']);

    const selection = window.getSelection();
    const range = selectionOnly && selection.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null;
    if (selectionOnly && !range) return { error: 'no-selection' };

    // ---------------------------------------------------------------- helpers
    const styles = new Map();
    const styleOf = (el) => { let s = styles.get(el); if (!s) styles.set(el, s = getComputedStyle(el)); return s; };
    const inScope = (node) => !range || range.intersectsNode(node);
    const childrenOf = (el) => {
        if (el.shadowRoot) return [...el.shadowRoot.childNodes];
        if (el.tagName === 'SLOT') { const given = el.assignedNodes(); if (given.length) return given; }
        return [...el.childNodes];
    };
    const clipText = (node) => {
        let start = 0, end = node.data.length;
        if (range && node === range.startContainer) start = range.startOffset;
        if (range && node === range.endContainer) end = range.endOffset;
        return node.data.slice(start, end);
    };

    const totalText = Math.max(1, (document.body.textContent || '').length);
    /** Never throw away the element that holds the page itself, whatever its class name says. */
    const isMainContent = (el) => el === document.body || el === document.documentElement
        || el.matches('main, [role="main"], article') || !!el.querySelector('main, [role="main"]')
        || (el.textContent || '').length > totalText * 0.5;

    const JUNK_WORDS = /(^|[-_])(sidebar|side-bar|advert|advertisement|ad-container|ads|popup|promo|related-posts|cookie|cookies|cookie-notice|newsletter|share-buttons|social-share|menu|breadcrumb|breadcrumbs|code-block-decoration)([-_]|$)/;
    const JUNK_ROLES = new Set(['navigation', 'banner', 'contentinfo', 'complementary', 'search', 'toolbar', 'menu', 'menubar', 'tooltip', 'dialog', 'alertdialog']);

    function isJunk(el) {
        if (!cleanMode || range) return false;
        const tag = el.tagName;
        const insideArticle = () => !!el.parentElement?.closest('article, main, [role="main"]');
        let junk = false;
        if (tag === 'NAV' || tag === 'AD') junk = true;
        else if (tag === 'HEADER') junk = !insideArticle() && !(el.querySelector('h1') && document.querySelectorAll('h1').length === 1);
        else if (tag === 'FOOTER') junk = !el.closest('blockquote');
        else if (tag === 'ASIDE') junk = !el.parentElement?.closest('article');
        else if (JUNK_ROLES.has(el.getAttribute('role'))) junk = !(el.getAttribute('role') === 'complementary' && el.parentElement?.closest('article'));
        else if (el.getAttribute('aria-hidden') === 'true') junk = true;
        else if (tag === 'BUTTON' || el.getAttribute('role') === 'button') junk = !el.closest('h1, h2, h3, h4, h5, h6, summary') && !el.querySelector('h1, h2, h3, h4, h5, h6, p, img');
        else if (el.isContentEditable && !el.parentElement?.isContentEditable) junk = true;
        else {
            // Whole class words only: "has-sidebar" counts, a utility like "[--sidebar-width:260px]" does not.
            const words = [...el.classList, el.id].filter(w => w && !/[[\]:()]/.test(w));
            junk = words.some(w => JUNK_WORDS.test(w.toLowerCase()));
        }
        return junk && !isMainContent(el);
    }

    function isHidden(el) {
        const s = styleOf(el);
        if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return true;
        if (s.display !== 'contents' && el.checkVisibility && !el.checkVisibility()) return true;
        if (cleanMode && s.position === 'absolute') { // text meant only for screen readers
            const r = el.getBoundingClientRect();
            if (r.width <= 1 && r.height <= 1 && s.overflow !== 'visible') return true;
        }
        return false;
    }

    // ---------------------------------------------------------- block builder
    let blocks = [];
    let current = null;
    let lastSpeaker = null;
    let nextId = 0;
    const jobs = [];

    const open = (ctx) => {
        if (!current) {
            current = { type: 'para', kind: ctx.kind, indent: ctx.indent, quote: ctx.quote, runs: [] };
            if (ctx.item && !ctx.item.used) { current.marker = ctx.item.marker; ctx.item.used = true; }
        }
        return current;
    };
    const flush = () => {
        if (!current) return;
        const { runs } = current;
        const blank = (r) => r.br || (r.text !== undefined && !r.text.trim());
        while (runs.length && blank(runs[runs.length - 1])) runs.pop();
        while (runs.length && blank(runs[0])) runs.shift();
        if (runs.length) {
            if (runs[0].text) runs[0].text = runs[0].text.replace(/^ +/, '');
            const last = runs[runs.length - 1];
            if (last.text) last.text = last.text.replace(/ +$/, '');
            blocks.push(current);
        }
        current = null;
    };
    const push = (block) => { flush(); blocks.push(block); return block; };
    /** Runs fn with an empty block list and returns what it produced. */
    const collect = (fn) => {
        const saved = [blocks, current];
        blocks = []; current = null;
        fn(); flush();
        const out = blocks;
        [blocks, current] = saved;
        return out;
    };

    function addText(raw, el, ctx) {
        const s = styleOf(el);
        let text = raw.normalize('NFC').replace(/[\u200B\u2060\uFEFF\u00AD]/g, '').replace(/[\u202F\u2007]/g, '\u00A0');
        const lines = /^(pre|break-spaces)/.test(s.whiteSpace) ? text.split(/\r?\n/) : [text];
        lines.forEach((line, i) => {
            if (i > 0) lineBreak();
            line = line.replace(/[ \t\r\n\f]+/g, ' ');
            if (!line || (!current && !line.trim())) return;
            if (s.textTransform === 'uppercase') line = line.toUpperCase();
            const run = { text: line, size: Math.round((parseFloat(s.fontSize) || 16) * 7.5) / 10 };
            if ((parseInt(s.fontWeight, 10) || 400) >= 600) run.b = true;
            if (s.fontStyle !== 'normal') run.i = true;
            for (const key of ['u', 's', 'code', 'sub', 'sup', 'href']) if (ctx[key]) run[key] = ctx[key];
            open(ctx).runs.push(run);
        });
    }
    function lineBreak() {
        if (!current) return;
        const { runs } = current;
        if (runs.length && runs[runs.length - 1].br) flush(); // an empty line starts a new paragraph
        else runs.push({ br: true });
    }

    // ------------------------------------------------------------------- code
    function readCode(pre) {
        const codes = pre.querySelectorAll('code');
        const root = codes.length === 1 ? codes[0] : pre;
        const base = styleOf(root).color;
        const lines = [[]];
        const write = (text, color) => text.replace(/\t/g, '    ').split(/\r?\n/).forEach((part, i) => {
            if (i > 0) lines.push([]);
            if (part) lines[lines.length - 1].push(color && color !== base ? { text: part, color } : { text: part });
        });
        const freshLine = () => { if (lines[lines.length - 1].length) lines.push([]); };
        let language = '';
        (function walk(node) {
            if (!inScope(node)) return;
            if (node.nodeType === Node.TEXT_NODE) return write(clipText(node), styleOf(node.parentElement).color);
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            if (node.tagName === 'BR') return void lines.push([]);
            if (node.tagName === 'BUTTON' || SKIP.has(node.tagName) || node.tagName.toLowerCase() === 'svg') return;
            const s = styleOf(node);
            if (s.display === 'none' || s.visibility === 'hidden') return;
            if (node !== root && s.userSelect === 'none' && /^[\s\d]*$/.test(node.textContent)) return; // line numbers
            if (node !== root && node.querySelector('button') && !node.querySelector('code, [class*="cm-"]') && node.textContent.length < 60) {
                language ||= node.firstChild?.textContent.trim() || ''; // the "python  Copy code" bar
                return;
            }
            const isBlock = node !== root && !s.display.startsWith('inline') && s.display !== 'contents';
            if (isBlock) freshLine();
            node.childNodes.forEach(walk);
            if (isBlock) freshLine();
        })(root);
        const empty = (l) => !l.map(p => p.text).join('').trim();
        while (lines.length && empty(lines[0])) lines.shift();
        while (lines.length && empty(lines[lines.length - 1])) lines.pop();
        for (let el = root, i = 0; el && i < 5; el = el.parentElement, i++) {
            const m = /(?:^|\s)(?:language|lang|highlight-source)-([\w+#.-]+)/.exec(el.getAttribute('class') || '');
            if (m) { language = m[1]; break; }
        }
        return { type: 'code', lines, language: /^[\w+#. -]{1,20}$/.test(language) ? language : '' };
    }

    // ------------------------------------------------------------------- math
    function texOf(el) {
        const note = el.querySelector('annotation[encoding="application/x-tex"]');
        return (note?.textContent || el.getAttribute('alttext') || el.querySelector('[alttext]')?.getAttribute('alttext')
            || el.querySelector('img')?.alt || el.getAttribute('aria-label') || el.textContent || '').trim();
    }
    function addMath(el, ctx) {
        const display = el.matches('.katex-display, .MathJax_Display, mjx-container[display="true"], math[display="block"]')
            || !!el.querySelector('math[display="block"]') && !styleOf(el).display.startsWith('inline');
        const host = el.parentElement || document.body;
        const run = { text: texOf(el), size: Math.round(parseFloat(styleOf(host).fontSize) * 7.5) / 10, i: true };
        if (!run.text && !fixMath) return;
        if (fixMath) jobs.push({ kind: 'math', el, run, fontPx: parseFloat(styleOf(host).fontSize) || 16, display });
        if (display) { flush(); open({ ...ctx, kind: 'math' }).runs.push(run); flush(); }
        else open(ctx).runs.push(run);
    }

    // ----------------------------------------------------------------- images
    function addPicture(el, ctx) {
        const alt = (el.getAttribute('alt') || '').trim();
        if (el.tagName === 'IMG' && alt && alt.length <= 12 && /^\p{Extended_Pictographic}/u.test(alt)) return addText(alt, el.parentElement, ctx);
        const r = el.getBoundingClientRect();
        const min = el.tagName === 'IMG' ? 24 : 48; // smaller ones are icons
        if (!includeImages || r.width <= min || r.height <= min) return;
        const picture = { id: ++nextId, w: r.width, h: r.height };
        jobs.push({ kind: el.tagName === 'IMG' ? 'photo' : el.tagName === 'CANVAS' ? 'canvas' : 'inPlace', el, target: picture });
        const line = parseFloat(styleOf(el.parentElement || document.body).fontSize) || 16;
        if (current && r.height <= line * 2.2) current.runs.push({ img: picture, em: { w: r.width / line, h: r.height / line, depth: r.height / line * 0.2 } });
        else push({ type: 'image', indent: ctx.indent, img: picture });
    }

    // ----------------------------------------------------------------- tables
    function readTable(el, ctx) {
        const isTable = el.tagName === 'TABLE';
        if (isTable && (/^(presentation|none)$/.test(el.getAttribute('role') || '') || el.querySelector('table'))) return null;
        const rowEls = isTable ? [...el.rows] : [...el.querySelectorAll('[role="row"]')];
        const rows = [];
        for (const tr of rowEls) {
            if (!inScope(tr) || isHidden(tr)) continue;
            const cells = isTable ? [...tr.cells] : [...tr.querySelectorAll('[role="gridcell"], [role="cell"], [role="columnheader"], [role="rowheader"]')];
            const row = cells.map(cell => {
                const inner = collect(() => childrenOf(cell).forEach(n => walk(n, { ...ctx, indent: 0, quote: 0, item: null, kind: 'p' })));
                const runs = [];
                for (const b of inner) {
                    if (runs.length) runs.push({ br: true });
                    if (b.marker) runs.push({ text: b.marker + ' ' });
                    if (b.type === 'para') runs.push(...b.runs);
                    else if (b.type === 'code') b.lines.forEach((l, i) => { if (i) runs.push({ br: true }); runs.push({ text: l.map(p => p.text).join('') || ' ', code: true }); });
                    else if (b.type === 'image') runs.push({ img: b.img, em: { w: b.img.w / 16, h: b.img.h / 16, depth: 0 } });
                }
                return { runs, head: cell.tagName === 'TH' || cell.getAttribute('role') === 'columnheader' || !!cell.closest('thead'), colspan: cell.colSpan || 1, rowspan: cell.rowSpan || 1 };
            });
            if (row.length) rows.push(row);
        }
        const columns = Math.max(0, ...rows.map(r => r.reduce((n, c) => n + c.colspan, 0)));
        return columns >= 2 && !(rows.length === 1 && el.querySelector('pre')) ? { type: 'table', rows, columns } : null;
    }

    // ------------------------------------------------------------------ lists
    function markerFor(li, list) {
        const type = styleOf(li).listStyleType;
        if (li.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"], :scope > label > input[type="checkbox"]')) return li.querySelector('input').checked ? '\u2611' : '\u2610';
        if (type === 'none') {
            const before = getComputedStyle(li, '::before').content;
            return before && before !== 'none' && before !== 'normal' ? '\u2022' : '';
        }
        if (list?.tagName !== 'OL') return ctxDepth(list) > 1 ? '\u2013' : '\u2022';
        const items = [...list.children].filter(c => c.tagName === 'LI');
        let n = list.start || 1;
        for (const it of items) { if (it.hasAttribute('value')) n = it.value; if (it === li) break; n++; }
        if (/alpha|latin/.test(type)) { let s = ''; for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(97 + (k - 1) % 26) + s; return (type.startsWith('upper') ? s.toUpperCase() : s) + '.'; }
        if (/roman/.test(type)) {
            let s = '', k = n;
            for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (k >= v) { s += r; k -= v; }
            return (type.startsWith('upper') ? s.toUpperCase() : s) + '.';
        }
        return n + '.';
    }
    function ctxDepth(list) { let d = 0; for (let e = list; e; e = e.parentElement?.closest('ul, ol')) d++; return d; }

    // ------------------------------------------------------------------- walk
    const INLINE_TAGS = new Set(['A', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'SMALL', 'TIME', 'CODE', 'LABEL', 'ABBR', 'MARK', 'SUB', 'SUP', 'KBD']);

    function walk(node, ctx) {
        if (!inScope(node)) return;
        if (node.nodeType === Node.TEXT_NODE) return node.parentElement || node.parentNode?.host ? addText(clipText(node), node.parentElement || node.parentNode.host, ctx) : undefined;
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        const tag = node.tagName;
        if (SKIP.has(tag)) return;
        if (tag === 'BR') return lineBreak();
        if (tag === 'INPUT') return;
        if (node.matches(MATH)) { if (!isHidden(node)) addMath(node, ctx); return; }
        if (isHidden(node) || isJunk(node)) return;

        if (tag === 'HR') return void push({ type: 'rule' });
        if (tag === 'IMG' || tag === 'CANVAS') return addPicture(node, ctx);
        if (tag.toLowerCase() === 'svg') return addPicture(node, ctx);
        if (tag === 'PRE') {
            if (!includeCode) return;
            const code = readCode(node);
            if (code.lines.length) push({ ...code, indent: ctx.indent });
            return;
        }
        if (tag === 'TABLE' || /^(table|grid)$/.test(node.getAttribute('role') || '')) {
            const table = readTable(node, ctx);
            if (table) {
                const block = push(table);
                if (tableAsImage) jobs.push({ kind: 'inPlace', el: node, block, erase: true });
                return;
            }
        }

        if (speakerLabels) {
            const who = node.matches(USER) ? 'You' : node.matches(AI) ? 'Ai' : null;
            if (who && who !== lastSpeaker) { lastSpeaker = who; push({ type: 'speaker', who }); }
        }

        const s = styleOf(node);
        const parentStyle = node.parentElement ? styleOf(node.parentElement) : null;
        const inFlexRow = parentStyle && /flex/.test(parentStyle.display) && !parentStyle.flexDirection.startsWith('column') && INLINE_TAGS.has(tag);
        const isBlock = !s.display.startsWith('inline') && s.display !== 'contents' && !inFlexRow;
        if (inFlexRow && current) current.runs.push({ text: ' ' });

        const next = { ...ctx };
        const heading = /^H([1-6])$/.exec(tag)?.[1] || (node.getAttribute('role') === 'heading' && Math.min(6, node.getAttribute('aria-level') || 2));
        if (heading) next.kind = 'h' + heading;
        if (s.textDecorationLine.includes('underline')) next.u = true;
        if (s.textDecorationLine.includes('line-through')) next.s = true;
        if (/^(CODE|KBD|SAMP|TT)$/.test(tag)) next.code = true;
        if (tag === 'SUB') next.sub = true;
        if (tag === 'SUP') next.sup = true;
        if (tag === 'A' && /^(https?|mailto):/.test(node.href)) next.href = node.href;
        if (tag === 'BLOCKQUOTE') next.quote = ctx.quote + 1;
        if (tag === 'DD') next.indent = ctx.indent + 1;
        if (tag === 'LI') {
            const marker = markerFor(node, node.parentElement?.closest('ul, ol'));
            if (marker) { next.indent = ctx.indent + 1; next.item = { marker, used: false }; } else next.item = null;
        }

        if (isBlock) flush();
        for (const child of childrenOf(node)) walk(child, next);
        if (isBlock) flush();
    }

    // --------------------------------------------------------------- pictures
    const nextPaint = () => new Promise(resolve => {
        const timer = setTimeout(resolve, 250);
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { clearTimeout(timer); resolve(); }, 30)));
    });
    async function screenshot() {
        await nextPaint();
        const reply = await chrome.runtime.sendMessage({ action: 'capture' });
        if (!reply?.dataUrl) throw new Error(reply?.error || 'Screenshot failed');
        const bytes = Uint8Array.from(atob(reply.dataUrl.split(',')[1]), c => c.charCodeAt(0));
        return createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    }
    function crop(shot, r) {
        const k = shot.width / window.innerWidth;
        // Whole screen pixels inside the element, so no line of the page around it comes along.
        const x = Math.ceil(Math.max(0, r.left) * k - 0.01), y = Math.ceil(Math.max(0, r.top) * k - 0.01);
        const w = Math.max(1, Math.floor(Math.min(window.innerWidth, r.right) * k + 0.01) - x), h = Math.max(1, Math.floor(Math.min(window.innerHeight, r.bottom) * k + 0.01) - y);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(shot, x, y, w, h, 0, 0, w, h);
        return canvas;
    }
    const send = (id, src) => chrome.runtime.sendMessage({ action: 'image', id, src });
    /** PNG for drawings and text, JPEG when that is clearly smaller (photos). */
    function encode(canvas) {
        const png = canvas.toDataURL('image/png');
        if (png.length < 60000) return png;
        const flat = document.createElement('canvas');
        flat.width = canvas.width; flat.height = canvas.height;
        const c = flat.getContext('2d');
        c.fillStyle = '#fff'; c.fillRect(0, 0, flat.width, flat.height); c.drawImage(canvas, 0, 0);
        const jpg = flat.toDataURL('image/jpeg', 0.88);
        return jpg.length * 1.6 < png.length ? jpg : png;
    }
    const ink = [1, 3, 5].map(i => parseInt((textColor || '#000000').slice(i, i + 2), 16) || 0);

    /** Black-on-white picture -> transparent picture in the PDF text colour, cut to its ink. */
    function inkOnly(canvas, colourful) {
        const { width, height } = canvas, c = canvas.getContext('2d');
        const image = c.getImageData(0, 0, width, height), d = image.data;
        let left = width, right = -1, top = height, bottom = -1;
        for (let i = 0, p = 0; i < d.length; i += 4, p++) {
            const r = d[i], g = d[i + 1], b = d[i + 2], low = Math.min(r, g, b);
            const a = colourful ? 255 - low : 255 - Math.round(r * 0.299 + g * 0.587 + b * 0.114);
            if (a < 8) { d[i + 3] = 0; continue; }
            if (colourful && Math.max(r, g, b) - low > 24) for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.round((d[i + k] - (255 - a)) * 255 / a));
            else { d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2]; }
            d[i + 3] = a;
            const x = p % width, y = (p - x) / width;
            if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
        }
        if (right < 0) return null;
        const out = document.createElement('canvas');
        out.width = right - left + 1; out.height = bottom - top + 1;
        out.getContext('2d').putImageData(image, -left, -top);
        return { canvas: out, top, bottom: bottom + 1 };
    }

    /** Dark picture -> readable on paper: the background goes, light text becomes the PDF text colour. */
    function eraseDark(canvas) {
        const c = canvas.getContext('2d'), image = c.getImageData(0, 0, canvas.width, canvas.height), d = image.data;
        const seen = new Map();
        for (let i = 0; i < d.length; i += 4 * 37) { const key = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3; seen.set(key, (seen.get(key) || 0) + 1); }
        const top = [...seen].sort((a, b) => b[1] - a[1])[0][0];
        const back = ((top >> 10) * 0.299 + ((top >> 5) & 31) * 0.587 + (top & 31) * 0.114) * 8;
        if (back >= 128) return; // already a light picture: keep its colours
        for (let i = 0; i < d.length; i += 4) {
            const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
            d[i + 3] = Math.max(0, Math.min(255, (lum - back - 12) * 255 / (215 - back)));
            d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2];
        }
        c.putImageData(image, 0, 0);
    }

    let overlay = null;
    const css = (el, rules) => { for (const k in rules) el.style.setProperty(k, rules[k], 'important'); return el; };
    function sheet() {
        if (!overlay) {
            overlay = css(document.createElement('div'), { all: 'initial', position: 'fixed', inset: '0', width: '100vw', height: '100vh', 'max-width': 'none', 'max-height': 'none', margin: '0', padding: '0', border: '0', overflow: 'hidden', background: '#fff', 'z-index': '2147483647', 'color-scheme': 'light' });
            overlay.setAttribute('popover', 'manual');
            overlay.append(css(document.createElement('div'), { all: 'initial', display: 'flex', 'flex-wrap': 'wrap', 'align-content': 'flex-start', 'align-items': 'flex-start', gap: '14px', padding: '10px', 'box-sizing': 'border-box', width: '100%', 'will-change': 'transform' }));
            document.documentElement.append(overlay);
            try { overlay.showPopover(); } catch { /* older Chrome: z-index is enough */ }
            css(overlay, { display: 'block' });
        }
        return overlay.firstChild;
    }

    /** Draws many formulas large, black on white, and photographs them together: sharp at any zoom, and fast. */
    async function captureMath(list, progress) {
        const enlarge = Math.max(1, 3.6 / (window.devicePixelRatio || 1));
        const failed = [];
        for (let i = 0; i < list.length;) {
            const box = sheet(), batch = [];
            box.replaceChildren();
            for (; i < list.length; i++) {
                const job = list[i], clone = job.el.cloneNode(true), cell = document.createElement('div'), base = document.createElement('span');
                css(cell, { all: 'initial', display: 'block', flex: 'none', color: '#000', 'white-space': 'nowrap', 'line-height': '1.2', padding: '4px', 'font-size': job.fontPx * enlarge + 'px' });
                css(base, { display: 'inline-block', width: '0', height: '0', 'vertical-align': 'baseline' });
                css(clone, { margin: '0', color: '#000', 'text-align': 'left', ...(job.display ? { display: 'inline-block', width: 'auto' } : {}) });
                if (clone.querySelector('.tag')) clone.querySelectorAll('.katex-html').forEach(h => css(h, { 'padding-right': '3.5em' }));
                cell.append(clone, base);
                box.append(cell);
                let size = job.fontPx * enlarge, r = cell.getBoundingClientRect();
                const fit = Math.min(1, (window.innerWidth - 24) / r.width, (window.innerHeight - 24) / r.height);
                if (fit < 1) { size *= fit * 0.98; css(cell, { 'font-size': size + 'px' }); r = cell.getBoundingClientRect(); }
                if (r.bottom > window.innerHeight - 4 && batch.length) { cell.remove(); break; }
                batch.push({ job, cell, clone, base, size });
            }
            await Promise.all([...box.querySelectorAll('img')].map(img => { img.loading = 'eager'; return img.decode().catch(() => {}); }));
            const shot = await screenshot(), k = shot.width / window.innerWidth;
            for (const { job, cell, clone, base, size } of batch) {
                const r = cell.getBoundingClientRect(), was = job.el.getBoundingClientRect();
                const ratio = clone.getBoundingClientRect().height / size / (was.height / job.fontPx || 1);
                const colourful = [...clone.querySelectorAll('*')].some(e => { const m = getComputedStyle(e).color.match(/\d+/g); return m && Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]) > 24; });
                const cut = r.width > 9 && (job.display || (ratio > 0.4 && ratio < 2.5)) ? inkOnly(crop(shot, r), colourful) : null;
                if (!cut) { failed.push(job); continue; }
                const em = size * k, baseline = base.getBoundingClientRect().bottom * k - Math.ceil(r.top * k - 0.01);
                await finishMath(job, cut.canvas, { w: cut.canvas.width / em, h: cut.canvas.height / em, depth: (cut.bottom - baseline) / em });
            }
            shot.close();
            progress(batch.length);
        }
        return failed;
    }
    async function finishMath(job, canvas, em) {
        const img = { id: ++nextId, w: em.w * 16, h: em.h * 16, tex: job.run.text };
        await send(img.id, canvas.toDataURL('image/png'));
        delete job.run.text; delete job.run.i;
        Object.assign(job.run, { img, em });
    }

    /** Photos: read the file itself when the site allows it, otherwise show a copy alone and photograph that. */
    async function capturePhoto(job) {
        const { el, target } = job;
        const dpr = window.devicePixelRatio || 1, want = Math.min(1600, Math.max(target.w * 2, 400));
        if (el.tagName === 'CANVAS' || (el.complete && el.naturalWidth)) {
            try {
                const w = el.naturalWidth || el.width, h = el.naturalHeight || el.height, k = Math.min(1, want / w);
                const vector = /\.svg([?#]|$)|^data:image\/svg/i.test(el.currentSrc || '') ? want / w : k;
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(w * vector); canvas.height = Math.round(h * vector);
                const c = canvas.getContext('2d');
                if (!/fill|none/.test(getComputedStyle(el).objectFit)) target.h = target.w * h / w; // show the whole picture, not the cropped thumbnail
                c.imageSmoothingQuality = 'high';
                c.drawImage(el, 0, 0, canvas.width, canvas.height);
                return await send(target.id, encode(canvas)); // throws when the image is from another site
            } catch (e) { if (/Receiving end|context invalidated/.test(e.message)) throw e; }
        }
        if (el.tagName === 'CANVAS') return captureInPlace(job);
        const copy = new Image();
        copy.referrerPolicy = el.referrerPolicy;
        copy.src = el.currentSrc || el.src || el.dataset.src || '';
        const ok = await Promise.race([copy.decode().then(() => true, () => false), new Promise(r => setTimeout(r, 5000, false))]);
        if (!ok) return captureInPlace(job);
        if (copy.naturalWidth && getComputedStyle(el).objectFit !== 'fill') target.h = target.w * copy.naturalHeight / copy.naturalWidth;
        const shape = target.w / target.h;
        const w = Math.min(want / dpr, window.innerWidth - 24, (window.innerHeight - 24) * shape);
        css(copy, { all: 'initial', display: 'block', width: w + 'px', height: w / shape + 'px', 'object-fit': 'fill' });
        sheet().replaceChildren(copy);
        const shot = await screenshot();
        await send(target.id, encode(crop(shot, copy.getBoundingClientRect())));
    }

    /** Photographs an element where it stands on the page. */
    async function captureInPlace(job) {
        const { el } = job;
        if (overlay) css(overlay, { display: 'none' });
        const undo = [];
        try {
            for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight || p.scrollWidth > p.clientWidth) { const x = p.scrollLeft, y = p.scrollTop; undo.push(() => p.scrollTo({ left: x, top: y, behavior: 'instant' })); }
            el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
            await nextPaint();
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2 || r.height > window.innerHeight || r.right > window.innerWidth + 1 || r.left < -1) return false;
            for (const [fx, fy] of [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]]) { // move sticky bars out of the way
                for (let e = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); e && !e.contains(el) && !el.contains(e); e = e.parentElement) {
                    if (!/fixed|sticky/.test(getComputedStyle(e).position)) continue;
                    const old = e.style.visibility; e.style.visibility = 'hidden'; undo.push(() => { e.style.visibility = old; });
                    break;
                }
            }
            const shot = await screenshot(), canvas = crop(shot, el.getBoundingClientRect());
            if (job.erase || job.kind === 'math') eraseDark(canvas);
            if (job.kind === 'math') {
                const w = r.width / job.fontPx, h = r.height / job.fontPx;
                await finishMath(job, canvas, { w, h, depth: Math.max(0, h / 2 - 0.25) });
            } else if (job.block) {
                const img = { id: ++nextId, w: r.width, h: r.height };
                await send(img.id, encode(canvas));
                for (const key of Object.keys(job.block)) delete job.block[key];
                Object.assign(job.block, { type: 'image', indent: 0, img });
            } else await send(job.target.id, encode(canvas));
            return true;
        } finally {
            undo.reverse().forEach(f => f());
            if (overlay) css(overlay, { display: 'block' });
        }
    }

    // -------------------------------------------------------------------- run
    let root = document.body;
    if (range) {
        const common = range.commonAncestorContainer;
        root = common.nodeType === Node.ELEMENT_NODE ? common : common.parentElement;
        root = root.closest(MATH) || root.closest('pre, table') || root;
    } else if (cleanMode) {
        // In a chat, read the conversation only: the smallest element that holds every message.
        const messages = [...document.querySelectorAll(`${USER}, ${AI}`)].filter(el => el.getClientRects().length);
        if (document.querySelector(USER) && messages.length > 1) {
            const first = messages[0], last = messages[messages.length - 1];
            let common = first;
            while (common && !common.contains(last)) common = common.parentElement;
            root = common || root;
        }
    }

    const scrollX = window.scrollX, scrollY = window.scrollY;
    const missing = [];
    try {
        walk(root, { kind: 'p', indent: 0, quote: 0, item: null });
        flush();

        let done = 0;
        const progress = (n) => { done += n; chrome.runtime.sendMessage({ action: 'progress', done, total: jobs.length }).catch(() => {}); };
        const math = jobs.filter(j => j.kind === 'math');
        const retry = await captureMath(math, progress);
        const lost = (e) => { if (/Receiving end|context invalidated|message (port|channel)/.test(e.message)) throw e; console.warn('PDF Builder Pro:', e.message); return false; };
        for (const job of retry) if (!await captureInPlace(job).catch(lost)) missing.push('formula');
        for (const job of jobs) {
            if (job.kind === 'math') continue;
            const ok = await (job.kind === 'inPlace' ? captureInPlace(job) : capturePhoto(job)).catch(lost);
            if (ok === false && !job.block) missing.push('image');
            progress(1);
        }
    } finally {
        overlay?.remove();
        window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    }

    const firstPrompt = document.querySelector(USER)?.textContent.trim().replace(/\s+/g, ' ').split(' ').slice(0, 8).join(' ') || '';
    return { blocks, missing: missing.length, firstPrompt, heading: document.querySelector('h1')?.textContent.trim().replace(/\s+/g, ' ') || '' };
}
