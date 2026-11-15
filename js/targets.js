// The three flash targets. The G90 has two MCUs with separate firmware files (body = MainUnit,
// head = DispUnit); they are kept strictly apart. All bootloaders are "XG Bootloader(v2.0)":
// 115200 8N1, XMODEM-1K, AES-256-ECB .xgf, the bootloader itself is never overwritten.
//   base/end  application area in flash (the bootloader sits below base)
//   sram      top of the MCU's SRAM (0x20000000..sram) for the initial stack pointer; null = G106 rule
//   stockSp/stockSize  initial SP and file size (.xgf) of the official V1.81 image, to tell it from others
//   poke      how the update menu is reached: false = power on holding the volume knob/button;
//             true = no gesture, the bootloader opens its menu on any byte sent within 5 s of power-up
export const TARGETS = {
  g106: { id: 'g106', base: 0x08020000, end: 0x08100000, sram: null, poke: false },
  g90main: { id: 'g90main', base: 0x08004000, end: 0x08100000, sram: 0x20030000, stockSp: 0x20030000, stockSize: 176864, poke: true },
  g90disp: { id: 'g90disp', base: 0x08004000, end: 0x08040000, sram: 0x2000c000, stockSp: 0x2000c000, stockSize: 132656, poke: false },
};
// The two G90 units are each other's "other unit"
export const OTHER_UNIT = { g90main: 'g90disp', g90disp: 'g90main' };
export const TARGET_IDS = Object.keys(TARGETS);
