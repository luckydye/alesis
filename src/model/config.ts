/**
 * Controller configuration model shared by the V49 and VI49, plus the V49 payload codec.
 *
 * Both keyboards use the same per-control field order; they differ in control counts and
 * in where the blocks sit in the payload (see ./vi49.ts for the VI49 layout).
 *
 * V49 payload (93 bytes):
 *
 * Offset | Size | Component
 * -------|------|----------
 * 0      | 4    | Keys (base_note, octave, channel, velocity_curve)
 * 4      | 1    | PitchWheel (channel)
 * 5      | 4    | ModWheel (channel, cc, min, max)
 * 9      | 4    | Sustain (cc, min, max, channel)
 * 13     | 20   | Knobs (4 × 5 bytes: mode, cc, min, max, channel)
 * 33     | 40   | Pads (8 × 5 bytes: mode, note_or_cc, fixed_or_min, velocity_or_max, channel)
 * 73     | 20   | Buttons (4 × 5 bytes: mode, cc, on, off, channel)
 */

export type MidiChannel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;
export type MidiValue = number; // 0-127
export type MidiNote = number; // 0-127

export interface KeysConfig {
  baseNote: MidiNote;
  octave: number;
  channel: MidiChannel;
  velocityCurve: number;
}

export interface PitchWheelConfig {
  channel: MidiChannel;
}

export interface ModWheelConfig {
  channel: MidiChannel;
  cc: MidiValue;
  min: MidiValue;
  max: MidiValue;
}

export interface SustainConfig {
  cc: MidiValue;
  /** Value sent when the pedal is pressed (named min for file compatibility; default 127). */
  min: MidiValue;
  /** Value sent when the pedal is released (named max for file compatibility; default 0). */
  max: MidiValue;
  channel: MidiChannel;
}

export type KnobMode = "cc" | "aftertouch";

export interface KnobConfig {
  mode: KnobMode;
  cc: MidiValue;
  min: MidiValue;
  max: MidiValue;
  channel: MidiChannel;
}

export type PadMode = "note" | "toggle_cc" | "momentary_cc";

export interface PadConfig {
  mode: PadMode;
  noteOrCC: number;
  fixedOrMin: MidiValue;
  velocityOrMax: MidiValue;
  channel: MidiChannel;
}

export type ButtonMode = "toggle" | "momentary";

export interface ButtonConfig {
  mode: ButtonMode;
  cc: MidiValue;
  on: MidiValue;
  off: MidiValue;
  channel: MidiChannel;
}

export interface ControllerConfig {
  keys: KeysConfig;
  pitchWheel: PitchWheelConfig;
  modWheel: ModWheelConfig;
  sustain: SustainConfig;
  knobs: KnobConfig[];
  pads: PadConfig[];
  buttons: ButtonConfig[];
  /**
   * The full device image this config was parsed from. Bytes whose meaning is unknown are
   * written back unchanged on send. Only used by models with unmapped bytes (VI49).
   */
  raw?: number[];
}

// ------------------------------------------------------------------ validation

function validateMidiValue(value: number, name: string): MidiValue {
  if (!Number.isInteger(value) || value < 0 || value > 127) {
    throw new Error(`${name} must be 0-127, got ${value}`);
  }
  return value;
}

function validateChannel(value: number, name: string): MidiChannel {
  if (!Number.isInteger(value) || value < 0 || value > 15) {
    throw new Error(`${name} must be 0-15, got ${value}`);
  }
  return value as MidiChannel;
}

// ------------------------------------------------------------------ mode encodings

const KNOB_MODES: KnobMode[] = ["cc", "aftertouch"];
const PAD_MODES: PadMode[] = ["note", "toggle_cc", "momentary_cc"];
const BUTTON_MODES: ButtonMode[] = ["toggle", "momentary"];

function parseMode<T>(modes: T[], byte: number, name: string): T {
  const mode = modes[byte];
  if (mode === undefined) throw new Error(`Invalid ${name} mode: 0x${byte.toString(16)}`);
  return mode;
}

function encodeMode<T>(modes: T[], mode: T, name: string): number {
  const byte = modes.indexOf(mode);
  if (byte === -1) throw new Error(`Invalid ${name} mode: ${String(mode)}`);
  return byte;
}

// ------------------------------------------------------------------ block codecs (shared)

/** Reads consecutive bytes from a payload, starting at `offset`. */
export class Reader {
  constructor(
    private bytes: ArrayLike<number>,
    public offset = 0
  ) {}

  next(): number {
    const b = this.bytes[this.offset++];
    if (b === undefined) throw new Error(`Payload too short (wanted byte ${this.offset - 1})`);
    return b;
  }

  value(name: string): MidiValue {
    return validateMidiValue(this.next(), name);
  }

  channel(name: string): MidiChannel {
    return validateChannel(this.next(), name);
  }
}

/** Writes consecutive bytes into a payload, starting at `offset`. */
export class Writer {
  constructor(
    public bytes: Uint8Array,
    public offset = 0
  ) {}

