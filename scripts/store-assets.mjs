// Renders the Chrome Web Store images (store icon, screenshots, promo tiles) from the extension's real UI.
// Usage: pnpm build && node scripts/store-assets.mjs [outDir]   (default: store-assets/, which is git-ignored)
// Pages (options, setup, popup) are the built extension's own pages, loaded unpacked in Chromium. The dictation bubble
// is src/content/bubble.ts, bundled and driven with the same calls content.ts makes. All page content is mock data.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const out = resolve(process.argv[2] ?? join(root, 'store-assets'));
mkdirSync(out, { recursive: true });

const svg = readFileSync(join(root, 'assets/icon.svg'), 'utf8');
const svgUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const FONT = `system-ui, -apple-system, "Segoe UI", "Noto Sans Thai", "Sukhumvit Set", Thonburi, sans-serif`;

// ---------- PNG: drop the alpha channel (the Store wants 24-bit screenshots and tiles) ----------
function toRgb(png) {
  let p = 8, w, h, bitDepth, colorType; const idat = [];
  while (p < png.length) {
    const len = png.readUInt32BE(p), type = png.toString('ascii', p + 4, p + 8), data = png.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; if (data[12]) throw new Error('interlaced PNG'); }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  if (bitDepth !== 8 || ![2, 6].includes(colorType)) throw new Error(`unsupported PNG ${bitDepth}/${colorType}`);
  const bpp = colorType === 6 ? 4 : 3, stride = w * bpp, raw = inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0, b = y ? px[row - stride + x] : 0, c = x >= bpp && y ? px[row - stride + x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
  }
  const rgb = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = y * stride + x * bpp, d = y * (w * 3 + 1) + 1 + x * 3, a = bpp === 4 ? px[s + 3] / 255 : 1;
    for (let k = 0; k < 3; k++) rgb[d + k] = Math.round(px[s + k] * a + 255 * (1 - a)); // flatten on white
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type, 'ascii'), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([png.subarray(0, 8), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rgb, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- the real bubble, bundled as a classic script ----------
const bundled = await build({
  configFile: false, logLevel: 'silent',
  build: { write: false, target: 'es2022', minify: false, lib: { entry: join(root, 'src/content/bubble.ts'), formats: ['iife'], name: 'PhutBubble', fileName: () => 'bubble.js' } },
});
const bubbleJs = [bundled].flat()[0].output[0].code;

// ---------- browser with the unpacked extension ----------
const profile = mkdtempSync(join(tmpdir(), 'phut-store-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, colorScheme: 'light', locale: 'en-US', deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
const ext = `chrome-extension://${new URL(sw.url()).host}`;
await new Promise((r) => setTimeout(r, 500));
for (const p of context.pages()) if (p.url().startsWith(ext)) await p.close();

// Shots are taken at 2x so they stay sharp when the composition enlarges them. `clip` may be a function of what fn returns.
async function shot(fn, { width, height, clip } = {}) {
  const page = await context.newPage();
  await page.setViewportSize({ width, height });
  const got = await fn(page);
  await page.waitForTimeout(250);
  const b = await page.screenshot({ clip: typeof clip === 'function' ? clip(got) : clip, animations: 'disabled' });
  await page.close();
  return b.toString('base64');
}

/** Puts the bubble next to the caret in `sel`, the way content.ts does on 'begin', 'status' and 'preview'. */
async function bubble(page, sel, o) {
  await page.addScriptTag({ content: bubbleJs });
  return page.evaluate(({ sel, o }) => {
    const field = document.querySelector(sel);
    field.focus();
    if (field.isContentEditable) {
      // caret at the end of the last text, as after typing
      const t = [...field.childNodes].filter((n) => n.nodeType === 3).pop();
      const r = document.createRange(); r.setStart(t, t.length); r.collapse(true);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
    const b = new window.PhutBubble.Bubble(document);
    b.show(field);
    b.set({ text: '', state: 'loading', status: 'Starting…' });
    b.set({ state: 'listening', status: '' });
    b.set(o);
    b.place(field);
    const r = field.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }, { sel, o });
}

// ---------- mock pages (generic, no real brands) ----------
const MAIL = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;font:14px/1.5 ${FONT};color:#202124;background:#f3f5f8;display:flex;height:100vh}
nav{width:210px;padding:18px 14px;background:#f3f5f8} .logo{display:flex;gap:8px;align-items:center;font-weight:600;font-size:17px;color:#3b4a5c;margin:0 0 18px 6px}
.logo i{width:26px;height:26px;border-radius:7px;background:#4b6584;display:inline-block}
.new{background:#dbe6f3;border-radius:14px;padding:12px 18px;font-weight:600;color:#1d2f45;margin-bottom:14px;display:inline-block}
nav div.f{padding:6px 12px;border-radius:16px;color:#3c4043} nav div.f.on{background:#d3e3fd;font-weight:600}
.list{width:330px;background:#fff;border-radius:14px 0 0 0;margin-top:10px;border-right:1px solid #eceff3}
.m{padding:12px 16px;border-bottom:1px solid #f0f2f5} .m b{display:block;font-size:13px} .m span{color:#5f6368;font-size:12.5px}
.m.sel{background:#eef3fb}
.compose{flex:1;background:#fff;margin:10px 10px 0 0;border-radius:0 14px 0 0;display:flex;flex-direction:column}
.bar{padding:12px 20px;font-weight:600;border-bottom:1px solid #eceff3;display:flex;justify-content:space-between}
.row{padding:9px 20px;border-bottom:1px solid #eceff3;color:#5f6368} .row b{color:#202124;font-weight:400;margin-left:8px}
.chip{display:inline-block;background:#eef1f5;border-radius:12px;padding:0 10px;color:#202124;margin-left:6px}
#body{flex:1;padding:16px 20px;outline:none;font-size:15px;line-height:1.7}
.send{margin:0 20px 18px;align-self:flex-start;background:#2f5d8a;color:#fff;border-radius:18px;padding:8px 22px;font-weight:600}
</style></head><body>
<nav><div class="logo"><i></i>Mail</div><div class="new">✎ Compose</div>
<div class="f on">Inbox <span style="float:right">12</span></div><div class="f">Starred</div><div class="f">Sent</div><div class="f">Drafts <span style="float:right">1</span></div><div class="f">Projects</div></nav>
<div class="list">
<div class="m"><b>Somchai K.</b><span>Q3 review: ส่งตัวเลขภายในวันพุธ</span></div>
<div class="m sel"><b>Nicha P.</b><span>Re: Project kickoff · สไลด์ประชุม</span></div>
<div class="m"><b>Design team</b><span>New mockups for the onboarding flow</span></div>
<div class="m"><b>Anan T.</b><span>นัดลูกค้าวันศุกร์ บ่ายสองโมง</span></div>
<div class="m"><b>Facilities</b><span>Meeting room booking confirmed</span></div>
<div class="m"><b>Kanya W.</b><span>ขอบคุณสำหรับ feedback ครับ</span></div>
<div class="m"><b>HR</b><span>Reminder: update your leave plan</span></div>
</div>
<div class="compose"><div class="bar">Re: Project kickoff<span style="color:#5f6368;font-weight:400">— ✕</span></div>
<div class="row">To<span class="chip">Nicha P.</span></div>
<div class="row">Subject<b>Re: Project kickoff · สไลด์ประชุม</b></div>
<div id="body" contenteditable="true">สวัสดีครับคุณนิชา<br><br>ขอบคุณสำหรับ agenda ครับ ผมดู timeline แล้ว โอเคเลยครับ<br>อีกเรื่องครับ </div>
<div class="send">Send</div></div>
</body></html>`;

const CLINIC = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;font:14px/1.5 ${FONT};color:#1f2a37;background:#eef2f5}
header{background:#1f5f6b;color:#fff;padding:12px 24px;font-weight:600;display:flex;justify-content:space-between}
header span{font-weight:400;opacity:.85}
.card{background:#fff;margin:18px 24px;border-radius:10px;padding:18px 22px;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.pt{display:grid;grid-template-columns:repeat(4,1fr);gap:8px 18px;font-size:13px} .pt div span{display:block;color:#6b7785;font-size:12px}
label{display:block;font-weight:600;font-size:13px;margin:14px 0 6px;color:#33475b}
.f{border:1px solid #c9d3dc;border-radius:8px;padding:10px 12px;min-height:64px;outline:none;font-size:15px;line-height:1.6;background:#fff}
.f:focus{border-color:#1f7a8c;box-shadow:0 0 0 3px rgba(31,122,140,.15)}
</style></head><body>
<header>Outpatient record · Demo Clinic<span>Room 3 · Dr. A. Example</span></header>
<div class="card"><div class="pt"><div><span>Patient</span>Test Patient (mock)</div><div><span>HN</span>00-000000</div><div><span>Age / Sex</span>45 / F</div><div><span>Visit</span>10 Dec 2026</div></div></div>
<div class="card">
<label>Chief complaint · อาการสำคัญ</label><div class="f" contenteditable="true">ไข้ ไอ เจ็บคอ มาสามวัน</div>
<label>Present illness · ประวัติปัจจุบัน</label><div class="f" id="hpi" contenteditable="true">ไข้ต่ำๆ ไอมีเสมหะ </div>
<label>Plan · แผนการรักษา</label><div class="f" id="plan" contenteditable="true"></div>
</div></body></html>`;

// ---------- capture ----------
const mailShot = await shot(async (p) => {
  await p.setContent(MAIL);
  await bubble(p, '#body', { text: 'ขอส่ง slide เรื่อง project review ให้ภายในวันศุกร์นะครับ', level: 0.55 });
}, { width: 1120, height: 600 });

// the field's label, the field and the bubble under the caret
const closeClip = (r) => ({ x: r.x - 14, y: r.y - 34, width: 460, height: 150 });
const closeA = await shot(async (p) => {
  await p.setContent(CLINIC);
  return bubble(p, '#hpi', { text: 'ทานยา paracetamol แล้วดีขึ้น', level: 0.4 });
}, { width: 760, height: 560, clip: closeClip });

const closeB = await shot(async (p) => {
  await p.setContent(CLINIC);
  return bubble(p, '#hpi', { text: '', status: 'Removed the last phrase', level: 0 });
}, { width: 760, height: 560, clip: closeClip });

const optionsShot = await shot(async (p) => { await p.goto(`${ext}/pages/options.html`); await p.waitForFunction(() => document.getElementById('key').textContent !== 'not set').catch(() => {}); }, { width: 860, height: 452 });

const setupShot = await shot(async (p) => {
  await p.goto(`${ext}/pages/setup.html`);
  // the fake-UI flag grants the microphone, so the page shows its real "allowed" state
  if (await p.isEnabled('#mic')) await p.click('#mic');
  await p.waitForSelector('#micState.ok');
}, { width: 1000, height: 525 });

const popupShot = await shot(async (p) => {
  await p.goto(`${ext}/pages/popup.html`); await p.waitForTimeout(300);
  return p.evaluate(() => document.querySelector('main').getBoundingClientRect().height);
}, { width: 280, height: 400, clip: (h) => ({ x: 0, y: 0, width: 280, height: Math.ceil(h) }) });

await context.close();
rmSync(profile, { recursive: true, force: true });

// ---------- composition ----------
const L = {
  en: {
    a: ['Type with your voice, in Thai and English', 'Mix both languages in one sentence. Each phrase is typed into the field when you pause.'],
    b: ['Watch it listen, then fix it with your voice', 'The bubble shows what Phut hears. Commands work in both languages.'],
    c: ['Simple settings, kept on your computer', 'One shortcut to start and stop. Voice commands, pause length and memory use.'],
    d: ['Ready in a minute', 'Allow the microphone once, click into a field and press Alt+Shift+D.'],
    e: ['Your voice stays on your computer', 'The speech model runs inside Chrome on this computer.'],
    cmds: 'Voice commands', esc: 'Esc drops the phrase you are saying.<br>Ctrl+Z (⌘Z) undoes the last phrase.',
    l1: 'While you speak', l2: 'After “scratch that” · “ลบวลีล่าสุด”', pop: 'Phut in the toolbar',
    feats: [['Works in any web app', 'Email, chat, forms, notes: any text field you can type in.'], ['Audio never leaves your computer', 'No account, no cloud, no analytics. Works offline.'], ['Thai and English together', 'Speak the way you talk at work, switching mid-sentence.']],
    tag: 'Thai & English voice typing', tagline: 'On your computer. On any website.',
  },
  th: {
    a: ['พิมพ์ด้วยเสียง ภาษาไทยและอังกฤษ', 'พูดสลับสองภาษาในประโยคเดียวได้ หยุดพูดเมื่อไหร่ ข้อความก็ถูกพิมพ์ลงช่องทันที'],
    b: ['เห็นสิ่งที่ได้ยิน แก้ไขได้ด้วยเสียง', 'บับเบิลแสดงสิ่งที่ Phut ได้ยิน คำสั่งเสียงใช้ได้ทั้งไทยและอังกฤษ'],
    c: ['ตั้งค่าง่าย เก็บไว้บนเครื่องของคุณ', 'ปุ่มลัดเดียวสำหรับเริ่มและหยุด คำสั่งเสียง ระยะหยุดพูด และการใช้หน่วยความจำ'],
    d: ['พร้อมใช้ในหนึ่งนาที', 'อนุญาตไมโครโฟนครั้งเดียว คลิกในช่องข้อความ แล้วกด Alt+Shift+D'],
    e: ['เสียงของคุณอยู่บนเครื่องของคุณ', 'โมเดลแปลงเสียงเป็นข้อความทำงานใน Chrome บนเครื่องนี้'],
    cmds: 'คำสั่งเสียง', esc: 'Esc ยกเลิกวลีที่กำลังพูด<br>Ctrl+Z (⌘Z) ย้อนวลีล่าสุด',
    l1: 'ระหว่างที่คุณพูด', l2: 'หลังพูดว่า “ลบวลีล่าสุด” หรือ “scratch that”', pop: 'ปุ่ม Phut บนแถบเครื่องมือ',
    feats: [['ใช้ได้กับทุกเว็บแอป', 'อีเมล แชต แบบฟอร์ม โน้ต ทุกช่องที่พิมพ์ได้'], ['เสียงไม่ออกจากเครื่อง', 'ไม่ต้องมีบัญชี ไม่ใช้คลาวด์ ไม่มีการเก็บสถิติ ใช้แบบออฟไลน์ได้'], ['ไทยและอังกฤษในประโยคเดียว', 'พูดแบบที่คุณพูดในที่ทำงาน สลับภาษากลางประโยคได้']],
    tag: 'พิมพ์ด้วยเสียง ไทยและอังกฤษ', tagline: 'ทำงานบนเครื่องของคุณ ใช้ได้ทุกเว็บไซต์',
  },
};
const ic = (d) => `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = [
  ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 13h6M7 16h10"/>'),
  ic('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  '<span style="font-size:19px;font-weight:700;letter-spacing:-.02em">ก A</span>',
];
const CMDS = [['new line', 'ขึ้นบรรทัดใหม่'], ['new paragraph', 'ขึ้นย่อหน้าใหม่'], ['scratch that', 'ลบวลีล่าสุด'], ['stop dictation', 'หยุดพิมพ์'], ['comma · full stop', 'คอมมา · ฟูลสต็อป']];

const BASE = `*{box-sizing:border-box} html,body{margin:0} body{font-family:${FONT};color:#1f1f1f;-webkit-font-smoothing:antialiased}`;
const frame = (img, url, { w = 1120, h } = {}) => `<div class="win" style="width:${w}px">
  <div class="tb"><i></i><i></i><i></i><span>${url}</span></div><img src="data:image/png;base64,${img}" style="display:block;width:${w}px${h ? `;height:${h}px;object-fit:cover;object-position:top` : ''}"></div>`;
const SHOT_CSS = `${BASE}
body{width:1280px;height:800px;overflow:hidden;background:linear-gradient(180deg,#fff 0%,#fbf1ef 100%);position:relative}
.cap{position:absolute;left:80px;right:80px;top:40px} .cap h1{margin:0;font-size:38px;line-height:1.25;font-weight:700;letter-spacing:-.01em}
.cap p{margin:8px 0 0;font-size:19px;color:#5f6368} .brand{position:absolute;right:80px;top:46px;display:flex;align-items:center;gap:8px;font-weight:700;font-size:20px}
.brand img{width:34px;height:34px}
.win{position:absolute;left:80px;top:178px;border-radius:12px 12px 0 0;overflow:hidden;box-shadow:0 10px 40px rgba(60,20,10,.18),0 0 0 1px rgba(0,0,0,.08);background:#fff}
.tb{height:34px;background:#eceff1;display:flex;align-items:center;gap:7px;padding:0 14px} .tb i{width:11px;height:11px;border-radius:50%;background:#c9ced3}
.tb span{margin-left:14px;background:#fff;border-radius:12px;padding:2px 14px;font-size:12px;color:#5f6368;flex:0 1 420px}
`;
const brand = `<div class="brand"><img src="${svgUri}">Phut</div>`;
const cap = ([h, p]) => `<div class="cap"><h1>${h}</h1><p>${p}</p></div>${brand}`;

function slides(t) {
  return {
    'screenshot-1-dictate': `<style>${SHOT_CSS}</style>${cap(t.a)}${frame(mailShot, 'mail.example.com/compose', { h: 588 })}`,
    'screenshot-2-bubble': `<style>${SHOT_CSS}
      .z{position:absolute;left:80px;width:640px;border-radius:12px;overflow:hidden;box-shadow:0 10px 40px rgba(60,20,10,.16),0 0 0 1px rgba(0,0,0,.08)} .z img{display:block;width:640px}
      .lab{position:absolute;left:80px;font-size:14px;font-weight:600;color:#5f6368}
      .cmd{position:absolute;left:770px;top:200px;width:430px} .cmd h2{margin:0 0 14px;font-size:22px}
      .c{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;margin-bottom:10px;background:#fff;border-radius:10px;box-shadow:0 0 0 1px rgba(0,0,0,.07),0 2px 8px rgba(60,20,10,.06);font-size:17px}
      .c b{font-weight:600} .c span{color:#d93025;font-weight:600} .note{font-size:14px;color:#5f6368;margin-top:16px;line-height:1.6}
      </style>${cap(t.b)}
      <div class="lab" style="top:190px">${t.l1}</div><div class="z" style="top:216px"><img src="data:image/png;base64,${closeA}"></div>
      <div class="lab" style="top:${216 + 209 + 40}px">${t.l2}</div><div class="z" style="top:${216 + 209 + 66}px"><img src="data:image/png;base64,${closeB}"></div>
      <div class="cmd"><h2>${t.cmds}</h2>${CMDS.map(([e, th]) => `<div class="c"><b>${e}</b><span>${th}</span></div>`).join('')}<div class="note">${t.esc}</div></div>`,
    'screenshot-3-settings': `<style>${SHOT_CSS}</style>${cap(t.c)}${frame(optionsShot, 'Phut settings', { h: 588 })}`,
    'screenshot-4-setup': `<style>${SHOT_CSS}</style>${cap(t.d)}${frame(setupShot, 'Set up Phut', { h: 588 })}`,
    'screenshot-5-private': `<style>${SHOT_CSS}
      .fs{position:absolute;left:80px;top:250px;width:620px} .f{display:flex;gap:22px;margin-bottom:46px}
      .f i{flex:none;width:60px;height:60px;border-radius:14px;background:#d93025;color:#fff;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:24px}
      .f h3{margin:2px 0 6px;font-size:26px} .f p{margin:0;color:#5f6368;font-size:18px;line-height:1.5}
      .pop{position:absolute;left:760px;top:262px;width:440px;border-radius:14px;overflow:hidden;box-shadow:0 10px 40px rgba(60,20,10,.18),0 0 0 1px rgba(0,0,0,.08);background:#fff}
      .pop img{display:block;width:440px} .pl{position:absolute;left:760px;top:232px;font-size:14px;color:#5f6368;font-weight:600}
      </style>${cap(t.e)}
      <div class="fs">${t.feats.map(([h, p], i) => `<div class="f"><i>${ICONS[i]}</i><div><h3>${h}</h3><p>${p}</p></div></div>`).join('')}</div>
      <div class="pl">${t.pop}</div><div class="pop"><img src="data:image/png;base64,${popupShot}"></div>`,
  };
}

const TILE_CSS = `${BASE} body{height:100vh;overflow:hidden;background:linear-gradient(135deg,#fff 0%,#fdf3f1 55%,#f8dcd7 100%);color:#1f1f1f;display:flex;align-items:center}
  img{flex:none;filter:drop-shadow(0 8px 18px rgba(150,30,20,.25))} h1{margin:0;line-height:1;font-weight:800;letter-spacing:-.02em} p{margin:0;font-weight:600;line-height:1.25} small{display:block;color:#5f6368} .th{color:#d93025;font-weight:600}`;
const tiles = {
  'promo-small-440x280': [440, 280, `<style>${TILE_CSS} body{padding:0 30px;gap:22px} img{width:128px;height:128px;margin:0 -8px}
    h1{font-size:50px} p{margin-top:10px;font-size:19px} small{margin-top:8px;font-size:14px;line-height:1.35} .th{margin-top:6px;font-size:14px}</style>
    <img src="${svgUri}"><div><h1>Phut</h1><p>Thai &amp; English<br>voice typing</p><small>On-device · any website</small><div class="th">พิมพ์ด้วยเสียง ไทย/อังกฤษ</div></div>`],
  'marquee-1400x560': [1400, 560, `<style>${TILE_CSS} body{padding:0 120px;gap:70px} img{width:320px;height:320px;margin:0 -20px}
    h1{font-size:120px} p{margin-top:22px;font-size:46px} small{margin-top:16px;font-size:28px} .th{margin-top:18px;font-size:30px}</style>
    <img src="${svgUri}"><div><h1>Phut</h1><p>Thai &amp; English voice typing</p><small>Runs on your computer · works on any website</small><div class="th">พิมพ์ด้วยเสียง ภาษาไทยและอังกฤษ</div></div>`],
};

const browser = await chromium.launch({ channel: 'chromium', headless: true });
const page = await browser.newPage({ colorScheme: 'light' });
async function render(file, w, h, html, { alpha = false } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  const png = await page.screenshot({ omitBackground: alpha });
  writeFileSync(join(out, `${file}.png`), alpha ? png : toRgb(png));
  console.log(`${file}.png  ${w}x${h}`);
}

// store icon: the Web Store image guide's 96x96 artwork centred in 128x128 with 16px transparent padding. The
// 112px mark of icon.svg is drawn at 96x96. (The toolbar's icon128.png keeps the 8px margin: scripts/icons.mjs.)
await render('store-icon-128', 128, 128, `<style>html,body{margin:0;background:transparent}</style>
  <img src="data:image/svg+xml;base64,${Buffer.from(svg.replace('viewBox="0 0 128 128"', 'viewBox="8 8 112 112"')).toString('base64')}" width="96" height="96" style="display:block;margin:16px">`, { alpha: true });
for (const [lang, t] of Object.entries(L)) {
  const dir = lang === 'en' ? '' : `${lang}/`;
  if (dir) mkdirSync(join(out, dir), { recursive: true });
  for (const [name, html] of Object.entries(slides(t))) await render(`${dir}${name}`, 1280, 800, html);
}
for (const [name, [w, h, html]] of Object.entries(tiles)) await render(name, w, h, html);
await browser.close();
console.log(`written to ${out}`);
