/**
 * Alesis VI49 SysEx protocol (reverse-engineered with tools/vi49-sniffer).
 *
 * The VI49 has no bulk "set config" message like the V49. The official editor writes a program
 * one parameter at a time, ~9 ms apart:
 *
 *   F0 00 00 0E | 00 3F | 64 | 00 04 | slot addrHi addrLo value | F7
 *   Alesis ID   | model | write | length=4 | slot 0-23, 14-bit address, 7-bit value
 *
 * Reading is per parameter too. Send to the "VI49 EDITOR" port; the plain "VI49" port ignores SysEx.
 * The reply does not echo the slot, so replies are matched by address:
 *
 *   request: F0 00 00 0E 00 3F 65 00 03 <slot> <addrHi> <addrLo> F7
 *   reply:   F0 00 00 0E 00 3F 66 00 03 <addrHi> <addrLo> <value> F7
 */

import { SYSEX_START, SYSEX_END, ALESIS_MANUFACTURER_ID } from "./protocol.ts";

export const VI49_HEADER = [0x00, 0x3f] as const;
export const CMD_PARAM_WRITE = 0x64;
export const CMD_PARAM_READ = 0x65;
export const CMD_PARAM_READ_REPLY = 0x66;
export const VI49_SLOTS = 24;

/** Gap between parameter writes. The official editor uses ~9 ms; stay slightly slower. */
export const VI49_WRITE_INTERVAL_MS = 10;

export function createParamWrite(slot: number, address: number, value: number): Uint8Array {
  if (!Number.isInteger(slot) || slot < 0 || slot >= VI49_SLOTS) throw new Error(`Slot out of range: ${slot}`);
  if (!Number.isInteger(address) || address < 0 || address > 0x3fff) throw new Error(`Address out of range: ${address}`);
  if (!Number.isInteger(value) || value < 0 || value > 0x7f) throw new Error(`Value out of range at 0x${address.toString(16)}: ${value}`);

  return new Uint8Array([
    SYSEX_START,
    ...ALESIS_MANUFACTURER_ID,
    ...VI49_HEADER,
    CMD_PARAM_WRITE,
    0x00,
    0x04,
    slot,
    (address >> 7) & 0x7f,
    address & 0x7f,
    value,
    SYSEX_END,
  ]);
}

/** One write per byte of the program, in address order (the same order the editor uses). */
export function createProgramWrites(slot: number, program: Uint8Array): Uint8Array[] {
  return Array.from(program, (value, address) => createParamWrite(slot, address, value));
}

/**
 * Sends messages paced `intervalMs` apart. Uses Web MIDI timestamps rather than timers, so
 * pacing stays exact even when the tab is in the background (timers get throttled there).
 * Resolves once the last message is due.
 */
export function sendPaced(
  output: MIDIOutput,
  messages: Uint8Array[],
  options: { intervalMs?: number; onProgress?: (sent: number, total: number) => void } = {}
): Promise<void> {
  const interval = options.intervalMs ?? VI49_WRITE_INTERVAL_MS;
  const total = messages.length;
  const start = performance.now() + 20;

  messages.forEach((msg, i) => output.send(msg, start + i * interval));

  return new Promise((resolve) => {
    const tick = () => {
      const due = Math.min(total, Math.floor((performance.now() - start) / interval) + 1);
      options.onProgress?.(Math.max(0, due), total);
      if (due >= total) {
        resolve();
      } else {
        setTimeout(tick, 100);
      }
    };
    tick();
  });
}

// ------------------------------------------------------------------ reading

/** The official editor fires read requests ~3 ms apart; 4 ms leaves a little headroom. */
export const VI49_READ_INTERVAL_MS = 4;

export function createParamRead(slot: number, address: number): Uint8Array {
  if (!Number.isInteger(slot) || slot < 0 || slot >= VI49_SLOTS) throw new Error(`Slot out of range: ${slot}`);
  if (!Number.isInteger(address) || address < 0 || address > 0x3fff) throw new Error(`Address out of range: ${address}`);
  return new Uint8Array([
    SYSEX_START,
    ...ALESIS_MANUFACTURER_ID,
    ...VI49_HEADER,
    CMD_PARAM_READ,
    0x00,
    0x03,
    slot,
    (address >> 7) & 0x7f,
    address & 0x7f,
    SYSEX_END,
  ]);
}

export function parseParamReadReply(data: Uint8Array): { address: number; value: number } | null {
  const isReply =
    data.length === 13 &&
    data[0] === SYSEX_START &&
    data[1] === ALESIS_MANUFACTURER_ID[0] &&
    data[2] === ALESIS_MANUFACTURER_ID[1] &&
    data[3] === ALESIS_MANUFACTURER_ID[2] &&
    data[4] === VI49_HEADER[0] &&
    data[5] === VI49_HEADER[1] &&
    data[6] === CMD_PARAM_READ_REPLY &&
    data[12] === SYSEX_END;
  if (!isReply) return null;
  return { address: (data[9]! << 7) | data[10]!, value: data[11]! };
}

/**
 * Reads `size` bytes of a slot. Requests are paced with Web MIDI timestamps; replies are matched
 * by address, and addresses that got no reply are requested again (up to `attempts` rounds, default 5).
 * Only one read may run at a time: replies carry no slot number.
 */
export async function readProgram(
  input: MIDIInput,
  output: MIDIOutput,
  slot: number,
  size: number,
  options: { attempts?: number; onProgress?: (received: number, total: number) => void } = {}
): Promise<Uint8Array> {
  const values: (number | undefined)[] = new Array(size).fill(undefined);
  let received = 0;

  const onMessage = (event: Event) => {
    const data = (event as MIDIMessageEvent).data;
    const reply = data && parseParamReadReply(data);
    if (!reply || reply.address >= size || values[reply.address] !== undefined) return;
    values[reply.address] = reply.value;
    received++;
  };

  input.addEventListener("midimessage", onMessage);
  try {
    for (let attempt = 0; attempt < (options.attempts ?? 5) && received < size; attempt++) {
      const missing = [...values.keys()].filter((a) => values[a] === undefined);
      const start = performance.now() + 20;
      missing.forEach((a, i) => output.send(createParamRead(slot, a), start + i * VI49_READ_INTERVAL_MS));

      // Wait for the burst to go out, then until replies stop arriving for 500 ms.
      const sendEnd = start + missing.length * VI49_READ_INTERVAL_MS;
      let lastCount = received;
      let lastChange = performance.now();
      while (received < size) {
        await new Promise((r) => setTimeout(r, 50));
        options.onProgress?.(received, size);
        if (received !== lastCount) {
          lastCount = received;
          lastChange = performance.now();
        } else if (performance.now() > sendEnd && performance.now() - lastChange > 500) {
          break;
        }
      }
    }
  } finally {
    input.removeEventListener("midimessage", onMessage);
  }

  options.onProgress?.(received, size);
  if (received < size) {
    throw new Error(
      `The keyboard answered ${received} of ${size} reads. Check that the VI49 EDITOR port is selected and that no other editor is reading at the same time.`
    );
  }
  return Uint8Array.from(values as number[]);
}
