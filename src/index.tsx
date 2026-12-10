/**
 * Main entry point for the Alesis V49 / VI49 browser editor.
 * Initializes MIDI, state, and UI.
 */

import { render, createRef } from "preact";
import { App, type SendProgress } from "./ui/app.tsx";
import { ControllerState } from "./model/state.ts";
import { parseV49Config, encodeV49Config } from "./model/config.ts";
import { encodeVI49Program, parseVI49Program, VI49_PROGRAM_SIZE } from "./model/vi49.ts";
import { defaultConfig } from "./model/program-file.ts";
import type { ModelInfo } from "./model/models.ts";
import { requestMidiAccess, discoverDevices, type MidiDevice } from "./midi/device.ts";
import {
  createQueryMessage,
  createSetMessage,
  isSysExMessage,
  isAlesisMessage,
  extractCommand,
  extractPayload,
} from "./midi/sysex.ts";
import { CMD_CONFIG_REPLY } from "./midi/protocol.ts";
import { createProgramWrites, sendPaced, readProgram } from "./midi/vi49-protocol.ts";
import type { MidiLogEntry } from "./ui/midi-log.tsx";
import type { DeviceEntry } from "./ui/device-selector.tsx";

const appState = new ControllerState();
let connection: MidiDevice | null = null;
const appRef = createRef<App>();

function addLogEntry(entry: MidiLogEntry): void {
  appRef.current?.addLogEntry(entry);
}

function logOut(output: MIDIOutput, data: Uint8Array): void {
  addLogEntry({ timestamp: Date.now(), direction: "out", type: "sysex", port: output.name || "Unknown", data });
}

function classifyMessage(data: Uint8Array): "sysex" | "note" | "cc" | "other" {
  if (data[0] === 0xf0) return "sysex";
  const status = data[0]! & 0xf0;
  if (status === 0x90 || status === 0x80) return "note";
  if (status === 0xb0) return "cc";
  return "other";
}

async function handleDiscover(model: ModelInfo): Promise<DeviceEntry[]> {
  const access = await requestMidiAccess();
  return discoverDevices(access, model).map((d) => ({
    name: d.name,
    inputId: d.input.id,
    outputId: d.output.id,
  }));
}

function handleDisconnect(): void {
  if (connection) {
    connection.input.onmidimessage = null;
    if (connection.activityInput) connection.activityInput.onmidimessage = null;
    connection = null;
  }
  appState.clear();
}

async function handleConnect(model: ModelInfo, device: DeviceEntry): Promise<void> {
  const access = await requestMidiAccess();
  const selected = discoverDevices(access, model).find(
    (d) => d.input.id === device.inputId && d.output.id === device.outputId
  );
  if (!selected) {
    throw new Error(`${device.name} is no longer available. Reconnect it and discover again.`);
  }

  handleDisconnect();
  connection = selected;

  const logIncoming = (port: MIDIInput) => (event: MIDIMessageEvent) => {
    const data = event.data;
    if (!data) return;
    addLogEntry({ timestamp: Date.now(), direction: "in", type: classifyMessage(data), port: port.name || "Unknown", data });
    return data;
  };

  // The playing port (VI49 "VI49 Out") only feeds the log and control highlighting.
  if (selected.activityInput) {
    selected.activityInput.onmidimessage = logIncoming(selected.activityInput);
  }

  const logSysexPort = logIncoming(selected.input);
  selected.input.onmidimessage = (event) => {
    const data = logSysexPort(event);
    // The V49 answers a config query with one reply. VI49 reads are handled by readProgram().
    if (!data || model.id !== "v49" || !isSysExMessage(data) || !isAlesisMessage(data)) return;
    if (extractCommand(data) === CMD_CONFIG_REPLY) {
      appState.setConfig(parseV49Config(extractPayload(data)));
    }
  };

  if (model.id === "v49") {
    const query = createQueryMessage();
    logOut(selected.output, query);
    selected.output.send(query);
  }
  // Models with slots are read by the app right after connecting (handleReadFromDevice).
}

/** Reads a slot (VI49) or re-queries the config (V49) into the editor. */
async function handleReadFromDevice(
  model: ModelInfo,
  slot: number,
  onProgress: (p: SendProgress) => void
): Promise<void> {
  if (!connection) {
    throw new Error("Not connected to a device");
  }
  if (model.id !== "vi49") {
    const query = createQueryMessage();
    logOut(connection.output, query);
    connection.output.send(query);
    return;
  }
  const program = await readProgram(connection.input, connection.output, slot, VI49_PROGRAM_SIZE, {
    onProgress: (sent, total) => onProgress({ sent, total }),
  });
  appState.setConfig(parseVI49Program(program));
}

function handleLoadDefault(model: ModelInfo): void {
  const config = defaultConfig(model.id);
  if (config) appState.setConfig(config);
}

async function handleSendToDevice(
  model: ModelInfo,
  slot: number,
  onProgress: (p: SendProgress) => void
): Promise<void> {
  if (!connection) {
    throw new Error("Not connected to a device");
  }
  if (!appState.config) {
    throw new Error("No configuration to send");
  }
  const { output } = connection;

  if (model.id === "vi49") {
    const writes = createProgramWrites(slot, encodeVI49Program(appState.config));
    logOut(output, writes[0]!);
    await sendPaced(output, writes, { onProgress: (sent, total) => onProgress({ sent, total }) });
    return;
  }

  const msg = createSetMessage(encodeV49Config(appState.config));
  logOut(output, msg);
  output.send(msg);
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element not found");
}

render(
  <App
    ref={appRef}
    state={appState}
    onDiscover={handleDiscover}
    onConnect={handleConnect}
    onDisconnect={handleDisconnect}
    onSendToDevice={handleSendToDevice}
    onReadFromDevice={handleReadFromDevice}
    onLoadDefault={handleLoadDefault}
  />,
  root
);
