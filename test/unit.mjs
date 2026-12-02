// bun test/unit.mjs [file.xgf|.bin ...]   (also node >= 20)
// AES, SHA-256 fallback, file analysis (vector checks per target) and the IAP protocol against the
// simulated bootloaders (G106, G90 body, G90 head, a "dumper" application).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ecbEncrypt, ecbDecrypt } from '../js/aes.js';
import { analyze, sha256js } from '../js/xgf.js';
import { Link, flash } from '../js/iap.js';
import { fakeBootloader } from './fakebl.mjs';

const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exit(1); } console.log('ok  ', m); };
const ui = (o = {}) => ({ text: () => {}, state: () => {}, progress: () => {}, aborted: () => false, ...o });

// FIPS-197 C.3
const key = Uint8Array.from({ length: 32 }, (_, i) => i);
const pt = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff', 'hex'));
const ct = ecbEncrypt(pt, key);
ok(Buffer.from(ct).toString('hex') === '8ea2b7ca516745bfeafc49904b496089', 'AES-256 encrypt (FIPS-197)');
ok(eq(ecbDecrypt(ct, key), pt), 'AES-256 decrypt (FIPS-197)');

// SHA-256 fallback (insecure contexts have no crypto.subtle)
for (const n of [0, 1, 55, 56, 64, 119, 5000]) {
  const d = Uint8Array.from({ length: n }, (_, i) => i * 7);
  ok(sha256js(d) === createHash('sha256').update(d).digest('hex'), `SHA-256 fallback, ${n} bytes`);
}

// Synthetic application image: SP 0x20002000, Reset/HardFault inside the image
const img = new Uint8Array(150 * 1024 + 100).map((_, i) => (i * 31) & 0xff);
new DataView(img.buffer).setUint32(0, 0x20002000, true);
new DataView(img.buffer).setUint32(4, 0x08020201, true);
new DataView(img.buffer).setUint32(12, 0x08020301, true);
const raw = await analyze(img);
ok(raw.wasRaw && raw.xgf.length % 16 === 0 && raw.kind === 'other', 'raw .bin accepted and encrypted');
const xgf = await analyze(raw.xgf);
ok(!xgf.wasRaw && eq(xgf.xgf, raw.xgf) && eq(xgf.plain.subarray(0, img.length), img), '.xgf decrypted and checked');
for (const [name, d] of [['random', Uint8Array.from({ length: 4096 }, () => Math.random() * 256)], ['empty', new Uint8Array(0)], ['huge', new Uint8Array(1 << 20)]]) {
  try { await analyze(d); ok(false, name); } catch (e) { ok(true, `${name} rejected (${e.message})`); }
}
for (const f of process.argv.slice(2)) {
  const a = await analyze(new Uint8Array(readFileSync(f)));
  console.log(`      ${f}: ${a.kind} ${a.label} ${a.built} reset 0x${a.vec.reset.toString(16)} sha ${a.sha.slice(0, 16)}`);
}

