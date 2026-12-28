// docx-generator.js
// Writes a real Word file (.docx): opens in Word, Google Docs, LibreOffice and phones, with pictures inside.
import { dataUrlBytes, mix, readable, sizeOf, withSpeakers, HEADING_SCALE, SPEAKER_COLOR } from './blocks.js';
import { zip } from './zip.js';

const FONTS = { helvetica: 'Arial', times: 'Times New Roman', courier: 'Courier New' };
const PAPER = { a4: [11906, 16838], letter: [12240, 15840], legal: [12240, 20160] }; // twentieths of a point
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const xml = (s) => String(s).toWellFormed().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (color) => color.slice(1).toUpperCase();
const twips = (pt) => Math.round(pt * 20);

/** Resolves to { blob }. */
export async function generateDOCX(blocks, pictures, config, onProgress = () => {}) {
    const S = config.fontSize, paper = config.bgColor, ink = config.textColor;
    const tint = mix(paper, ink, 0.055), hairline = mix(paper, ink, 0.28);
    let [pageW, pageH] = PAPER[config.paperSize] || PAPER.a4;
    if (config.orientation === 'l') [pageW, pageH] = [pageH, pageW];
    const m = Object.fromEntries(Object.entries(config.margins).map(([k, cm]) => [k, Math.round(cm * 566.93)]));
    const colW = Math.floor((pageW - m.left - m.right - (config.columnCount - 1) * 320) / config.columnCount);
    if (colW < 1440) throw new Error('The margins leave no room for text. Make them smaller.');

    const media = [], links = [], mediaIds = new Map(), linkIds = new Map();
    let drawing = 0;

    function picture(img, wPt, hPt) {
        const src = pictures.get(img.id);
        if (!src) return '';
        if (!mediaIds.has(img.id)) {
            const { type, bytes } = dataUrlBytes(src), name = `image${media.length + 1}.${type === 'image/jpeg' ? 'jpeg' : 'png'}`;
            media.push({ name, bytes }); mediaIds.set(img.id, `rIdImg${media.length}`);
        }
        const n = ++drawing, cx = Math.max(1, Math.round(wPt * 12700)), cy = Math.max(1, Math.round(hPt * 12700));
        return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}" descr="${xml((img.tex || '').slice(0, 250))}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${mediaIds.get(img.id)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
    }

    const look = ({ font, b, i, s, color, lower, size, u, fill, vert }) => '<w:rPr>'
        + (font ? `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>` : '')
        + (b ? '<w:b/><w:bCs/>' : '') + (i ? '<w:i/><w:iCs/>' : '') + (s ? '<w:strike/>' : '')
        + (color ? `<w:color w:val="${hex(color)}"/>` : '') + (lower ? `<w:position w:val="${lower}"/>` : '')
        + (size ? `<w:sz w:val="${Math.round(size * 2)}"/><w:szCs w:val="${Math.round(size * 2)}"/>` : '')
        + (u ? '<w:u w:val="single"/>' : '') + (fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(fill)}"/>` : '')
        + (vert ? `<w:vertAlign w:val="${vert}"/>` : '') + '</w:rPr>';

    const textRun = (text, props) => `<w:r>${look(props)}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;

    function runsXml(runs, kind, maxPt, bold) {
        const heading = /^h\d$/.test(kind);
        return runs.map(run => {
            if (run.br) return '<w:r><w:br/></w:r>';
            const size = sizeOf(run, kind, config);
            if (run.img) {
                const k = Math.min(1, maxPt / (run.em.w * size));
                const pic = picture(run.img, run.em.w * size * k, run.em.h * size * k);
                return pic && `<w:r>${look({ lower: -Math.round(run.em.depth * size * k * 2) || 0 })}${pic}</w:r>`;
            }
            const out = textRun(run.text, { font: run.code && 'Courier New', b: run.b || heading || bold, i: run.i, s: run.s, u: run.u, color: run.who && readable(SPEAKER_COLOR[run.who], paper), size: run.code ? size * 0.92 : size, fill: run.code && tint, vert: run.sub ? 'subscript' : run.sup ? 'superscript' : '' });
            if (!run.href) return out;
            if (!linkIds.has(run.href)) { links.push(run.href); linkIds.set(run.href, `rIdLink${links.length}`); }
            return `<w:hyperlink r:id="${linkIds.get(run.href)}">${out}</w:hyperlink>`;
        }).join('');
    }

    const lineRule = Math.round(240 * Math.max(0.8, config.lineHeightMultiplier / 1.15)); // Word's "single" is already about 1.15
    const spacing = (before, after, line = lineRule) => `<w:spacing w:before="${twips(before)}" w:after="${twips(after)}" w:line="${line}" w:lineRule="auto"/>`;

    function paragraph(b) {
        const heading = /^h\d$/.test(b.kind), math = b.kind === 'math';
        const quote = Math.min(b.quote || 0, 4), indent = twips(S * 1.5) * Math.min(b.indent || 0, 6), left = indent + quote * twips(S * 0.9);
        const hang = b.marker ? twips(S * 1.5) : 0;
        return '<w:p><w:pPr>' + (heading ? `<w:pStyle w:val="Heading${b.kind[1]}"/>` : '') + (heading || b.keepNext ? '<w:keepNext/>' : '')
            + (quote || b.turn ? '<w:pBdr>' + (b.turn ? `<w:top w:val="single" w:sz="4" w:space="6" w:color="${hex(hairline)}"/>` : '') + (quote ? `<w:left w:val="single" w:sz="12" w:space="6" w:color="${hex(hairline)}"/>` : '') + '</w:pBdr>' : '')
            + (hang ? `<w:tabs><w:tab w:val="left" w:pos="${left}"/></w:tabs>` : '')
            + (heading ? spacing(S * 0.85, S * 0.25) : b.turn ? spacing(S, S * 0.4) : spacing(b.marker ? S * 0.1 : S * 0.2, b.indent ? S * 0.12 : S * 0.35))
            + (left ? `<w:ind w:left="${left}"${hang ? ` w:hanging="${hang}"` : ''}/>` : '') + (math ? '<w:jc w:val="center"/>' : '') + '</w:pPr>'
            + (b.marker ? textRun(b.marker, { size: sizeOf(b.runs.find(r => r.size) || {}, 'p', config) }) + '<w:r><w:tab/></w:r>' : '')
            + runsXml(b.runs, b.kind, (colW - left) / 20) + '</w:p>';
    }

    function code(b) {
        const size = Math.max(5, Math.min(S, 14) * 0.86), left = twips(S * 1.5) * Math.min(b.indent || 0, 6) + 100;
        const side = (n) => `<w:${n} w:val="single" w:sz="4" w:space="4" w:color="${hex(mix(paper, ink, 0.14))}"/>`;
        const body = b.lines.map((line, i) => (i ? '<w:r><w:br/></w:r>' : '') + line.map(p => textRun(p.text, { font: 'Courier New', size, color: p.color && readable(p.color, tint) })).join('')).join('');
        return `<w:p><w:pPr><w:pBdr>${side('top') + side('left') + side('bottom') + side('right')}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${hex(tint)}"/>${spacing(S * 0.6, S * 0.8, 240)}<w:ind w:left="${left}" w:right="100"/></w:pPr>${body}</w:p>`;
    }

    function table(b) {
        const each = Math.floor(colW / b.columns), size = 0.95;
        const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(n => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="${hex(hairline)}"/>`).join('');
        const open = []; // cells still running down from the rows above, by column
        const rows = b.rows.map((row, r) => {
            let c = 0, out = '';
            const cell = (span, merge, head, body) => `<w:tc><w:tcPr><w:tcW w:w="${each * span}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${merge}${head ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(tint)}"/>` : ''}</w:tcPr><w:p><w:pPr>${spacing(S * 0.15, S * 0.15)}</w:pPr>${body}</w:p></w:tc>`;
            const carry = () => { while (open[c]?.left > 0) { const o = open[c]; o.left--; out += cell(o.span, '<w:vMerge/>', o.head, ''); c += o.span; } };
            carry();
            for (const x of row) {
                if (c >= b.columns) break;
                const span = Math.min(x.colspan, b.columns - c), down = Math.min(x.rowspan || 1, b.rows.length - r);
                out += cell(span, down > 1 ? '<w:vMerge w:val="restart"/>' : '', x.head, runsXml(x.runs, 'p', (each * span - 160) / 20 * size, x.head));
                open[c] = { left: down - 1, span, head: x.head };
                c += span; carry();
            }
            if (c < b.columns) out += cell(b.columns - c, '', false, '');
            return `<w:tr><w:trPr><w:cantSplit/>${row.length && row.every(x => x.head) && r < 2 ? '<w:tblHeader/>' : ''}</w:trPr>${out}</w:tr>`;
        }).join('');
        return `<w:tbl><w:tblPr><w:tblW w:w="${each * b.columns}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${each}"/>`.repeat(b.columns)}</w:tblGrid>${rows}</w:tbl><w:p><w:pPr>${spacing(0, S * 0.3, 120)}</w:pPr></w:p>`;
    }

    function image(b) {
        let w = Math.min(b.img.w * 0.75, colW / 20), h = w * b.img.h / b.img.w;
        const max = (pageH - m.top - m.bottom) / 20 - S * 2;
        if (h > max) { w *= max / h; h = max; }
        const pic = picture(b.img, w, h);
        return pic && `<w:p><w:pPr>${spacing(S * 0.4, S * 0.5, 240)}<w:jc w:val="center"/></w:pPr><w:r>${pic}</w:r></w:p>`;
    }

    const list = withSpeakers(blocks);
    const body = list.map((b) => b.type === 'para' ? paragraph(b) : b.type === 'code' ? code(b) : b.type === 'table' ? table(b) : b.type === 'image' ? image(b)
        : b.type === 'rule' ? `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="${hex(hairline)}"/></w:pBdr>${spacing(0, S * 0.5, 120)}</w:pPr></w:p>` : '').join('');
    onProgress(0.6);

    const coloured = paper.toLowerCase() !== '#ffffff';
    const section = `<w:sectPr>${config.showPageNumbers ? '<w:footerReference w:type="default" r:id="rIdFooter"/>' : ''}<w:pgSz w:w="${pageW}" w:h="${pageH}"${config.orientation === 'l' ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${m.top}" w:right="${m.right}" w:bottom="${m.bottom}" w:left="${m.left}" w:header="${Math.min(400, m.top)}" w:footer="${Math.max(150, Math.min(400, Math.round(m.bottom / 2) - 80))}" w:gutter="0"/><w:cols w:num="${config.columnCount}" w:space="320"/></w:sectPr>`;
    const headings = [1, 2, 3, 4, 5, 6].map(n => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${Math.round(S * HEADING_SCALE['h' + n] * 2)}"/></w:rPr></w:style>`).join('');
    const rel = (id, type, target, external) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`;
    const RELS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
    const kind = (part, name) => `<Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${name}+xml"/>`;

    const files = [
        { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${kind('document', 'document.main')}${kind('styles', 'styles')}${kind('settings', 'settings')}${kind('footer1', 'footer')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
        { name: '_rels/.rels', data: `${HEAD}<Relationships ${RELS}>${rel('rId1', 'officeDocument', 'word/document.xml')}<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
        { name: 'docProps/core.xml', data: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(config.title || config.filename)}</dc:title></cp:coreProperties>` },
        { name: 'word/document.xml', data: `${HEAD}<w:document ${NS}>${coloured ? `<w:background w:color="${hex(paper)}"/>` : ''}<w:body>${body}${section}</w:body></w:document>` },
        { name: 'word/styles.xml', data: `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONTS[config.fontStyle]}" w:hAnsi="${FONTS[config.fontStyle]}" w:cs="${FONTS[config.fontStyle]}"/><w:color w:val="${hex(ink)}"/><w:sz w:val="${Math.round(S * 2)}"/><w:szCs w:val="${Math.round(S * 2)}"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${headings}</w:styles>` },
        { name: 'word/settings.xml', data: `${HEAD}<w:settings ${NS}>${coloured ? '<w:displayBackgroundShape/>' : ''}<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>` },
        { name: 'word/footer1.xml', data: `${HEAD}<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>` },
        { name: 'word/_rels/document.xml.rels', data: `${HEAD}<Relationships ${RELS}>${rel('rIdStyles', 'styles', 'styles.xml')}${rel('rIdSettings', 'settings', 'settings.xml')}${rel('rIdFooter', 'footer', 'footer1.xml')}${media.map((f, i) => rel(`rIdImg${i + 1}`, 'image', `media/${f.name}`)).join('')}${links.map((url, i) => rel(`rIdLink${i + 1}`, 'hyperlink', url, true)).join('')}</Relationships>` },
        ...media.map(f => ({ name: `word/media/${f.name}`, data: f.bytes }))
    ];
    const blob = await zip(files, DOCX);
    onProgress(1);
    return { blob };
}
