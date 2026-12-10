/**
 * Alesis VI49 program model.
 *
 * A VI49 program is a 385-byte image (addresses 0x000-0x180). The official editor writes it one
 * byte at a time (see ../midi/vi49-protocol.ts). Reverse-engineered with tools/vi49-sniffer:
 *
 * Addr  | Size | Component                                              | Status
 * ------|------|--------------------------------------------------------|-----------
 * 0x000 | 16   | unknown (15 × 0x30, then 0x4B)                         | kept as-is
 * 0x010 | 4    | Keys (base_note, octave, channel, velocity_curve)      | channel confirmed
 * 0x014 | 26   | unknown (zones? transport CCs 114-119?)                | kept as-is
 * 0x02E | 1    | PitchWheel (channel)                                   | confirmed
 * 0x02F | 4    | ModWheel (channel, cc, min, max)                       | channel confirmed
 * 0x033 | 4    | Sustain (cc, min, max, channel)                        | channel confirmed
 * 0x037 | 60   | Knobs (12 × mode, cc, min, max, channel)               | cc confirmed
 * 0x073 | 80   | Pads (16 × mode, note_or_cc, fixed_or_min, velocity_or_max, channel) | mode confirmed
 * 0x0C3 | 180  | Buttons (36 × mode, cc, on, off, channel)              | cc/on/off/channel confirmed
 * 0x177 | 10   | unknown (all 0x01)                                     | kept as-is
 *
 * Unknown bytes are preserved through `config.raw`, so sending never clobbers them.
 */

import {
  type ControllerConfig,
  Reader,
  Writer,
  readKeys,
  writeKeys,
  readPitchWheel,
  writePitchWheel,
  readModWheel,
  writeModWheel,
  readSustain,
  writeSustain,
  readKnobs,
  writeKnobs,
  readPads,
  writePads,
  readButtons,
  writeButtons,
} from "./config.ts";

export const VI49_PROGRAM_SIZE = 385;
export const VI49_KNOBS = 12;
export const VI49_PADS = 16;
export const VI49_BUTTONS = 36;

const ADDR = {
  keys: 0x010,
  pitchWheel: 0x02e,
  modWheel: 0x02f,
  sustain: 0x033,
  knobs: 0x037,
  pads: 0x073,
  buttons: 0x0c3,
} as const;

export function parseVI49Program(program: ArrayLike<number>): ControllerConfig {
  if (program.length !== VI49_PROGRAM_SIZE) {
    throw new Error(`Expected ${VI49_PROGRAM_SIZE} bytes, got ${program.length}`);
  }
  const at = (offset: number) => new Reader(program, offset);
  return {
    keys: readKeys(at(ADDR.keys)),
    pitchWheel: readPitchWheel(at(ADDR.pitchWheel)),
    modWheel: readModWheel(at(ADDR.modWheel)),
    sustain: readSustain(at(ADDR.sustain)),
    knobs: readKnobs(at(ADDR.knobs), VI49_KNOBS),
    pads: readPads(at(ADDR.pads), VI49_PADS),
    buttons: readButtons(at(ADDR.buttons), VI49_BUTTONS),
    raw: Array.from(program),
  };
}

export function encodeVI49Program(config: ControllerConfig): Uint8Array {
  if (config.knobs.length !== VI49_KNOBS || config.pads.length !== VI49_PADS || config.buttons.length !== VI49_BUTTONS) {
    throw new Error("Config does not have the VI49's control counts (12 knobs, 16 pads, 36 buttons)");
  }
  const bytes = new Uint8Array(config.raw?.length === VI49_PROGRAM_SIZE ? config.raw : VI49_DEFAULT_PROGRAM);
  const at = (offset: number) => new Writer(bytes, offset);
  writeKeys(at(ADDR.keys), config.keys);
  writePitchWheel(at(ADDR.pitchWheel), config.pitchWheel);
  writeModWheel(at(ADDR.modWheel), config.modWheel);
  writeSustain(at(ADDR.sustain), config.sustain);
  writeKnobs(at(ADDR.knobs), config.knobs);
  writePads(at(ADDR.pads), config.pads);
  writeButtons(at(ADDR.buttons), config.buttons);
  return bytes;
}

/** Program as sent by the official editor to slot 1 (capture 20261210-120234, first send). */
export const VI49_DEFAULT_PROGRAM: readonly number[] = (
  "30 30 30 30 30 30 30 30 30 30 30 30 30 30 30 4b 0c 03 00 04 01 00 0c 03 00 04 0c 03 00 04 00 00 " +
  "31 00 00 74 00 75 00 76 00 77 00 73 00 72 00 00 01 00 7f 40 7f 00 00 00 14 00 7f 00 00 15 00 7f " +
  "00 00 16 00 7f 00 00 17 00 7f 00 00 18 00 7f 00 00 19 00 7f 00 00 1a 00 7f 00 00 1b 00 7f 00 00 " +
  "1c 00 7f 00 00 1d 00 7f 00 00 1e 00 7f 00 00 1f 00 7f 00 00 30 00 00 00 00 31 00 00 00 00 32 00 " +
  "00 00 00 33 00 00 00 00 2c 00 00 00 00 2d 00 00 00 00 2e 00 00 00 00 2f 00 00 00 00 28 00 00 00 " +
  "00 29 00 00 00 00 2a 00 00 00 00 2b 00 00 00 00 24 00 00 00 00 25 00 00 00 00 26 00 00 00 00 27 " +
  "00 00 00 00 30 7f 00 00 00 31 7f 00 00 00 32 7f 00 00 00 33 7f 00 00 00 34 7f 00 00 00 35 7f 00 " +
  "00 00 36 7f 00 00 00 37 7f 00 00 00 38 7f 00 00 00 39 7f 00 00 00 3a 7f 00 00 00 3b 7f 00 00 00 " +
  "40 7f 00 00 00 41 7f 00 00 00 42 7f 00 00 00 43 7f 00 00 00 44 7f 00 00 00 45 7f 00 00 00 46 7f " +
  "00 00 00 47 7f 00 00 00 48 7f 00 00 00 49 7f 00 00 00 4a 7f 00 00 00 4b 7f 00 00 00 50 7f 00 00 " +
  "00 51 7f 00 00 00 52 7f 00 00 00 53 7f 00 00 00 54 7f 00 00 00 55 7f 00 00 00 56 7f 00 00 00 57 " +
  "7f 00 00 00 58 7f 00 00 00 59 7f 00 00 00 5a 7f 00 00 00 5b 7f 00 00 01 01 01 01 01 01 01 01 01 " +
  "01"
)
  .split(" ")
  .map((h) => parseInt(h, 16));

export function defaultVI49Config(): ControllerConfig {
  return parseVI49Program(VI49_DEFAULT_PROGRAM);
}
