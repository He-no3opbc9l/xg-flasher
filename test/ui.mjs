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
    requestPort: async o => { window.__req = o; return (window.__bl = fakeBootloader({ menuAfter: 1500,
      kind: { g90main: 'g90main', g90disp: 'g90disp' }[localStorage.getItem('g106flash.target')] || 'g106' })).port; },
    getPorts: async () => window.__granted || [],      // ports the browser already has permission for
    addEventListener() {} } });`);
await page.goto(url);
const fails = [];
const expect = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails.push(m); };
const pause = ms => new Promise(r => setTimeout(r, ms));
const shown = id => page.$eval('#' + id, e => !!e.offsetParent);
const view = () => page.evaluate(() => ({
  step: [1, 2, 3, 4].find(n => !document.getElementById('step' + n).hidden),
  target: document.body.dataset.target, stored: localStorage.getItem('g106flash.target'),
  chosen: document.querySelector('.choice.on')?.dataset.target,
  crumbs: [...document.querySelectorAll('#steps small')].map(e => e.textContent).join(' | '),
  tabs: !!document.getElementById('srctabs').offsetParent, release: !!document.getElementById('src-rel').offsetParent,
  file: !!document.getElementById('src-file').offsetParent, warn: !!document.getElementById('g90warn').offsetParent,
  howto: document.getElementById('howto').textContent, analysis: document.getElementById('analysis').textContent,
  cls: document.getElementById('analysis').className, flashDisabled: document.getElementById('flash').disabled,
  next: !document.getElementById('next').hidden && !document.getElementById('next').disabled,
  back: !document.getElementById('back').hidden && !document.getElementById('back').disabled,
  again: !!document.getElementById('again').offsetParent,
  bootShown: !!document.getElementById('bootbox').offsetParent,
  status: document.getElementById('status').textContent, boot: document.getElementById('boot').textContent,
}));
const done = () => page.waitForFunction(() => /Done|Error|Готово|Ошибка/.test(document.getElementById('status').textContent), { timeout: 60000 });
const pick = async id => { await page.click(`.choice[data-target=${id}]`); await pause(300); };
const upload = async f => { await (await page.$('#file')).uploadFile(f); await pause(700); };
// a fresh fake unit on the port (the fake's personality follows the selected target), then step 4
const port = async () => {
  await page.evaluate(() => { const c = document.getElementById('close'); if (!c.disabled) c.click(); });
  await pause(100);
  await page.click('#choose');
  await pause(300);
};
await page.click('button[data-lang=en]');

// ---- wizard: step 1 ----
let v = await view();
expect(v.step === 1 && !v.back && !v.next, 'starts at step 1, no navigation buttons');
expect(await page.$$eval('.choice', bs => bs.length) === 3, 'three device buttons');

// ---- G106 ----
await pick('g106');
v = await view();
expect(v.step === 2 && v.tabs && v.crumbs.startsWith('G106'), 'G106 chosen: step 2 with g106-open / own file');
try {
  await page.waitForSelector('#release option', { timeout: 5000 });
  await page.waitForSelector('#analysis:not([hidden])', { timeout: 10000 });
  console.log('releases:', await page.$$eval('#release option', os => os.map(o => o.textContent)));
  console.log('selected:', (await view()).analysis);
} catch { console.log('no release list (fw/ missing?)'); }
if (files.length) {
  await page.click('#srctabs label:last-child');
  for (const f of files) {
    await upload(f);
    console.log(f.split('/').pop() + ':', (await view()).analysis);
  }
}
if ((await view()).next) {
  await page.click('#next');
  expect((await view()).step === 3, 'G106: step 3 (port)');
  await port();
  v = await view();
  expect(v.step === 4 && /volume knob/.test(v.howto) && !v.warn, 'G106: port chosen -> step 4, knob how-to, no G90 warning');
  await page.click('#flash');
  await done();
  v = await view();
  console.log('flash:', v.status, '\n' + v.boot);
  expect(/^Done/.test(v.status) && v.again, 'G106 flashed, "Flash another" offered');
  await page.click('#again');
}

// ---- G90 body ----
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

expect((await view()).step === 1, 'back at step 1');
await pick('g90main');
v = await view();
expect(v.step === 2 && v.target === 'g90main' && v.stored === 'g90main', 'body chosen and remembered');
expect(!v.tabs && !v.release && v.file && !v.next, 'body: the file picker directly, Next disabled without a file');
expect(await shown('step2') && /not hosted/.test(await page.$eval('#step2', e => e.textContent)), 'body: hint that stock files are not hosted');
await upload(dispBin);
v = await view();
expect(!v.next && /other unit/.test(v.analysis) && v.cls === 'bad', 'head image refused for the body: ' + v.analysis);
await upload(mainBin);
v = await view();
expect(v.next && /V1\.81/.test(v.analysis), 'body image accepted: ' + v.analysis);
await page.click('#steps li[data-step="1"]');
await pick('g90disp');
v = await view();
const fi = await page.$eval('#fileinfo', e => e.textContent);
expect(v.step === 2 && !v.next && !v.analysis && /^\.xgf/.test(fi), 'head chosen via the step bar: the body file is dropped: ' + JSON.stringify([v.step, v.next, v.analysis, fi]));
await page.click('#back');
await pick('g90main');
await upload(mainBin);
await page.click('#next');
v = await view();
expect(v.step === 3 && v.next === !!(await page.$eval('#close', b => !b.disabled)), 'body: step 3');
await port();
v = await view();
expect(v.step === 4 && v.warn && /clears the channel memories/.test(await page.$eval('#g90warn', e => e.textContent)), 'body: step 4 with the G90 warning');
expect(/just switch the radio on/.test(v.howto) && !/volume/.test(v.howto), 'body how-to: no buttons');
expect(v.crumbs === 'G90 body (MainUnit) | main.bin | USB 1A86:7523', 'step bar shows the choices: ' + v.crumbs);
await page.click('#flash');
await pause(300);
v = await view();
expect(!v.back && (await page.$eval('#steps', e => e.classList.contains('locked'))), 'navigation locked while flashing');
await done();
v = await view();
expect(/^Done/.test(v.status) && /Hit a key[\s\S]*Complete!/.test(v.boot) && /Reboot in/.test(v.boot), 'body flashed: ' + v.status);
expect(!v.bootShown, 'bootloader output hidden after a good flash');

// ---- G90 head ----
await page.click('#again');
await pick('g90disp');
await upload(dispBin);
expect((await view()).next, 'head image accepted for the head');
await page.click('#next');
await port();
v = await view();
expect(v.step === 4 && /volume button/.test(v.howto), 'head: step 4, volume-button how-to');
await page.click('#flash');
await done();
v = await view();
expect(/^Done/.test(v.status) && /Complete!/.test(v.boot) && !/Reboot in/.test(v.boot), 'head flashed: ' + v.status);

// ---- port chooser: the stock cable (FTDI 0403:6001) found by itself, the filter, "All devices" ----
const portinfo = () => page.$eval('#portinfo', e => e.textContent);
await page.evaluate(() => document.getElementById('close').click());
await page.click('#again');
await pick('g90disp');
await upload(dispBin);
await page.evaluate(() => {
  const b = fakeBootloader({ kind: 'g90disp' });
  b.port.getInfo = () => ({ usbVendorId: 0x0403, usbProductId: 0x6001 });
  window.__granted = [b.port];
});
await page.click('#next');
await pause(300);
v = await view();
expect(v.step === 3 && v.next && /^Found and opened the stock cable \(USB 0403:6001\)/.test(await portinfo()),
  'known stock cable opened on step 3 without the chooser: ' + await portinfo());
await page.click('#close');
await page.evaluate(() => { window.__granted = []; });
await page.click('#choose');
await pause(300);
const req = await page.evaluate(() => window.__req);
expect(req?.filters?.length === 1 && req.filters[0].usbVendorId === 0x0403 && req.filters[0].usbProductId === 0x6001,
  'Find the stock cable: chooser filtered to 0403:6001');
expect((await view()).step === 4, 'a port from the chooser goes on to step 4');
await page.click('#back');
await page.click('#close');
await page.click('#chooseAll');
await pause(300);
expect(!(await page.evaluate(() => window.__req?.filters)) && (await view()).step === 4, 'All devices: chooser without a filter');
await page.click('#flash');
await pause(500);
await page.evaluate(() => window.__bl.unplug());
await done();
v = await view();
expect(/port is gone/.test(v.status) && v.bootShown, 'adapter unplugged mid-flash: error, bootloader output shown: ' + v.status);

await page.reload();
v = await view();
expect(v.step === 1 && v.chosen === 'g90disp', 'after a reload: step 1, the last device highlighted');
if (fails.length) process.exitCode = 1;
await browser.close();
