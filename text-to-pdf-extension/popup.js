// popup.js
import { probePage, scanPageContent } from './scanner.js';
import { generatePDF } from './pdf-generator.js';
import { generateDOCX } from './docx-generator.js';
import { cleanTitle, safeFilename } from './blocks.js';
import { drawSheet } from './sheet-preview.js';

const $ = (id) => document.getElementById(id);
const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const setRadio = (name, value) => { const el = document.querySelector(`input[name="${name}"][value="${value}"]`); if (el) el.checked = true; };

const CHECKS = ['fixMath', 'includeCode', 'includeImages', 'speakerLabels', 'cleanMode', 'tableAsImage', 'showPageNumbers']; // selectionOnly is never remembered
const PAPERS = { a4: ['A4', 21, 29.7], letter: ['Letter', 21.6, 27.9], legal: ['Legal', 21.6, 35.6] };
const MARGINS = { top: 'marginTop', bottom: 'marginBottom', left: 'marginLeft', right: 'marginRight' };

let tab = null, found = {}, busy = false;

/** The number in a field, kept inside the field's own limits. 0 is a valid answer. */
function number(id) {
    const el = $(id), value = parseFloat(el.value);
    return Number.isFinite(value) ? Math.min(+el.max, Math.max(+el.min, value)) : parseFloat(el.defaultValue);
}

function readConfig() {
    const config = {
        exportFormat: radio('exportFormat'), columnCount: +radio('columnCount'), orientation: radio('orientation'),
        paperSize: $('paperSize').value, fontStyle: $('fontStyle').value, fontMode: $('fontMode').value,
        fontSize: number('fontSize'), fontScale: number('fontScale'), lineHeightMultiplier: number('lineHeight'),
        bgColor: $('bgColor').value, textColor: $('textColor').value, margins: {}
    };
    for (const id of CHECKS) config[id] = $(id).checked;
    for (const side in MARGINS) config.margins[side] = number(MARGINS[side]);
    return config;
}

function applyConfig(s) {
    if (s.exportFormat) setRadio('exportFormat', s.exportFormat === 'pdf' ? 'pdf' : 'docx'); // version 2 saved "doc"
    if (s.columnCount) setRadio('columnCount', s.columnCount);
    if (s.orientation) setRadio('orientation', s.orientation);
    const values = { paperSize: s.paperSize, fontStyle: s.fontStyle, fontMode: s.fontMode, fontSize: s.fontSize, fontScale: s.fontScale, lineHeight: s.lineHeightMultiplier, bgColor: s.bgColor, textColor: s.textColor };
    for (const side in MARGINS) values[MARGINS[side]] = s.margins?.[side];
    for (const id in values) if (values[id] !== undefined && values[id] !== null) $(id).value = values[id];
    for (const id of CHECKS) if (typeof s[id] === 'boolean') $(id).checked = s[id];
}

function refresh() {
    const config = readConfig();
    const fromPage = config.fontMode === 'original' || config.fontMode === 'relative';
    $('row-fontSize').hidden = fromPage;
    $('row-fontScale').hidden = config.fontMode !== 'relative';
    $('extension').textContent = '.' + config.exportFormat;
    if (!busy) $('convertLabel').textContent = config.exportFormat === 'pdf' ? 'Download PDF' : 'Download Word file';
    let [name, w, h] = PAPERS[config.paperSize];
    if (config.orientation === 'l') [w, h] = [h, w];
    $('measure').textContent = `${name}, ${w} × ${h} cm`;
    drawSheet($('sheet'), config, found, w, h);
}

function status(text, kind = '') { $('status').textContent = text; $('status').className = kind; }
function progress(share) { $('progress-bar').style.transform = `scaleX(${share})`; }

