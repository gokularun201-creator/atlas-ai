// Client-side Word (.doc / .docx) and PowerPoint (.pptx) generators with zero external dependencies.
import { parseBlocks, inline, titleFrom } from './pdf.js';

const enc = (s) => new TextEncoder().encode(String(s || ''));
const escXml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const runsText = (runs) => (runs || []).map((r) => r.t).join('');

// ---------- Minimal Stored-ZIP Builder (CRC32 + Little-Endian) ----------
const CRC_TBL = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TBL[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const parts = [];
  const centrals = [];
  let offset = 0;
  for (const [name, raw] of entries) {
    const nb = enc(name);
    const data = raw instanceof Uint8Array ? raw : enc(raw);
    const crc = crc32(data);
    const lh = new Uint8Array(30 + nb.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nb.length, true);
    lh.set(nb, 30);
    parts.push(lh, data);

    const ch = new Uint8Array(46 + nb.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nb.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nb, 46);
    centrals.push(ch);
    offset += lh.length + data.length;
  }
  const cdSize = centrals.reduce((s, a) => s + a.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...centrals, eocd], { type: 'application/octet-stream' });
}

// ---------- Word (.docx & .doc) ----------
function wRuns(runs, opts = {}) {
  return (runs || []).map((r) => {
    const props = [];
    if (opts.bold || r.b) props.push('<w:b/>');
    if (opts.italic || r.i) props.push('<w:i/>');
    if (r.c) props.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>');
    if (opts.color) props.push(`<w:color w:val="${opts.color}"/>`);
    if (opts.size) props.push(`<w:sz w:val="${opts.size}"/>`);
    const rPr = props.length ? `<w:rPr>${props.join('')}</w:rPr>` : '';
    return `<w:r>${rPr}<w:t xml:space="preserve">${escXml(r.t)}</w:t></w:r>`;
  }).join('');
}

function wPara(inner, pPr = '') {
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
}

export function markdownToDocx(markdown, { title } = {}) {
  const docTitle = title || titleFrom(markdown);
  const blocks = parseBlocks(markdown);
  const body = [];

  if (!(blocks[0] && blocks[0].k === 'h' && blocks[0].n === 1)) {
    body.push(wPara(wRuns([{ t: docTitle }], { bold: true, size: 40, color: '0A5FD8' }), '<w:spacing w:after="120"/>'));
  }

  for (const b of blocks) {
    if (b.k === 'h') {
      const sz = [0, 40, 30, 24][b.n] || 24;
      const col = b.n === 1 ? '0A5FD8' : '1B1B1F';
      body.push(wPara(wRuns(b.runs, { bold: true, size: sz, color: col }), '<w:spacing w:before="200" w:after="100"/>'));
    } else if (b.k === 'p') {
      body.push(wPara(wRuns(b.runs, { size: 22 }), '<w:spacing w:after="120"/>'));
    } else if (b.k === 'quote') {
      body.push(wPara(wRuns(b.runs, { italic: true, size: 22, color: '555560' }), '<w:ind w:left="360"/><w:spacing w:after="120"/>'));
    } else if (b.k === 'hr') {
      body.push(wPara('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D0D4DC"/></w:pBdr>'));
    } else if (b.k === 'list') {
      for (const it of b.items) {
        const prefix = it.mark === '•' ? '• ' : `${it.mark} `;
        const left = 360 + (it.lvl || 0) * 360;
        body.push(wPara(wRuns([{ t: prefix }, ...it.runs], { size: 22 }), `<w:ind w:left="${left}"/><w:spacing w:after="60"/>`));
      }
    } else if (b.k === 'code') {
      for (const ln of (b.lines.length ? b.lines : [''])) {
        body.push(wPara(wRuns([{ t: ln, c: true }], { size: 19, color: '222228' }), '<w:shd w:val="clear" w:color="auto" w:fill="F2F3F6"/><w:ind w:left="200"/><w:spacing w:after="40"/>'));
      }
    } else if (b.k === 'table') {
      const rows = [b.head, ...b.rows];
      const trs = rows.map((row, ri) => {
        const isHead = ri === 0;
        const tcs = row.map((cell) => {
          const shd = isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="E9EEF8"/>' : '';
          return `<w:tc><w:tcPr>${shd}</w:tcPr>${wPara(wRuns(cell, { bold: isHead, size: 20 }), '<w:spacing w:after="40"/>')}</w:tc>`;
        }).join('');
        return `<w:tr>${trsHeader(trs, isHead)}${tcs}</w:tr>`;
      }).join('');
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CFD2D9"/><w:left w:val="single" w:sz="4" w:color="CFD2D9"/><w:bottom w:val="single" w:sz="4" w:color="CFD2D9"/><w:right w:val="single" w:sz="4" w:color="CFD2D9"/><w:insideH w:val="single" w:sz="4" w:color="CFD2D9"/><w:insideV w:val="single" w:sz="4" w:color="CFD2D9"/></w:tblBorders></w:tblPr>${trs}</w:tbl>`);
    }
  }

  const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const NS_CT = 'http://schemas.openxmlformats.org/package/2006/content-types';

  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${NS_W}"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr></w:body></w:document>`;
  const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${NS_CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_R}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

  const blob = buildZip([
    ['[Content_Types].xml', ctXml],
    ['_rels/.rels', relsXml],
    ['word/document.xml', docXml],
  ]);
  return { blob: new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), title: docTitle };
}

