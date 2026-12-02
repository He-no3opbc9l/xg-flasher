import { analyze, sha256 } from './xgf.js';
import { isZip, zipEntries, zipRead } from './zip.js';
import { Link, flash, Aborted } from './iap.js';
import { TARGETS } from './targets.js';
import { t, has, setLang, getLang, targetName } from './i18n.js';

const $ = id => document.getElementById(id);
const hex = (v, n = 8) => v.toString(16).toUpperCase().padStart(n, '0');

let link = null, busy = false, abortReq = false, portDev = '', flashed = false;
let step = 1;                               // wizard: 1 target, 2 firmware, 3 port, 4 flash
let src = 'rel', relFw = null, fileFw = null, fileRaw = null, releases = [];
let target = localStorage.getItem('g106flash.target');
if (!TARGETS[target]) target = 'g106';
const cache = new Map();                    // release file path -> analysed firmware (releases are G106 only)
// The release list exists for the G106 only; the G90 units take a file.
const curSrc = () => (target === 'g106' ? src : 'file');
const fw = () => (curSrc() === 'rel' ? relFw : fileFw);

// ---- log / status / progress ----
function log(msg) {
  const el = $('log');
  el.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
  el.scrollTop = el.scrollHeight;
}
function status(msg, cls = '') {
  $('status').textContent = msg;
  $('status').className = cls;
  if (msg) log(msg);
}
function progress(done, total) {
  const p = $('progress');
  p.hidden = total == null;
  if (total) { p.max = total; p.value = done; }
}
function bootText(s) {
  const el = $('boot');
  el.textContent += s.replace(/\r\n?/g, '\n').replace(/\0/g, '');
  if (el.textContent.length > 20000) el.textContent = el.textContent.slice(-15000);
  el.scrollTop = el.scrollHeight;
}
const errText = e => {
  const m = String(e?.message ?? e);
  const blk = m.match(/^block (\d+)/);
  if (blk) return t('err_block', { n: blk[1] });
  return has('err_' + m) ? t('err_' + m, { name: e.target ? targetName(e.target) : '', kb: e.kb, like: (e.like || []).map(targetName).join(', ') }) : m;
};

// ---- UI state ----
function render() {
  const serial = 'serial' in navigator;
  document.body.dataset.target = target;
  for (let n = 1; n <= 4; n++) $('step' + n).hidden = step !== n;
  for (const li of document.querySelectorAll('#steps li')) {
    const n = +li.dataset.step;
    li.classList.toggle('on', n === step);
    li.classList.toggle('done', n < step);
  }
  $('steps').classList.toggle('locked', busy);
  const f = fw();
  $('crumb1').textContent = step > 1 ? targetName(target) : '';
  $('crumb2').textContent = step > 2 && f ? (f.tag || f.zipName || f.name) : '';
  $('crumb3').textContent = step > 3 && link ? portDev : '';

  // 1
  for (const b of document.querySelectorAll('.choice')) {
    b.classList.toggle('on', b.dataset.target === target);
    b.disabled = busy;
  }
  // 2
  for (const el of document.querySelectorAll('input[name=src], #release, #file')) el.disabled = busy;
  $('srctabs').hidden = target !== 'g106';
  $('src-rel').hidden = curSrc() !== 'rel';
  const cur = releases[+$('release').value.split(':')[0]];
  if (cur) $('relnotes').textContent = t(cur.nightly ? 'commit' : 'releaseNotes');
  $('src-file').hidden = curSrc() !== 'file';
  showAnalysis();
  // 3
  $('choose').disabled = busy || !!link || !serial;
  $('chooseAll').disabled = busy || !!link || !serial;
  $('close').disabled = busy || !link;
  // 4
  $('howto').innerHTML = t('howto_' + target);
  $('flash').disabled = busy || !f || !serial;
  $('flash').hidden = flashed && !busy;
  $('cancel').hidden = !busy;
  $('again').hidden = busy || !flashed;
  // navigation
  $('back').hidden = step === 1;
  $('back').disabled = busy;
  $('next').hidden = step === 1 || step === 4;
  $('next').disabled = busy || (step === 2 && !f) || (step === 3 && !link);
}