function showCounts() {
    for (const out of document.querySelectorAll('[data-count]')) {
        const key = out.dataset.count, n = found[key];
        if (n === undefined) continue;
        out.textContent = key === 'chat' ? (n ? 'chat' : '') : key === 'selectedWords' ? n || '' : n || 'none';
        out.closest('.option').classList.toggle('none', !n);
    }
    $('selectionOnly').disabled = found.selectedWords === 0;
    $('selectionOnly').closest('.option').title = found.selectedWords ? `Saves only the ${found.selectedWords} selected words` : 'Select some text on the page first';
}

const blockedPage = (message) => /cannot access|cannot be scripted|gallery|chrome:\/\/|extensions?:\/\/|showing error page|manifest must request/i.test(message)
    ? 'Chrome does not let extensions read this page. Try it on a normal web page.' : message;

// ------------------------------------------------------------- opening the popup
async function start() {
    const { pdfSettings } = await chrome.storage.local.get('pdfSettings');
    if (pdfSettings) applyConfig(pdfSettings);
    refresh();
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    $('filename').placeholder = safeFilename(cleanTitle(tab?.title)) || 'document';
    try {
        const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: probePage });
        found = result || {};
        showCounts();
        refresh();
    } catch (e) { status(blockedPage(e.message), 'error'); $('convertBtn').disabled = true; $('convertBtn').style.cursor = 'not-allowed'; }
}

$('form').addEventListener('input', () => {
    refresh();
    chrome.storage.local.set({ pdfSettings: readConfig() });
});
$('reset').addEventListener('click', () => {
    const name = $('filename').value;
    $('form').reset();
    $('filename').value = name;
    refresh();
    chrome.storage.local.remove('pdfSettings');
});

// ------------------------------------------------------- answering the page script
const pictures = new Map();

async function capture() {
    for (let attempt = 0; ; attempt++) {
        try { return { dataUrl: await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }) }; }
        catch (e) {
            if (attempt >= 6 || !/quota|MAX_CAPTURE/i.test(e.message)) return { error: e.message };
            await new Promise(r => setTimeout(r, 550)); // Chrome allows two screenshots a second
        }
    }
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (!tab || sender.tab?.id !== tab.id) return;
    if (message.action === 'capture') { capture().then(reply); return true; }
    if (message.action === 'image') { pictures.set(message.id, message.src); reply(true); }
    if (message.action === 'progress' && message.total) { progress(0.05 + 0.55 * message.done / message.total); reply(true); }
});

// ------------------------------------------------------------------- converting
function save(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function convert() {
    const config = readConfig();
    config.selectionOnly = $('selectionOnly').checked;
    pictures.clear();
    progress(0.03);
    $('convertLabel').textContent = 'Reading the page…';
    status('Keep this window open until the file is saved.');

    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scanPageContent, args: [config] });
    if (!result) throw new Error('The page could not be read. Reload it and try again.');
    if (result.error === 'no-selection') throw new Error('Nothing is selected. Select some text on the page first.');
    if (!result.blocks.length) throw new Error(config.cleanMode ? 'Nothing to save was found. Try again with "Clean mode" off.' : 'This page has no text to save.');

    config.title = cleanTitle(tab.title) || result.firstPrompt || result.heading;
    config.filename = safeFilename($('filename').value) || safeFilename(config.title) || 'document';
    const pdf = config.exportFormat === 'pdf';
    $('convertLabel').textContent = pdf ? 'Laying out pages…' : 'Writing the Word file…';
    const build = pdf ? generatePDF : generateDOCX;
    const { blob, pages } = await build(result.blocks, pictures, config, (p) => progress(0.6 + 0.4 * p));
    save(blob, `${config.filename}.${config.exportFormat}`);

    const lost = result.missing ? ` ${result.missing} picture${result.missing === 1 ? '' : 's'} could not be read.` : '';
    status((pages ? `Saved, ${pages} page${pages === 1 ? '' : 's'}.` : 'Saved.') + lost, 'done');
}

$('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    $('convertBtn').disabled = true;
    try { await convert(); }
    catch (e) { console.error(e); status(blockedPage(e.message), 'error'); }
    finally {
        busy = false;
        pictures.clear();
        $('convertBtn').disabled = false;
        progress(0);
        refresh();
    }
});

start();
