// node tests/run.mjs [part of a test name]
// Clicks the real popup in a real Chrome and checks the files it saves.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { launch, sleep, until } from './chrome.mjs';

const here = import.meta.dirname, extension = path.join(here, '../text-to-pdf-extension');
const TYPES = { '.html': 'text/html', '.svg': 'image/svg+xml' };
const server = http.createServer((request, response) => {
    const file = path.join(here, 'fixtures', path.basename(new URL(request.url, 'http://x').pathname));
    if (!fs.existsSync(file)) return response.writeHead(404).end();
    // As strict as the big chat sites.
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'" }).end(fs.readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const site = `http://127.0.0.1:${server.address().port}/`;

// ------------------------------------------------------------------- reading the results
function readPdf(bytes) {
    const raw = bytes.toString('latin1'), text = [];
    for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
        let body;
        try { body = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { continue; }
        for (const t of body.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)) text.push(new TextDecoder('windows-1252').decode(Buffer.from(t[1].replace(/\\([()\\])/g, '$1'), 'latin1')));
    }
    return { text: text.join('\n'), pages: (raw.match(/\/Type \/Page\b(?!s)/g) || []).length, images: (raw.match(/\/Subtype \/Image/g) || []).length, raw };
}
function readZip(bytes) {
    const files = {};
    for (let at = 0; bytes.readUInt32LE(at) === 0x04034b50;) {
        const packed = bytes.readUInt16LE(at + 8) === 8, size = bytes.readUInt32LE(at + 18), nameLength = bytes.readUInt16LE(at + 26), start = at + 30 + nameLength;
        const body = bytes.subarray(start, start + size);
        files[bytes.toString('utf8', at + 30, start)] = packed ? inflateRawSync(body).toString() : body;
        at = start + size;
    }
    return files;
}

/** Opens a fixture, sets options in the popup, presses the button and returns what happened. */
async function convert(chrome, file, { page: pageScript, popup: popupScript, settings } = {}) {
    const page = await chrome.openPage(site + file);
    if (pageScript) await page.run(pageScript);
    if (settings) {
        const first = await chrome.openPopup(page);
        await first.run(`chrome.storage.local.set({ pdfSettings: ${JSON.stringify(settings)} })`);
        await chrome.closeTarget(first); await sleep(100);
    }
    const popup = await chrome.openPopup(page);
    await popup.run(`window.saved = null; URL.createObjectURL = (blob) => { window.saved = blob; return 'about:blank#'; };
        HTMLAnchorElement.prototype.click = function () { window.savedName = this.download; };
        window.set = (id, value) => { const el = document.getElementById(id); if (el.type === 'checkbox') el.checked = value; else el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
        window.pick = (name, value) => document.querySelector('[name=' + name + '][value="' + value + '"]').click();`);
    if (popupScript) await popup.run(popupScript);
    const before = await page.run('window.scrollTo(0, 120); JSON.stringify([document.documentElement.outerHTML, scrollY])');
    await popup.run(`document.getElementById('convertBtn').click()`);
    const status = await until(() => popup.run(`(s => /done|error/.test(s.className) && s.textContent)(document.getElementById('status'))`), 'the file', 30000);
    const saved = await popup.run(`window.saved && new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(window.saved); })`);
    const after = await page.run('JSON.stringify([document.documentElement.outerHTML, scrollY])');
    const result = { status, name: await popup.run('window.savedName'), bytes: saved && Buffer.from(saved, 'base64'), untouched: before === after };
    await chrome.closeTarget(popup); await chrome.closeTarget(page);
    return result;
}
const has = (text, ...parts) => parts.forEach(p => assert.ok(text.includes(p), `missing: ${p}`));
const lacks = (text, ...parts) => parts.forEach(p => assert.ok(!text.includes(p), `should not contain: ${p}`));

// ------------------------------------------------------------------------------ the tests
const tests = {
    async 'chat to PDF'(chrome) {
        const r = await convert(chrome, 'chat.html'), pdf = readPdf(r.bytes);
        assert.equal(r.name, 'Primes what why.pdf');
        has(pdf.text, 'You:', 'Don’t skip “steps” – please…', 'Second typed line', 'Ai:', 'Prime numbers', '3.', '4.', 'Third step', 'nested point', 'A < B & C', '#include <stdio.h>', '    return 0; // don’t');
        lacks(pdf.text, 'Copy code', 'Good response', 'Site header', 'Old chat', 'You said', 'can make mistakes');
        assert.ok(pdf.images >= 8, `only ${pdf.images} pictures: formulas, symbols or scripts are missing`);
        assert.ok(r.untouched, 'the page was left changed');
    },
    async 'article keeps its title and drops the site around it'(chrome) {
        const pdf = readPdf((await convert(chrome, 'article.html')).bytes);
        has(pdf.text, 'Trees and graphs', 'By someone', 'cell one', 'A quoted line.', 'Small heading', 'Term', 'Definition');
        lacks(pdf.text, 'Site header', 'Site footer', 'cookies', 'icon title', 'icon text');
        has(pdf.raw, 'https://example.com/x?a=1&b=');
        assert.equal((pdf.text.replace(/\n/g, '').match(/supercali/g) || []).length, 4, 'a very long word was cut off');
    },
    async 'clean mode off keeps everything'(chrome) {
        has(readPdf((await convert(chrome, 'article.html', { popup: `set('cleanMode', false)` })).bytes).text, 'Site header', 'Site footer');
    },
    async 'selection only'(chrome) {
        const page = `(() => { const r = document.createRange(); r.setStart(a.firstChild, 6); r.setEnd(b.firstChild, 28); getSelection().removeAllRanges(); getSelection().addRange(r); })()`;
        const { text } = readPdf((await convert(chrome, 'article.html', { page, popup: `set('selectionOnly', true)` })).bytes);
        has(text, 'paragraph, partly selected.', 'Second paragraph IS SELECTED');
        lacks(text, 'First', 'up to here', 'Third', 'plain code', 'cell one', 'Trees');
    },
    async 'options switch things off'(chrome) {
        const popup = `set('includeCode', false); set('includeImages', false); set('fixMath', false); set('speakerLabels', false); set('showPageNumbers', false)`;
        const { text } = readPdf((await convert(chrome, 'chat.html', { popup })).bytes);
        lacks(text, '#include', 'You:', 'Ai:');
        has(text, 'E=mc2'); // formulas become text instead of vanishing
    },
    async 'chat to Word'(chrome) {
        const r = await convert(chrome, 'chat.html', { popup: `pick('exportFormat', 'docx')` }), files = readZip(r.bytes);
        assert.equal(r.name, 'Primes what why.docx');
        has(files['word/document.xml'], 'Don’t skip', 'A &lt; B &amp; C', 'বাংলা', '中文测试', '<w:tab/>', 'w:val="Heading2"', '<w:drawing>');
        lacks(files['word/document.xml'], 'Copy code', 'Good response', 'undefined', 'NaN');
        assert.equal(Object.keys(files).filter(f => f.startsWith('word/media/')).length, 2);
    },
    async 'settings saved by version 2 still work'(chrome) {
        const settings = { exportFormat: 'doc', fontSize: 11, lineHeightMultiplier: 1, paperSize: 'letter', columnCount: 2, margins: { top: 2, bottom: 2, left: 2, right: 2 }, orientation: 'l', fontMode: 'relative', fontScale: -3, fontStyle: 'times', tableAsImage: true, bgColor: '#101010', textColor: '#ffffff' };
        const xml = readZip((await convert(chrome, 'chat.html', { settings })).bytes)['word/document.xml'];
        has(xml, 'w:num="2"', 'w:orient="landscape"', 'w:color="101010"', 'w:w="15840"');
    },
    async 'extreme layouts'(chrome) {
        const base = `for (const m of ['Top', 'Bottom', 'Left', 'Right']) set('margin' + m, 0); set('tableAsImage', true);`;
        for (const extra of [`set('fontSize', 40); pick('columnCount', '2')`, `set('fontMode', 'original'); pick('orientation', 'l'); set('paperSize', 'legal'); set('fontStyle', 'courier'); set('bgColor', '#101010'); set('textColor', '#eeeeee')`, `set('fontMode', 'uniform'); set('fontSize', 6); set('lineHeight', 0.8)`]) {
            const r = await convert(chrome, 'chat.html', { popup: base + extra });
            assert.match(r.status, /^Saved, \d+ pages?\.$/);
            has(readPdf(r.bytes).text.replace(/\n/g, ''), 'nested');
        }
    },
    async 'margins that leave no room are explained'(chrome) {
        const r = await convert(chrome, 'article.html', { popup: `set('marginLeft', 8); set('marginRight', 8); pick('columnCount', '2')`  });
        assert.match(r.status, /margins leave no room/);
    },
    async 'empty page is explained'(chrome) { assert.match((await convert(chrome, 'empty.html')).status, /Nothing to save/); },
    async 'browser pages are explained'(chrome) {
        const popup = await chrome.openPopup(await chrome.openPage('chrome://version/'));
        assert.match(await popup.run(`document.getElementById('status').textContent`), /does not let extensions/);
        assert.equal(await popup.run(`document.getElementById('convertBtn').disabled`), true);
    },
    async 'closing the popup half-way leaves the page clean'(chrome) {
        const page = await chrome.openPage(site + 'chat.html#many'), popup = await chrome.openPopup(page);
        const before = await page.run('document.documentElement.outerHTML');
        await popup.run(`document.getElementById('convertBtn').click()`);
        await until(() => page.run(`!!document.querySelector('[popover]')`), 'the capture to start');
        await chrome.closeTarget(popup);
        await until(() => page.run(`!document.querySelector('[popover]')`), 'the page to be cleaned up');
        assert.equal(await page.run('document.documentElement.outerHTML'), before);
    }
};

// ------------------------------------------------------------- three browsers share the work
const queue = Object.entries(tests).filter(([name]) => name.includes(process.argv[2] || ''));
let failed = 0;
const started = Date.now();
await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
    while (queue.length) {
        const [name, test] = queue.shift(), chrome = await launch(extension); // a fresh profile for every test
        try { await test(chrome); console.log('ok    ' + name); }
        catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message.split('\n')[0]}`); }
        finally { await chrome.close(); }
    }
}));
server.close();
console.log(`${failed ? failed + ' failed' : 'All passed'} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