function trsHeader(_trs, isHead) {
  return isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : '';
}

export function markdownToDoc(markdown, { title } = {}) {
  const docTitle = title || titleFrom(markdown);
  const blocks = parseBlocks(markdown);
  const html = [];
  if (!(blocks[0] && blocks[0].k === 'h' && blocks[0].n === 1)) {
    html.push(`<h1 style="color:#0a5fd8;font-family:Segoe UI,Arial,sans-serif;">${escXml(docTitle)}</h1>`);
  }
  const spanRuns = (runs) => (runs || []).map((r) => {
    let t = escXml(r.t);
    if (r.c) t = `<code style="background:#f2f3f6;padding:1px 4px;font-family:Consolas,monospace;">${t}</code>`;
    if (r.b) t = `<b>${t}</b>`;
    if (r.i) t = `<i>${t}</i>`;
    return t;
  }).join('');
  for (const b of blocks) {
    if (b.k === 'h') html.push(`<h${b.n} style="color:${b.n === 1 ? '#0a5fd8' : '#1b1b1f'};margin:14px 0 6px;">${spanRuns(b.runs)}</h${b.n}>`);
    else if (b.k === 'p') html.push(`<p style="margin:6px 0;line-height:1.5;">${spanRuns(b.runs)}</p>`);
    else if (b.k === 'quote') html.push(`<blockquote style="border-left:3px solid #c9ccd3;padding-left:10px;color:#555;font-style:italic;">${spanRuns(b.runs)}</blockquote>`);
    else if (b.k === 'hr') html.push('<hr>');
    else if (b.k === 'list') html.push(`<ul>${b.items.map((it) => `<li>${spanRuns(it.runs)}</li>`).join('')}</ul>`);
    else if (b.k === 'code') html.push(`<pre style="background:#f2f3f6;padding:8px;font-family:Consolas,monospace;">${escXml(b.lines.join('\n'))}</pre>`);
    else if (b.k === 'table') {
      const th = `<tr>${b.head.map((c) => `<th style="background:#e9eef8;border:1px solid #cfd2d9;padding:6px;text-align:left;">${spanRuns(c)}</th>`).join('')}</tr>`;
      const tr = b.rows.map((r) => `<tr>${r.map((c) => `<td style="border:1px solid #cfd2d9;padding:6px;">${spanRuns(c)}</td>`).join('')}</tr>`).join('');
      html.push(`<table style="border-collapse:collapse;width:100%;margin:8px 0;">${th}${tr}</table>`);
    }
  }
  const doc = `<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${escXml(docTitle)}</title></head><body style="font-family:Segoe UI,Arial,sans-serif;color:#1b1b1f;">${html.join('')}</body></html>`;
  return { blob: new Blob([doc], { type: 'application/msword' }), title: docTitle };
}