// IAP
async function run(name, opts, data, uiOpts, flashOpts) {
  const fb = fakeBootloader(opts);
  const link = new Link(fb.port);
  await link.open();
  const t0 = performance.now();
  try {
    const done = await flash(link, data, ui(uiOpts), flashOpts);
    const g = fb.got();
    ok(done && eq(g.subarray(0, data.length), data) && g.subarray(data.length).every(b => b === 0x1a),
      `IAP ${name}: ${data.length} B, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  } finally {
    await link.close();
  }
}
await run('power-on after start, NAKs + stray bytes', { menuAfter: 1500 }, raw.xgf);
await run('menu already on screen', { menuAfter: 0, nakEvery: 0 }, raw.xgf);
await run('only "Exit in N(s)" countdown', { menuAfter: 500, nakEvery: 0, countdown: true }, raw.xgf);
await run('menu 100 ms after start', { menuAfter: 100, nakEvery: 0 }, raw.xgf);
let n = 0;
try {
  await run('abort', { menuAfter: 100, nakEvery: 0 }, raw.xgf, { progress: d => { n = d; }, aborted: () => n >= 20 });
  ok(false, 'abort');
} catch (e) { ok(e.message === 'aborted', `abort after block ${n}`); }

// ---- G106 must not regress: silence rule ----
// The unit is switched off in the middle of the erase and on again later. The buffered "Erasing.."
// must be forgotten after ~4 s of silence, else the fresh menu would be ignored.
await run('G106 power-cycled during the erase', { powerOns: [{ at: 300 }, { at: 900, off: true }, { at: 6000 }], nakEvery: 0 }, raw.xgf);

// ---- vector-table checks per target ----
const mk = (size, sp, reset, hard = reset + 0x100) => {
  const d = new Uint8Array(size).map((_, i) => (i * 31) & 0xff);
  d.fill(0, 0, 64);                                       // vector table: only SP, Reset, NMI, HardFault
  const v = new DataView(d.buffer);
  v.setUint32(0, sp, true); v.setUint32(4, reset, true); v.setUint32(8, reset, true); v.setUint32(12, hard, true);
  return d;
};
async function check(name, d, target, want) {            // want: 'ok' | error code | 'ok+warn:key:like'
  let got;
  try {
    const a = await analyze(d, target);
    got = a.warn.length ? `ok+warn:${a.warn.map(w => w.key + ':' + w.like).join(',')}` : 'ok';
    if (a.kind === 'stock') got += ' stock';
  } catch (e) { got = e.message + (e.like?.length ? ':' + e.like.join(',') : ''); }
  ok(got === want, `${name} -> ${target}: ${got}${got === want ? '' : ` (wanted ${want})`}`);
}
const MAIN_SP = 0x20030000, DISP_SP = 0x2000c000;
const mainStock = mk(176864, MAIN_SP, 0x08004201), dispStock = mk(132656, DISP_SP, 0x08004201);
// G90 body
await check('main stock-sized', mainStock, 'g90main', 'ok stock');
await check('main custom, SP 0x20020000', mk(60000, 0x20020000, 0x08004201), 'g90main', 'ok');
await check('main reset at the very start of the app', mk(60000, MAIN_SP, 0x08004001), 'g90main', 'ok');
await check('main reset below 0x08004000', mk(60000, MAIN_SP, 0x08003fff), 'g90main', 'notXgf');
await check('main reset without Thumb bit', mk(60000, MAIN_SP, 0x08004200), 'g90main', 'notXgf');
await check('main reset beyond flash', mk(60000, MAIN_SP, 0x08100001), 'g90main', 'notXgf');
await check('main SP above its SRAM', mk(60000, MAIN_SP + 4, 0x08004201), 'g90main', 'notXgf');
await check('main SP below SRAM', mk(60000, 0x1fff0000, 0x08004201), 'g90main', 'notXgf');
await check('main, 1 MB', new Uint8Array(1 << 20), 'g90main', 'tooBig');
// G90 head
await check('disp stock-sized', dispStock, 'g90disp', 'ok stock');
await check('disp custom, SP 0x20008000', mk(60000, 0x20008000, 0x08004201), 'g90disp', 'ok');
await check('disp reset at 0x0803fffd (last Thumb address)', mk(60000, DISP_SP, 0x0803fffd, 0x08005001), 'g90disp', 'ok');
await check('disp reset at 0x08040001', mk(60000, DISP_SP, 0x08040001), 'g90disp', 'looksLike:g90main');
await check('disp reset below 0x08004000', mk(60000, DISP_SP, 0x08003001), 'g90disp', 'notXgf');
await check('disp SP above its SRAM', mk(60000, DISP_SP + 4, 0x08004201), 'g90disp', 'looksLike:g90main');
await check('disp, 250 KB', mk(250 * 1024, DISP_SP, 0x08004201), 'g90disp', 'tooBig');
// one unit's image never goes to the other
await check('main stock-sized', mainStock, 'g90disp', 'looksLike:g90main');
await check('disp stock-sized', dispStock, 'g90main', 'wrongUnit:g90disp');
const dispXgf = (await analyze(dispStock, 'g90disp')).xgf, mainXgf = (await analyze(mainStock, 'g90main')).xgf;
await check('disp stock-sized .xgf', dispXgf, 'g90main', 'wrongUnit:g90disp');
await check('main stock-sized .xgf', mainXgf, 'g90disp', 'looksLike:g90main');
await check('main stock-sized .xgf', mainXgf, 'g90main', 'ok stock');
await check('disp stock-sized .xgf', dispXgf, 'g90disp', 'ok stock');
await check('disp custom size, own SP', mk(100000, DISP_SP, 0x08004201), 'g90main', 'ok+warn:looksOther:g90disp');
// G106
const g106img = mk(150000, 0x20002000, 0x08020201);
await check('G106 image', g106img, 'g106', 'ok');
await check('main stock-sized', mainStock, 'g106', 'looksLike:g90main');
await check('disp stock-sized .xgf', dispXgf, 'g106', 'looksLike:g90disp');
await check('G106 image', g106img, 'g90main', 'ok+warn:looksOther:g106');
const g106open = mk(150000, 0x20002000, 0x08020201);
g106open.set(new TextEncoder().encode('G106 OPEN %s\0'), 1000);
await check('g106-open image', g106open, 'g90main', 'looksLike:g106');
await check('g106-open image', g106open, 'g90disp', 'looksLike:g106');
await check('g106-open image', g106open, 'g106', 'ok');
ok((await analyze(g106open, 'g106')).kind === 'open', 'g106-open still recognised on the G106 target');
ok((await analyze(g106open)).target === 'g106', 'default target is g106');
await check('random bytes', Uint8Array.from({ length: 4096 }, () => Math.random() * 256), 'g90main', 'notXgf');

// ---- RU / EN strings stay in sync ----
globalThis.localStorage ??= { getItem: () => 'en', setItem() {} };
const { STRINGS } = await import('../js/i18n.js');
const keys = l => Object.keys(STRINGS[l]).sort().join();
ok(keys('ru') === keys('en'), 'RU and EN have the same keys');
const ph = s => (s.match(/\{\w+\}/g) || []).sort().join();
ok(Object.keys(STRINGS.en).every(k => ph(STRINGS.ru[k]) === ph(STRINGS.en[k])), 'RU and EN use the same {placeholders}');

// ---- IAP per target ----
const img90 = {
  main: (await analyze(mk(150 * 1024 + 100, MAIN_SP, 0x08004201), 'g90main')).xgf,
  disp: (await analyze(mk(90 * 1024 + 100, DISP_SP, 0x08004201), 'g90disp')).xgf,
};
const states = [], texts = [];
const rec = { state: s => states.push(s), text: s => texts.push(s) };
const noXmodem = fb => !fb.rx().includes(0x02) && !fb.rx().includes(0x04);   // STX / EOT: no packet was ever sent
async function refuses(name, opts, data, flashOpts, msg, fbCheck) {
  const fb = fakeBootloader(opts);
  const link = new Link(fb.port);
  await link.open();
  try {
    await flash(link, data, ui(rec), flashOpts);
    ok(false, name);
  } catch (e) {
    ok(e.message === msg, `${name}: ${e.message}`);
    ok(fbCheck(fb), `${name}: unit state ${fb.state()}, nothing sent as XMODEM`);
  } finally {
    await link.close();
  }
}

// G90 body: no gesture, the flasher pokes until the menu appears
await run('G90 body: switched on 3 s after Flash', { kind: 'g90main', menuAfter: 3000 }, img90.main, rec, { poke: true });
ok(texts.join('').includes('Hit a key to abort booting') && texts.join('').includes('Reboot in'), 'G90 body: boot text and reboot countdown seen');
await run('G90 body: switched on at once', { kind: 'g90main', menuAfter: 0, nakEvery: 0 }, img90.main, {}, { poke: true });
texts.length = 0;
// stock app running (and printing) when Flash is pressed, power cycle later: its text is ignored
await run('G90 body: app running first, power cycle later',
  { kind: 'g90main', powerOns: [{ at: 0, hitMs: 0 }, { at: 2500, off: true }, { at: 3500 }], nakEvery: 0 }, img90.main, rec, { poke: true });
ok(texts.join('').includes('G90 V1.81 Running') && texts.join('').includes('Execute user code.'), 'G90 body: stock app text was on the line and ignored');
// radio left on: the running app sends '1' every 200 ms -> radioOn, then off and on -> flashed
states.length = 0;
await run('G90 body: left on (app sends 1s), power cycle later',
  { kind: 'g90main', ones: true, powerOns: [{ at: 0, hitMs: 0 }, { at: 3000, off: true }, { at: 7500 }], nakEvery: 0 }, img90.main, rec, { poke: true });
{
  const on = states.indexOf('radioOn'), w = states.indexOf('wait', on), er = states.indexOf('erasing');
  ok(on > 0 && w > on && er > w, 'G90 body: radioOn reported while the app ran, cleared when switched off: ' + states.join(','));
}
states.length = 0;
await run('G90 body: switched on 3 s after Flash (no radioOn)', { kind: 'g90main', menuAfter: 3000, ones: true }, img90.main, rec, { poke: true });
ok(!states.includes('radioOn'), 'G90 body: the bootloader text alone never reports radioOn');
{
  const fb = fakeBootloader({ kind: 'g90main', menuAfter: 2000 });
  const link = new Link(fb.port);
  await link.open();
  await flash(link, img90.main, ui(), { poke: true });
  await link.close();
  ok(fb.lost() >= 8 && fb.lost() <= 20, `G90 body: ~150 ms pokes while the unit was off (${fb.lost()} bytes lost in 2 s)`);
}
// without the pokes the 5 s window passes and the stock app starts: the menu never opens
texts.length = 0;
await refuses('G90 body without pokes', { kind: 'g90main', menuAfter: 100 }, img90.main, { poke: false, waitMs: 6500 }, 'timeoutMenu',
  fb => fb.state() === 'app' && noXmodem(fb));
ok(texts.join('').includes('G90 V1.81 Running'), 'G90 body without pokes: app started and printed its banner');

// G90 head: volume button, "Complete!" is the end
await run('G90 head: volume button held', { kind: 'g90disp', menuAfter: 800 }, img90.disp);
states.length = 0;
await run('G90 head: first power-on without the button', { kind: 'g90disp', powerOns: [{ at: 300, hold: false }, { at: 2000, off: true }, { at: 2600, hold: true }], nakEvery: 0 }, img90.disp, rec);
ok(states.includes('normalBoot') && states.includes('erasing'), 'G90 head: "Normal boot" reported, second power-on flashed');
await refuses('G90 head never held', { kind: 'g90disp', menuAfter: 300, holdVolume: false }, img90.disp, { waitMs: 4000 }, 'timeoutMenu',
  fb => fb.state() === 'app' && noXmodem(fb));

// regression: application output that contains "Wait FW file..." and "C" must not start XMODEM
for (const poke of [false, true]) {
  await refuses(`dumper streaming the bootloader strings (poke ${poke})`, { kind: 'dumper', menuAfter: 300 }, img90.main, { poke, waitMs: 5000 }, 'timeoutMenu',
    fb => fb.state() === 'dump' && noXmodem(fb));
}
process.exit(0);
