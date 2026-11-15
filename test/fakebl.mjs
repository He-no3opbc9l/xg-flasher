// Simulated XG bootloader behind a Web Serial-like port: menu after `menuAfter` ms (radio
// switched on with the volume knob held), '1' -> "Erasing..." -> "Wait FW file" + 'C' ->
// XMODEM-1K receiver (NAKs every `nakEvery`-th packet, stray 'C' before some ACKs) -> "Complete!".
export function fakeBootloader({ menuAfter = 400, nakEvery = 7, garbage = true, eraseMs = 500, countdown = false } = {}) {
  let ctrl, state = 'off', rx = [], expect = 1, sent = 0, cTimer;
  const got = [];
  const enc = s => new TextEncoder().encode(s);
  const emit = b => ctrl.enqueue(typeof b === 'string' ? enc(b) : Uint8Array.from(b));
  const readable = new ReadableStream({ start(c) { ctrl = c; } });
  // countdown: menu text already gone, only "Exit in N(s)" every 300 ms; '1' typed before it starts is lost
  let left = 14, cd;
  setTimeout(() => {
    state = 'menu';
    if (!countdown) { emit('\r\nXG Bootloader(v2.0)\r\n1. Update FW\r\n2. Run App\r\n'); return; }
    rx = [];
    cd = setInterval(() => { if (state === 'menu') emit(`Exit in ${left--}(s)\r\n`); else clearInterval(cd); }, 300);
  }, menuAfter);
  function onBytes(bytes) {
    if (state === 'off') return;
    for (const b of bytes) rx.push(b);
    for (;;) {
      if (state === 'menu') {
        if (rx.includes(0x31)) {
          state = 'erase';
          emit('1\r\nErasing..0%');
          for (let pc = 25; pc <= 100; pc += 25) setTimeout(() => emit(`\rErasing..${pc}%`), eraseMs * pc / 100);
          setTimeout(() => { state = 'xm'; emit('\r\nWait FW file\r\nC'); cTimer = setInterval(() => emit('C'), 300); }, eraseMs + 20);
        }
        rx = [];
        return;
      }
      if (state !== 'xm') { rx = []; return; }
      if (!rx.length) return;
      if (rx[0] === 0x04) { rx.shift(); emit([0x06]); setTimeout(() => emit('\r\nComplete!\r\n'), 200); state = 'done'; return; }
      if (rx[0] === 0x18) { rx = []; state = 'done'; return; }
      if (rx[0] !== 0x02) { rx.shift(); continue; }
      if (rx.length < 1029) return;
      const p = rx.splice(0, 1029);
      clearInterval(cTimer);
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
    port: { open: async () => {}, close: async () => {}, readable, writable, getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }) },
    got: () => Uint8Array.from(got),
  };
}
