// End-to-end UI test in real Chrome with the simulated bootloader in place of navigator.serial.
//   bun install && bun ui.mjs http://localhost:8000/ [file ...]
// The served site needs fw/ for the release list (python3 -I tools/pages_releases.py .); without it the
// G106 part uses the given files only. The G90 part runs on synthetic images (no Xiegu firmware).
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const [url = 'http://localhost:8000/', ...files] = process.argv.slice(2);
const fake = readFileSync(new URL('./fakebl.mjs', import.meta.url), 'utf8').replace(/^export /m, '');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
page.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text()));
await page.evaluateOnNewDocument(`${fake}
  Object.defineProperty(navigator, 'serial', { value: {
    requestPort: async () => (window.__bl = fakeBootloader({ menuAfter: 1500,
      kind: { g90main: 'g90main', g90disp: 'g90disp' }[localStorage.getItem('g106flash.target')] || 'g106' })).port,
    addEventListener() {} } });`);
await page.goto(url);
const snap = () => page.evaluate(() => ({
  status: document.getElementById('status').textContent,
  analysis: [...document.querySelectorAll('#analysis p')].map(p => p.textContent).join(' | '),
  cls: document.getElementById('analysis').className,
  flashDisabled: document.getElementById('flash').disabled,
}));
try {
  await page.waitForSelector('#release option', { timeout: 5000 });
  await page.waitForSelector('#analysis:not([hidden])', { timeout: 10000 });
  console.log('releases:', await page.$$eval('#release option', os => os.map(o => o.textContent)));
  console.log('selected:', await snap());
} catch { console.log('no release list (fw/ missing?)'); }
if (files.length) {
  await page.click('input[value=file]');
  for (const f of files) {
    await (await page.$('#file')).uploadFile(f);
    await new Promise(r => setTimeout(r, 800));
    console.log(f.split('/').pop() + ':', await snap());
  }
}
if (!(await snap()).flashDisabled) {
  await page.click('#flash');
  await page.waitForFunction(() => /Done|Error|Готово|Ошибка/.test(document.getElementById('status').textContent), { timeout: 60000 });
  const r = await page.evaluate(() => ({ status: document.getElementById('status').textContent, boot: document.getElementById('boot').textContent }));
  console.log('flash:', r.status, '\n' + r.boot);
}

// ---- G90: target selector, per-unit checks, flashing the body and the head ----
const dir = mkdtempSync(tmpdir() + '/xgui-');
const image = (name, size, sp) => {
  const d = new Uint8Array(size).map((_, i) => (i * 31) & 0xff);
  d.fill(0, 0, 64);
  new DataView(d.buffer).setUint32(0, sp, true);
  new DataView(d.buffer).setUint32(4, 0x08004201, true);
  writeFileSync(`${dir}/${name}`, d);
  return `${dir}/${name}`;
};
const mainBin = image('main.bin', 176864, 0x20030000), dispBin = image('disp.bin', 132656, 0x2000c000);
const fails = [];
const expect = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails.push(m); };
const view = () => page.evaluate(() => ({
  target: document.body.dataset.target, stored: localStorage.getItem('g106flash.target'),
  tabs: !!document.getElementById('srctabs').offsetParent, release: !!document.getElementById('src-rel').offsetParent,
  file: !!document.getElementById('src-file').offsetParent, warn: !!document.getElementById('g90warn').offsetParent,
  howto: document.getElementById('howto').textContent, analysis: document.getElementById('analysis').textContent,
  cls: document.getElementById('analysis').className, flashDisabled: document.getElementById('flash').disabled,
  status: document.getElementById('status').textContent, boot: document.getElementById('boot').textContent,
}));
const pause = ms => new Promise(r => setTimeout(r, ms));
const done = () => page.waitForFunction(() => /Done|Error|Готово|Ошибка/.test(document.getElementById('status').textContent), { timeout: 60000 });
await page.click('button[data-lang=en]');

await page.select('#target', 'g90main');
let v = await view();
expect(v.target === 'g90main' && v.stored === 'g90main', 'body selected and remembered');
expect(await page.$eval('#target', s => s.options.length === 3 && s.selectedOptions[0].textContent === 'G90 body (MainUnit)'), 'target is a drop-down with 3 entries');
expect(!v.tabs && !v.release && v.file, 'no release list for the G90: the file picker directly');
expect(v.warn && /clears the channel memories/.test(await page.$eval('#g90warn', e => e.textContent)), 'G90 warning block shown');
expect(/just switch the radio on/.test(v.howto) && !/volume/.test(v.howto), 'body how-to: no buttons');
await (await page.$('#file')).uploadFile(dispBin); await pause(600);
v = await view();
expect(v.flashDisabled && /other unit/.test(v.analysis) && v.cls === 'bad', 'head image refused for the body: ' + v.analysis);
await (await page.$('#file')).uploadFile(mainBin); await pause(600);
v = await view();
expect(!v.flashDisabled && /V1\.81/.test(v.analysis), 'body image accepted: ' + v.analysis);
await page.select('#target', 'g90disp'); await pause(400);
v = await view();
expect(v.flashDisabled && /not for/.test(v.analysis), 'switching to the head re-checks the loaded body image: ' + v.analysis);
expect(/volume button/.test(v.howto), 'head how-to: volume button');
await page.select('#target', 'g90main'); await pause(400);
expect(!(await view()).flashDisabled, 'back on the body the image is fine again');
await page.evaluate(() => { const c = document.getElementById('close'); if (!c.disabled) c.click(); });   // new fake unit on the port
await page.click('#flash');
await done();
v = await view();
expect(/^Done/.test(v.status) && /Hit a key[\s\S]*Complete!/.test(v.boot) && /Reboot in/.test(v.boot), 'body flashed: ' + v.status);

await page.click('#close');
await page.select('#target', 'g90disp');
await (await page.$('#file')).uploadFile(dispBin); await pause(600);
expect(!(await view()).flashDisabled, 'head image accepted for the head');
await page.click('#flash');
await done();
v = await view();
expect(/^Done/.test(v.status) && /Complete!/.test(v.boot) && !/Reboot in/.test(v.boot), 'head flashed: ' + v.status);

await page.reload();
expect((await view()).target === 'g90disp', 'target remembered after a reload');
await page.select('#target', 'g106');
v = await view();
expect(v.tabs && /volume knob/.test(v.howto) && !v.warn, 'G106 view back');
if (fails.length) process.exitCode = 1;
await browser.close();