function go(n) {
  if (busy || n < 1 || n > 4) return;
  if (n > 2 && !fw()) n = 2;                // never past the firmware step without a usable file
  step = n;
  flashed = false;
  $('bootbox').hidden = true;
  status('');
  progress(0, null);
  render();
  if (n === 3) autoPort();
}

function showAnalysis() {
  const a = $('analysis'), f = fw();
  const err = curSrc() === 'rel' ? relErr : fileErr;
  a.hidden = !f && !err;
  if (a.hidden) a.innerHTML = '';
  if (err) {
    a.className = 'bad';
    a.innerHTML = '';
    a.append(Object.assign(document.createElement('p'), { textContent: t('badFile', { why: errText(err) }) }));
    return;
  }
  if (!f) return;
  const i = f.info, lines = [];
  if (i.kind === 'open') lines.push([`${i.label}${f.tag ? ' ' + f.tag : ''}${i.built ? ' — ' + t('built', { date: i.built }) : ''}`]);
  else if (i.kind === 'stock') lines.push([t('kind_stock', { label: i.label })]);
  else lines.push([t('kind_other', { name: targetName(i.target) })]);
  if (f.zipName) lines.push([t('fromZip', { name: f.zipName }), 'detail']);
  if (f.zipMany) lines.push([t('zipMany', { name: f.zipName }), 'detail']);
  if (i.wasRaw) lines.push([t('rawEncrypted'), 'detail']);
  if (f.nightly) lines.push([t('nightlyNote')]);
  for (const w of i.warn) lines.push([t('warn_' + w.key, { name: targetName(i.target), like: targetName(w.like) })]);
  a.className = i.kind === 'other' || f.nightly || i.warn.length ? 'warn' : 'ok';
  a.innerHTML = '';
  for (const [text, cls] of lines) a.append(Object.assign(document.createElement('p'), { textContent: text, className: cls || '' }));
}

// ---- firmware sources ----
let relErr = null, fileErr = null;