  put(...values: number[]): void {
    for (const v of values) {
      // A Uint8Array would silently wrap (300 → 44); SysEx data bytes must be 0-127.
      if (!Number.isInteger(v) || v < 0 || v > 127) {
        throw new Error(`Byte ${this.offset} out of range: ${v}`);
      }
      this.bytes[this.offset++] = v;
    }
  }
}

export const readKeys = (r: Reader): KeysConfig => ({
  baseNote: r.value("keys.baseNote"),
  octave: r.next(),
  channel: r.channel("keys.channel"),
  velocityCurve: r.next(),
});

export const writeKeys = (w: Writer, k: KeysConfig) => w.put(k.baseNote, k.octave, k.channel, k.velocityCurve);

export const readPitchWheel = (r: Reader): PitchWheelConfig => ({ channel: r.channel("pitchWheel.channel") });

export const writePitchWheel = (w: Writer, p: PitchWheelConfig) => w.put(p.channel);

export const readModWheel = (r: Reader): ModWheelConfig => ({
  channel: r.channel("modWheel.channel"),
  cc: r.value("modWheel.cc"),
  min: r.value("modWheel.min"),
  max: r.value("modWheel.max"),
});

export const writeModWheel = (w: Writer, m: ModWheelConfig) => w.put(m.channel, m.cc, m.min, m.max);

export const readSustain = (r: Reader): SustainConfig => ({
  cc: r.value("sustain.cc"),
  min: r.value("sustain.min"),
  max: r.value("sustain.max"),
  channel: r.channel("sustain.channel"),
});

export const writeSustain = (w: Writer, s: SustainConfig) => w.put(s.cc, s.min, s.max, s.channel);

export function readKnobs(r: Reader, count: number): KnobConfig[] {
  return Array.from({ length: count }, (_, i) => ({
    mode: parseMode(KNOB_MODES, r.next(), "knob"),
    cc: r.value(`knob${i + 1}.cc`),
    min: r.value(`knob${i + 1}.min`),
    max: r.value(`knob${i + 1}.max`),
    channel: r.channel(`knob${i + 1}.channel`),
  }));
}

export function writeKnobs(w: Writer, knobs: KnobConfig[]): void {
  for (const k of knobs) w.put(encodeMode(KNOB_MODES, k.mode, "knob"), k.cc, k.min, k.max, k.channel);
}

export function readPads(r: Reader, count: number): PadConfig[] {
  return Array.from({ length: count }, (_, i) => ({
    mode: parseMode(PAD_MODES, r.next(), "pad"),
    noteOrCC: r.value(`pad${i + 1}.noteOrCC`),
    fixedOrMin: r.value(`pad${i + 1}.fixedOrMin`),
    velocityOrMax: r.value(`pad${i + 1}.velocityOrMax`),
    channel: r.channel(`pad${i + 1}.channel`),
  }));
}

export function writePads(w: Writer, pads: PadConfig[]): void {
  for (const p of pads) {
    w.put(encodeMode(PAD_MODES, p.mode, "pad"), p.noteOrCC, p.fixedOrMin, p.velocityOrMax, p.channel);
  }
}

export function readButtons(r: Reader, count: number): ButtonConfig[] {
  return Array.from({ length: count }, (_, i) => ({
    mode: parseMode(BUTTON_MODES, r.next(), "button"),
    cc: r.value(`button${i + 1}.cc`),
    on: r.value(`button${i + 1}.on`),
    off: r.value(`button${i + 1}.off`),
    channel: r.channel(`button${i + 1}.channel`),
  }));
}

export function writeButtons(w: Writer, buttons: ButtonConfig[]): void {
  for (const b of buttons) w.put(encodeMode(BUTTON_MODES, b.mode, "button"), b.cc, b.on, b.off, b.channel);
}

// ------------------------------------------------------------------ V49

export const V49_PAYLOAD_SIZE = 93;

export function parseV49Config(payload: Uint8Array): ControllerConfig {
  if (payload.length !== V49_PAYLOAD_SIZE) {
    throw new Error(`Expected ${V49_PAYLOAD_SIZE} bytes, got ${payload.length}`);
  }
  const r = new Reader(payload);
  return {
    keys: readKeys(r),
    pitchWheel: readPitchWheel(r),
    modWheel: readModWheel(r),
    sustain: readSustain(r),
    knobs: readKnobs(r, 4),
    pads: readPads(r, 8),
    buttons: readButtons(r, 4),
  };
}

export function encodeV49Config(config: ControllerConfig): Uint8Array {
  const w = new Writer(new Uint8Array(V49_PAYLOAD_SIZE));
  writeKeys(w, config.keys);
  writePitchWheel(w, config.pitchWheel);
  writeModWheel(w, config.modWheel);
  writeSustain(w, config.sustain);
  writeKnobs(w, config.knobs);
  writePads(w, config.pads);
  writeButtons(w, config.buttons);
  return w.bytes;
}
