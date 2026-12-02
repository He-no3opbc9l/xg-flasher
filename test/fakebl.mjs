// Simulated XG bootloader behind a Web Serial-like port. Personalities (kind):
//   g106     menu `menuAfter` ms after the start (radio switched on with the volume knob held);
//            countdown: menu text already gone, only "Exit in N(s)" every 300 ms
//   g90main  STM32F4 body: "Hit a key to abort booting... 5" for `hitMs`; the menu opens ONLY if a byte
//            arrives in that window (the byte is consumed), otherwise "Execute user code." and the
//            stock app, which prints "G90 V1.81 Running" on the same UART (ones: true = instead it sends
//            a '1' every 200 ms, as the real one does). After the update:
//            "Complete!" and "Reboot in... N"
//   g90disp  STM32F1 head: needs the volume button (holdVolume); without it "Normal boot..." and the app
//            starts. After the update: "Complete!" and "Execute user code..." (no reboot countdown)
//   dumper   not a bootloader: a flashed one-shot dumper streaming flash contents that happen to
//            contain the bootloader's strings ("1.Update FW", "Wait FW file...", "C")
// Power: by default one power-on at `menuAfter` ms. powerOns = [{ at, hold, hitMs, off }] gives several
// (off: true = switched off, with a BreakError on the port unless lineBreak: false). Bytes sent while
// the unit is off are lost (counted in lost()).
// Then '1' -> "Erasing..N%" -> "Wait FW file" + 'C' -> XMODEM-1K receiver (NAKs every `nakEvery`-th
// packet, stray 'C' before some ACKs) -> "Complete!".
export function fakeBootloader({ kind = 'g106', menuAfter = 400, powerOns, nakEvery = 7, garbage = true, eraseMs = 500,
  countdown = false, hitMs = 5000, holdVolume = true, ones = false, lineBreak = true } = {}) {
  let ctrl, state = 'off', rx = [], expect = 1, sent = 0, lost = 0, kindNow = kind;
  let got = [], allRx = [], run = [];            // run: timers of the current boot
  const enc = s => new TextEncoder().encode(s);
  const emit = b => { try { ctrl.enqueue(typeof b === 'string' ? enc(b) : Uint8Array.from(b)); } catch { /* closed */ } };
  const stream = () => new ReadableStream({ start(c) { ctrl = c; } });
  let readable = stream();
  const after = (ms, f) => { const t = setTimeout(f, ms); run.push(t); return t; };
  const every = (ms, f) => { const t = setInterval(f, ms); run.push(t); return t; };
  const stop = () => { for (const t of run) { clearTimeout(t); clearInterval(t); } run = []; };

  const MENU = '\r\nXG Bootloader(v2.0)\r\n1.Update FW\r\n2.Quit\r\n';
  const app = (banner, line) => {                 // the application is running and chatting
    stop();
    state = 'app';
    emit(banner);
    every(400, () => emit(line));
  };
  const stockApp = banner => {
    if (!ones) return app(banner, 'G90 V1.81 Running\r\n');
    stop();
    state = 'app';
    emit(banner);
    every(200, () => emit('1'));
  };

  function boot(ev) {
    stop();
    rx = []; got = []; expect = 1; sent = 0;
    kindNow = kind;
    const hold = ev.hold ?? holdVolume, hit = ev.hitMs ?? hitMs;
    if (kind === 'g106') {
      state = 'menu';
      if (!countdown) { emit('\r\nXG Bootloader(v2.0)\r\n1. Update FW\r\n2. Run App\r\n'); return; }
      let left = 14;
      every(300, () => emit(`Exit in ${left--}(s)\r\n`));
    } else if (kind === 'g90main') {
      state = 'hit';
      emit('\r\nXG Bootloader(v2.0)\r\nHit a key to abort booting... 5');
      for (let k = 1; k <= 5; k++) after(hit * k / 5, () => emit(`\rHit a key to abort booting... ${5 - k}`));
      after(hit, () => stockApp('\r\nExecute user code.\r\n'));
    } else if (kind === 'g90disp') {
      if (hold) { state = 'menu'; emit(MENU); return; }
      emit('\r\nXG Bootloader(v2.0)\r\nNormal boot... To entering IAP mode, hold volume button when powering on.\r\nExecute user code...\r\n');
      app('', 'G90 DispUnit V1.81 Running\r\n');
    } else if (kind === 'dumper') {
      state = 'dump';
      let n = 0;
      every(100, () => {
        const junk = Array.from({ length: 200 }, (_, i) => (i * 37 + n) & 0xff);   // flash contents ...
        emit(junk.slice(0, 80));
        emit('\r\nXG Bootloader(v2.0)\r\n1.Update FW\r\n2.Quit\r\nErasing..%d%%\r\nWait FW file...\r\nC');
        emit(junk.slice(80));
        n++;
      });
    }
  }
  // switching off drops the unit's TX line: the adapter reports a break, the browser errors the
  // readable stream and port.readable is a new one (as Web Serial does on BreakError)
  function off() {
    stop();
    state = 'off';
    if (!lineBreak) return;
    try { ctrl.error(new DOMException('Break received', 'BreakError')); } catch { /* */ }
    readable = stream();
  }
  for (const ev of powerOns ?? [{ at: menuAfter }]) setTimeout(() => (ev.off ? off() : boot(ev)), ev.at);

  function startErase() {
    stop();
    state = 'erase';
    emit('1\r\nErasing..0%');
    for (let pc = 25; pc <= 100; pc += 25) after(eraseMs * pc / 100, () => emit(`\rErasing..${pc}%`));
    after(eraseMs + 20, () => { state = 'xm'; emit('\r\nWait FW file\r\nC'); every(300, () => emit('C')); });
  }
  function complete() {
    state = 'done';
    if (kindNow === 'g90main') {
      emit('\r\nApply readout protection\r\nComplete!\r\nReboot in... 3\r\n');
      after(1000, () => emit('Reboot in... 2\r\n'));
      after(2000, () => emit('Reboot in... 1\r\n'));
    } else if (kindNow === 'g90disp') {
      emit('\r\nApply readout protection\r\nComplete!\r\nExecute user code...\r\n');
      after(300, () => app('', 'G90 DispUnit V1.81 Running\r\n'));
    } else {
      emit('\r\nComplete!\r\n');
    }
  }

  function onBytes(bytes) {
    if (state === 'off') { lost += bytes.length; return; }
    for (const b of bytes) { rx.push(b); allRx.push(b); }
    if (state === 'hit') {                       // ANY byte in the window opens the menu; it is consumed
      stop();
      rx = [];
      state = 'menu';
      emit(MENU + 'Time:19');
      let left = 18;
      every(1000, () => { if (left >= 0) emit(`\rTime:${left--}`); else stockApp('\r\nExecute user code.\r\n'); });
      return;
    }
    for (;;) {
      if (state === 'menu') {
        if (rx.includes(0x31)) startErase();
        rx = [];
        return;
      }
      if (state !== 'xm') { rx = []; return; }
      if (!rx.length) return;
      if (rx[0] === 0x04) { rx.shift(); emit([0x06]); after(200, complete); state = 'eot'; return; }
      if (rx[0] === 0x18) { rx = []; state = 'done'; return; }
      if (rx[0] !== 0x02) { rx.shift(); continue; }
      if (rx.length < 1029) return;
      const p = rx.splice(0, 1029);
      stop();                                    // the 'C' requests end with the first packet
      sent++;
      if (nakEvery && sent % nakEvery === 0) { emit([0x15]); continue; }
      if (p[1] !== (expect & 0xff) || p[2] !== 255 - p[1]) {
        if (p[1] === ((expect - 1) & 0xff)) { emit([0x06]); continue; }   // duplicate
        emit([0x18]);
        return;
      }
      got.push(...p.slice(3, 1027));
      expect++;
      setTimeout(() => emit(garbage && expect % 5 === 0 ? [0x43, 0x06] : [0x06]), 5);
    }
  }
  const writable = new WritableStream({ write(chunk) { onBytes(chunk); } });
  return {
    port: { open: async () => {}, close: async () => { stop(); }, get readable() { return readable; }, writable, getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }) },
    got: () => Uint8Array.from(got),
    rx: () => Uint8Array.from(allRx),            // everything the unit received while powered
    lost: () => lost,                            // bytes sent while it was off
    unplug: () => { stop(); try { ctrl.error(new DOMException('The device has been lost.', 'NetworkError')); } catch { /* */ } },
    state: () => state,
  };
}