async function loadReleases() {
  try {
    const r = await fetch('fw/releases.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const m = await r.json();
    releases = [...m.releases, ...(m.nightly || []).map(n => ({ ...n, nightly: true }))].filter(x => x.files.length);
  } catch {
    releases = [];
  }
  if (!releases.length) {
    $('relstate').dataset.i18n = 'noReleases';
    $('relstate').textContent = t('noReleases');
    if (src === 'rel') setSource('file');
    return;
  }
  $('relstate').hidden = true;
  $('relrow').hidden = false;
  fillReleases();
  await pickRelease();
}

function fillReleases() {
  const sel = $('release'), keep = sel.value;
  sel.innerHTML = '';
  const repos = new Set(releases.map(r => r.repo));
  const latest = new Set([...repos].map(repo => releases.find(r => r.repo === repo && !r.prerelease && !r.nightly)));
  const groups = { rel: document.createElement('optgroup'), nightly: document.createElement('optgroup') };
  groups.rel.label = t('groupReleases');
  groups.nightly.label = t('groupNightly');
  releases.forEach((r, ri) => r.files.forEach((f, fi) => {
    const tags = [r.date?.slice(0, 10), latest.has(r) ? t('latest') : '', r.prerelease ? t('prerelease') : ''].filter(Boolean);
    const msg = r.nightly && r.name ? ' ' + (r.name.length > 40 ? r.name.slice(0, 39) + '…' : r.name) : '';
    const label = `${repos.size > 1 ? r.repo.split('/').pop() + ' ' : ''}${r.tag}${r.files.length > 1 ? ' / ' + f.name : ''}${msg} (${tags.join(', ')})`;
    groups[r.nightly ? 'nightly' : 'rel'].append(new Option(label, `${ri}:${fi}`));
  }));
  for (const g of Object.values(groups)) if (g.children.length) sel.append(g);
  if (keep) sel.value = keep;
}

async function pickRelease() {
  const [ri, fi] = $('release').value.split(':').map(Number);
  const r = releases[ri], f = r.files[fi];
  $('relnotes').href = r.url;
  relFw = null;
  relErr = null;
  render();
  try {
    let got = cache.get(f.path);
    if (!got) {
      status(t('downloading', { name: f.name }));
      const resp = await fetch(f.path);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = new Uint8Array(await resp.arrayBuffer());
      if (f.sha256 && await sha256(data) !== f.sha256) throw new Error('sha');
      got = { name: f.name, tag: r.nightly ? 'nightly ' + r.tag : r.tag, nightly: !!r.nightly, info: await analyze(data, 'g106') };
      cache.set(f.path, got);
      status('');
      log(t('fileLoaded', { name: f.name, size: data.length, sha: got.info.sha }));
    }
    if ($('release').value === `${ri}:${fi}`) relFw = got;
  } catch (e) {
    relErr = e;
    status('');
    log(t('badFile', { why: errText(e) }));
  }
  render();
}

async function loadFile(file) {
  if (!file) return;
  fileFw = null;
  fileErr = null;
  fileRaw = null;
  try {
    let data = new Uint8Array(await file.arrayBuffer());
    const f = { name: file.name };
    $('fileinfo').removeAttribute('data-i18n');
    if (isZip(data)) {
      const xs = zipEntries(data).filter(e => /\.xgf$/i.test(e.name) && !/(^|\/)__MACOSX\//.test(e.name));
      if (!xs.length) throw new Error('noXgfInZip');
      f.zipName = xs[0].name;
      f.zipMany = xs.length > 1;
      data = await zipRead(data, xs[0]);
    }
    fileRaw = { f, data };
    $('fileinfo').textContent = file.name;
    await checkFile();
    if (fileFw) {
      $('fileinfo').textContent = t('fileLoaded', { name: file.name, size: file.size, sha: fileFw.info.sha.slice(0, 16) });
      log(t('fileLoaded', { name: f.zipName || file.name, size: data.length, sha: fileFw.info.sha }));
    }
  } catch (e) {
    fileErr = e;
    $('fileinfo').textContent = file.name;
    log(t('badFile', { why: errText(e) }));
  }
  $('drop').classList.add('has');
  render();
}

// Checks the loaded file against the selected target.
async function checkFile() {
  fileFw = null;
  fileErr = null;
  if (!fileRaw) return;
  const { f, data } = fileRaw, tg = target;
  try {
    const info = await analyze(data, tg);
    if (tg !== target) return;              // target changed meanwhile: that change re-checks
    fileFw = { ...f, info };
    status('');
  } catch (e) {
    if (tg !== target) return;
    fileErr = e;
    log(t('badFile', { why: errText(e) }));
  }
}

async function setTarget(id) {
  if (busy || !TARGETS[id] || id === target) return;
  target = id;
  localStorage.setItem('g106flash.target', id);
  // a file picked for another device is dropped, not carried over
  fileRaw = fileFw = fileErr = null;
  $('file').value = '';
  $('fileinfo').dataset.i18n = 'drop';
  $('fileinfo').textContent = t('drop');
  $('drop').classList.remove('has');
  status('');
  render();
}

function setSource(s) {
  src = s;
  for (const r of document.querySelectorAll('input[name=src]')) r.checked = r.value === s;
  render();
}

// ---- port ----
// The stock programming cable: FTDI FT232R, USB 0403:6001. The chooser shows only it by default;
// "All devices" drops the filter for a USB-UART of one's own.
const CABLE = { usbVendorId: 0x0403, usbProductId: 0x6001 };
const isCable = port => {
  const { usbVendorId: v, usbProductId: p } = port.getInfo();
  return v === CABLE.usbVendorId && p === CABLE.usbProductId;
};

async function openPort(all = false) {
  // throws if the chooser is cancelled
  const port = await navigator.serial.requestPort(all ? {} : { filters: [CABLE] });
  await usePort(port);
}

// Opens the stock cable without the chooser if the browser already has permission for it
// (picked once before, or just plugged in again). Quietly does nothing otherwise.
let probing = false;
async function autoPort() {
  if (probing || link || busy || step !== 3 || !navigator.serial?.getPorts) return;
  probing = true;
  try {
    const port = (await navigator.serial.getPorts()).find(isCable);
    if (port && !link && !busy && step === 3) await usePort(port, true);
  } catch (e) {
    status(t('error', { msg: e.message }), 'err');
  } finally {
    probing = false;
  }
}

async function usePort(port, auto = false) {
  const l = new Link(port);
  try {
    await l.open();
  } catch (e) {
    throw new Error(t('portBusy', { msg: e.message }));
  }
  link = l;
  const { usbVendorId: v, usbProductId: p } = port.getInfo();
  const usb = v != null ? `USB ${hex(v, 4)}:${hex(p, 4)}` : 'serial';
  const dev = portDev = isCable(port) ? t('cable', { usb }) : usb;
  $('portinfo').removeAttribute('data-i18n');
  $('portinfo').textContent = t(auto ? 'cableFound' : 'portInfo', { dev });
  log(t(auto ? 'cableFound' : 'portInfo', { dev }));
  if (step === 3 && !auto) go(4);
  else render();
}

async function closePort() {
  const l = link;
  link = null;
  $('portinfo').dataset.i18n = 'noPort';
  $('portinfo').textContent = t('noPort');
  render();
  if (l) await l.close();
}

// ---- flash ----
function showBoot() {
  $('bootbox').hidden = false;
  $('bootbox').open = true;
}

async function doFlash() {
  const f = fw();
  if (!f || busy) return;
  if (f.info.target !== target) { status(t('error', { msg: t('err_wrongTarget') }), 'err'); return; }
  if (!link || link.closed) {
    if (link) await closePort();
    try { await openPort(); } catch (e) {
      if (e.name !== 'NotFoundError') status(t('error', { msg: e.message }), 'err');
      return;
    }
  }
  busy = true;
  abortReq = false;
  render();
  $('boot').textContent = '';
  $('bootbox').hidden = true;               // the bootloader output is shown only after an error
  progress(0, null);
  log(`${targetName(target)}: ${f.tag || f.zipName || f.name}, ${f.info.xgf.length} B, SHA-256 ${f.info.sha}`);
  try {
    const ok = await flash(link, f.info.xgf, {
      text: bootText,
      state: s => { status(t(s === 'wait' ? 'st_wait_' + target : 'st_' + s), s === 'radioOn' ? 'err' : ''); if (s === 'sending') progress(0, 1); },
      progress,
      aborted: () => abortReq,
    }, { poke: TARGETS[target].poke });
    status(t(ok ? 'done_' + target : 'doneNoComplete'), ok ? 'ok' : 'err');
    flashed = ok;
    if (!ok) showBoot();
  } catch (e) {
    console.error(e);
    progress(0, null);
    if (e instanceof Aborted) status(t('aborted'), 'err');
    else if (link?.closed) { status(t('error', { msg: t('portLost') }), 'err'); await closePort(); }
    else status(t('error', { msg: errText(e) }), 'err');
    if (!(e instanceof Aborted)) showBoot();
  } finally {
    busy = false;
    render();
  }
}

// ---- wiring ----
for (const b of document.querySelectorAll('#lang button')) b.onclick = () => {
  setLang(b.dataset.lang);
  if (releases.length) fillReleases();
  render();
};
setLang(getLang());

if (!('serial' in navigator)) {
  $('noserial').hidden = false;
  $('noserial').dataset.i18n = window.isSecureContext ? 'noSerial' : 'insecure';
  $('noserial').textContent = t($('noserial').dataset.i18n);
}

for (const r of document.querySelectorAll('input[name=src]')) r.onchange = () => setSource(r.value);
for (const b of document.querySelectorAll('.choice')) b.onclick = async () => { await setTarget(b.dataset.target); go(2); };
for (const li of document.querySelectorAll('#steps li')) li.onclick = () => { if (+li.dataset.step < step) go(+li.dataset.step); };
$('back').onclick = () => go(step - 1);
$('next').onclick = () => go(step + 1);
$('again').onclick = () => go(1);
$('release').onchange = pickRelease;
$('file').onchange = e => loadFile(e.target.files[0]);
const drop = $('drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (!busy) loadFile(e.dataTransfer.files[0]); };
const choose = all => openPort(all).catch(e => { if (e.name !== 'NotFoundError') status(t('error', { msg: e.message }), 'err'); });
$('choose').onclick = () => choose(false);
$('chooseAll').onclick = () => choose(true);
$('close').onclick = closePort;
$('flash').onclick = doFlash;
$('cancel').onclick = () => { abortReq = true; };
navigator.serial?.addEventListener('connect', () => autoPort());
navigator.serial?.addEventListener('disconnect', e => {
  if (link && e.target === link.port) { log(t('portLost')); if (!busy) closePort(); }
});
window.addEventListener('beforeunload', e => { if (busy) e.preventDefault(); });

render();
loadReleases();
