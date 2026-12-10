/**
 * MIDI device enumeration for the supported Alesis models.
 *
 * Usage:
 *   const access = await requestMidiAccess();
 *   const devices = discoverDevices(access, MODELS.vi49);
 *   devices[0].output.send(message);
 */

import type { ModelInfo } from "../model/models.ts";

export async function requestMidiAccess(): Promise<MIDIAccess> {
  if (!navigator.requestMIDIAccess) {
    throw new Error("Web MIDI API not supported in this browser. Use Chrome, Edge, or Brave.");
  }

  return await navigator.requestMIDIAccess({ sysex: true });
}

export interface MidiDevice {
  name: string;
  /** SysEx in/out (the EDITOR port on models that have one). */
  input: MIDIInput;
  output: MIDIOutput;
  /** The playing port's input, on models with a separate editor port: notes/CCs for highlighting. */
  activityInput?: MIDIInput;
}

/**
 * Reduces a port name to the device name, so a device's input and output pair up:
 *   "VI49 In" / "VI49 Out"          → "VI49"   (Linux/some macOS drivers)
 *   "MIDIIN2 (VI49)" / "MIDIOUT2 (VI49)" → "VI49" (Windows extra ports)
 *   "VI49"                           → "VI49"   (macOS)
 */
export function normalizePortName(name: string): string {
  return name
    .replace(/^MIDI(IN|OUT)\d*\s*\((.*)\)$/i, "$2")
    .replace(/\s+(In|Out|Input|Output)(\s+\d+)?$/i, "")
    .replace(/^\d+-\s*/, "") // Windows "2- VI49"
    .trim();
}

export function discoverDevices(access: MIDIAccess, model: ModelInfo): MidiDevice[] {
  const matches = (port: MIDIPort) => port.state !== "disconnected" && model.portPattern.test(port.name ?? "");
  const inputs = [...access.inputs.values()].filter(matches);
  const outputs = [...access.outputs.values()].filter(matches);

  const devices: MidiDevice[] = [];
  const unpairedOutputs = new Set(outputs);

  for (const input of inputs) {
    const base = normalizePortName(input.name ?? "");
    const output = [...unpairedOutputs].find((o) => normalizePortName(o.name ?? "") === base);
    if (output) {
      unpairedOutputs.delete(output);
      devices.push({ name: base, input, output });
    }
  }

  // Exactly one port each way left over with names that don't normalize the same: still one device.
  const unpairedInputs = inputs.filter((i) => !devices.some((d) => d.input === i));
  if (unpairedInputs.length === 1 && unpairedOutputs.size === 1) {
    const input = unpairedInputs[0]!;
    devices.push({ name: normalizePortName(input.name ?? model.name), input, output: [...unpairedOutputs][0]! });
  }

  return preferEditorPorts(devices, model);
}

/**
 * On models with an editor port, list one entry per keyboard: its editor port pair, with the
 * playing port attached as `activityInput`. If no editor port is visible (e.g. Windows names
 * the second port "MIDIIN2 (VI49)", or the sniffer's dummy only has "VI49"), list everything.
 */
function preferEditorPorts(devices: MidiDevice[], model: ModelInfo): MidiDevice[] {
  const pattern = model.editorPortPattern;
  if (!pattern) return devices;
  const editors = devices.filter((d) => pattern.test(d.name));
  if (editors.length === 0) return devices;

  return editors.map((editor) => {
    const playingName = editor.name.replace(/\s*EDITOR\b/i, "").trim();
    const playing = devices.find((d) => d !== editor && d.name === playingName);
    return { ...editor, name: playingName || editor.name, activityInput: playing?.input };
  });
}