// ---------- PowerPoint (.pptx) ----------
function parseSlides(content, fallbackTitle) {
  const raw = String(content || '').trim();
  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : (parsed.slides || []);
      if (arr.length) {
        return {
          title: parsed.title || fallbackTitle || arr[0].title || 'Presentation',
          slides: arr.map((s) => ({
            title: String(s.title || 'Slide'),
            subtitle: String(s.subtitle || ''),
            bullets: Array.isArray(s.bullets) ? s.bullets.map(String) : (s.body ? [String(s.body)] : []),
            notes: String(s.notes || ''),
          })),
        };
      }
    } catch { /* fall back to markdown */ }
  }
  const chunks = raw.split(/\n-{3,}\n/).map((c) => c.trim()).filter(Boolean);
  const parts = chunks.length > 1 ? chunks : raw.split(/(?=^#{1,2}\s+)/m).map((c) => c.trim()).filter(Boolean);
  const slides = (parts.length ? parts : [raw]).map((chunk, idx) => {
    const blocks = parseBlocks(chunk);
    let title = idx === 0 ? (fallbackTitle || 'Presentation') : `Slide ${idx + 1}`;
    const bullets = [];
    let subtitle = '';
    for (const b of blocks) {
      if (b.k === 'h' && title === (idx === 0 ? (fallbackTitle || 'Presentation') : `Slide ${idx + 1}`)) {
        title = runsText(b.runs);
      } else if (b.k === 'h') {
        bullets.push(runsText(b.runs));
      } else if (b.k === 'p') {
        const t = runsText(b.runs);
        if (idx === 0 && !subtitle && !bullets.length) subtitle = t;
        else bullets.push(t);
      } else if (b.k === 'list') {
        for (const it of b.items) bullets.push(runsText(it.runs));
      } else if (b.k === 'table') {
        bullets.push(b.head.map(runsText).join(' | '));
        for (const r of b.rows.slice(0, 6)) bullets.push(r.map(runsText).join(' | '));
      }
    }
    return { title, subtitle, bullets: bullets.slice(0, 8), notes: '' };
  });
  return { title: slides[0]?.title || fallbackTitle || 'Presentation', slides };
}

function pShape(id, name, x, y, w, h, fillHex, parasXml) {
  const spFill = fillHex ? `<a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>` : '<a:noFill/>';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${escXml(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${spFill}<a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" anchor="t"/><a:lstStyle/>${parasXml}</p:txBody></p:sp>`;
}

function aPara(text, { size = 2000, bold = false, color = '1B1B1F', align = 'l', spaceAfter = 120 } = {}) {
  return `<a:p><a:pPr algn="${align}"><a:spcAft><a:spcPts val="${spaceAfter}"/></a:spcAft></a:pPr><a:r><a:rPr lang="en-US" sz="${size}" b="${bold ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${escXml(text)}</a:t></a:r></a:p>`;
}

export function slidesToPptx(content, { title } = {}) {
  const deck = parseSlides(content, title);
  const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
  const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS_PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const NS_CT = 'http://schemas.openxmlformats.org/package/2006/content-types';

  const entries = [];
  const slideRels = [];
  const slideIds = [];
  const ctOverrides = [
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
  ];

  // Widescreen 16:9: 12192000 x 6858000 EMU
  deck.slides.forEach((s, idx) => {
    const num = idx + 1;
    const isCover = idx === 0;
    const bgHex = isCover ? '0F172A' : 'F8FAFC';
    const shapes = [];
    if (isCover) {
      shapes.push(pShape(2, 'AccentBar', 762000, 1450000, 900000, 90000, '0A7CFF', '<a:p/>'));
      shapes.push(pShape(3, 'CoverTitle', 762000, 1700000, 10668000, 1800000, null, aPara(s.title, { size: 4200, bold: true, color: 'FFFFFF', spaceAfter: 200 })));
      const sub = s.subtitle || s.bullets.join(' · ') || 'Generated with Outerspace AI Agent';
      shapes.push(pShape(4, 'CoverSub', 762000, 3600000, 10668000, 1400000, null, aPara(sub, { size: 2200, color: 'CBD5E1' })));
      shapes.push(pShape(5, 'Footer', 762000, 6150000, 10668000, 400000, null, aPara('Outerspace AI Agent', { size: 1200, color: '94A3B8' })));
    } else {
      shapes.push(pShape(2, 'TopBar', 0, 0, 12192000, 110000, '0A7CFF', '<a:p/>'));
      shapes.push(pShape(3, 'SlideTitle', 762000, 360000, 10668000, 800000, null, aPara(s.title, { size: 3000, bold: true, color: '0F172A' })));
      const bodyParas = (s.bullets.length ? s.bullets : ['Key points']).map((b) => aPara('•  ' + b, { size: 2000, color: '1E293B', spaceAfter: 180 })).join('');
      shapes.push(pShape(4, 'Body', 762000, 1300000, 10668000, 4700000, 'FFFFFF', bodyParas));
      shapes.push(pShape(5, 'PageNum', 762000, 6250000, 10668000, 350000, null, aPara(`${num} / ${deck.slides.length}`, { size: 1200, color: '64748B', align: 'r' })));
    }
    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    const sRelXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PR}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>`;
    entries.push([`ppt/slides/slide${num}.xml`, slideXml]);
    entries.push([`ppt/slides/_rels/slide${num}.xml.rels`, sRelXml]);
    ctOverrides.push(`<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    const rId = `rId${num + 1}`;
    slideRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`);
    slideIds.push(`<p:sldId id="${255 + num}" r:id="${rId}"/>`);
  });

  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="${NS_A}" name="Outerspace"><a:themeElements><a:clrScheme name="Outerspace"><a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="F8FAFC"/></a:lt2><a:accent1><a:srgbClr val="0A7CFF"/></a:accent1><a:accent2><a:srgbClr val="38BDF8"/></a:accent2><a:accent3><a:srgbClr val="6366F1"/></a:accent3><a:accent4><a:srgbClr val="10B981"/></a:accent4><a:accent5><a:srgbClr val="F59E0B"/></a:accent5><a:accent6><a:srgbClr val="EC4899"/></a:accent6><a:hlink><a:srgbClr val="0A7CFF"/></a:hlink><a:folHlink><a:srgbClr val="6366F1"/></a:folHlink></a:clrScheme><a:fontScheme name="Outerspace"><a:majorFont><a:latin typeface="Calibri"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme><a:fmtScheme name="Outerspace"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  const layoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" type="blank"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sldLayout>`;
  const layoutRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PR}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;
  const masterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;
  const masterRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PR}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`;
  const presXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slideIds.join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  const presRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PR}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slideRels.join('')}</Relationships>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PR}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`;
  const ctXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${NS_CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${ctOverrides.join('')}</Types>`;

  entries.push(
    ['[Content_Types].xml', ctXml],
    ['_rels/.rels', rootRels],
    ['ppt/presentation.xml', presXml],
    ['ppt/_rels/presentation.xml.rels', presRels],
    ['ppt/slideMasters/slideMaster1.xml', masterXml],
    ['ppt/slideMasters/_rels/slideMaster1.xml.rels', masterRels],
    ['ppt/slideLayouts/slideLayout1.xml', layoutXml],
    ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', layoutRels],
    ['ppt/theme/theme1.xml', themeXml],
  );

  const zip = buildZip(entries);
  return {
    blob: new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }),
    title: deck.title,
    slides: deck.slides.length,
  };
}
