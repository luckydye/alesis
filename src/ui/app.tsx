/**
 * Main application component.
 * Flow: pick a model → discover/connect a device of that model → edit → send.
 */

import { Component } from "preact";
import { ErrorBoundary } from "./error-boundary.tsx";
import { DeviceSelector, type DeviceEntry } from "./device-selector.tsx";
import { KeysEditor, SustainEditor, PitchWheelEditor, ModWheelEditor, KnobEditor, PadEditor, ButtonEditor } from "./controls.tsx";
import { MidiStatus } from "./midi-status.tsx";
import type { MidiLogEntry } from "./midi-log.tsx";
import { ControllerIllustration } from "./controller-illustration.tsx";
import type { ControllerConfig, MidiChannel } from "../model/config.ts";
import { type ControllerState, sharedChannel } from "../model/state.ts";
import { MODELS, MODEL_IDS, type ModelInfo } from "../model/models.ts";
import { serializeProgram, parseProgramFile } from "../model/program-file.ts";

export type SendProgress = { sent: number; total: number };
type Transfer = SendProgress & { kind: "send" | "read" };

interface AppProps {
  state: ControllerState;
  onDiscover: (model: ModelInfo) => Promise<DeviceEntry[]>;
  onConnect: (model: ModelInfo, device: DeviceEntry) => Promise<void>;
  onDisconnect: () => void;
  onSendToDevice: (model: ModelInfo, slot: number, onProgress: (p: SendProgress) => void) => Promise<void>;
  onReadFromDevice: (model: ModelInfo, slot: number, onProgress: (p: SendProgress) => void) => Promise<void>;
  onLoadDefault: (model: ModelInfo) => void;
}

type ControlType = "knob" | "pad" | "button" | "keys" | "sustain" | "pitchwheel" | "modwheel";

interface AppState {
  model: ModelInfo | null;
  connected: boolean;
  connectedDevice: string | null;
  devices: DeviceEntry[];
  discovering: boolean;
  config: ControllerConfig | null;
  slot: number;
  /** Whether the "all channels" control also moves the drum pads. */
  channelIncludesPads: boolean;
  transfer: Transfer | null;
  /** Where the program being edited came from, e.g. "slot 3" or a file name. */
  source: string | null;
  notice: { kind: "error" | "success"; text: string } | null;
  lastMidiMessage: MidiLogEntry | null;
  activeControl: { type: ControlType; index?: number } | null;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class App extends Component<AppProps, AppState> {
  override state: AppState = {
    model: null,
    connected: false,
    connectedDevice: null,
    devices: [],
    discovering: false,
    config: null,
    slot: 0,
    channelIncludesPads: true,
    transfer: null,
    source: null,
    notice: null,
    lastMidiMessage: null,
    activeControl: null,
  };

  unsubscribe: (() => void) | null = null;
  activeControlTimeout: number | null = null;
  fileInput: HTMLInputElement | null = null;

  override componentDidMount(): void {
    this.unsubscribe = this.props.state.subscribe((config) => {
      this.setState({ config });
    });

    if (this.props.state.config) {
      this.setState({ config: this.props.state.config });
    }
  }

  override componentWillUnmount(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
    if (this.activeControlTimeout) {
      clearTimeout(this.activeControlTimeout);
    }
  }

  showError = (err: unknown) => this.setState({ notice: { kind: "error", text: errorText(err) } });

  handleSelectModel = (model: ModelInfo) => {
    this.setState({ model, devices: [], slot: 0, notice: null }, () => this.handleDiscover());
  };

  handleChangeModel = () => {
    this.props.onDisconnect();
    this.setState({ model: null, connected: false, connectedDevice: null, devices: [], notice: null, transfer: null, source: null });
  };

  handleDiscover = async () => {
    const { model } = this.state;
    if (!model) return;
    this.setState({ discovering: true, notice: null });
    try {
      const devices = await this.props.onDiscover(model);
      this.setState({ devices });
    } catch (err) {
      this.showError(err);
    } finally {
      this.setState({ discovering: false });
    }
  };

  handleConnect = async (device: DeviceEntry) => {
    const { model } = this.state;
    if (!model) return;
    try {
      await this.props.onConnect(model, device);
      this.setState({ connected: true, connectedDevice: device.name, notice: null });
    } catch (err) {
      this.showError(err);
      return;
    }
    if (model.slots) {
      const ok = await this.handleRead();
      if (!ok) {
        this.props.onLoadDefault(model);
        this.setState({ source: "default program (reading failed)" });
      }
    }
  };

  /** Reads the selected slot into the editor. Returns whether it worked. */
  handleRead = async (): Promise<boolean> => {
    const { model, slot } = this.state;
    if (!model || this.state.transfer) return false;
    this.setState({ transfer: { kind: "read", sent: 0, total: 1 }, notice: null });
    try {
      await this.props.onReadFromDevice(model, slot, (p) => this.setState({ transfer: { kind: "read", ...p } }));
      this.setState({ source: model.slots ? `slot ${slot + 1}` : "keyboard" });
      return true;
    } catch (err) {
      this.showError(err);
      return false;
    } finally {
      this.setState({ transfer: null });
    }
  };

  handleSendToDevice = async () => {
    const { model, slot } = this.state;
    if (!model) return;
    if (this.state.transfer) return;
    this.setState({ transfer: { kind: "send", sent: 0, total: 1 }, notice: null });
    try {
      await this.props.onSendToDevice(model, slot, (p) => this.setState({ transfer: { kind: "send", ...p } }));
      const where = model.slots ? ` to slot ${slot + 1}` : "";
      this.setState({ notice: { kind: "success", text: `Sent${where}.` } });
    } catch (err) {
      this.showError(err);
    } finally {
      this.setState({ transfer: null });
    }
  };

  handleSave = () => {
    const { model, config, slot } = this.state;
    if (!model || !config) return;
    const blob = new Blob([serializeProgram(model.id, config)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = model.slots ? `${model.id}-slot-${slot + 1}.json` : `${model.id}-program.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  handleLoad = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ""; // allow loading the same file again
    const { model } = this.state;
    if (!file || !model) return;
    try {
      const config = parseProgramFile(await file.text(), model.id);
      this.props.state.setConfig(config);
      this.setState({ source: file.name, notice: { kind: "success", text: `Loaded ${file.name}. Send it to apply it to the keyboard.` } });
    } catch (err) {
      this.showError(err);
    }
  };

  handleAllChannels = (channel: MidiChannel) => {
    this.props.state.setAllChannels(channel, this.state.channelIncludesPads);
  };

  handleChannelIncludesPads = (include: boolean) => {
    this.setState({ channelIncludesPads: include });
    // Ticking the box while everything else shares a channel brings the pads along right away.
    const config = this.state.config;
    const shared = config && sharedChannel(config, false);
    if (include && shared !== null && shared !== undefined) {
      this.props.state.setAllChannels(shared, true);
    }
  };

  renderChannelBar(config: ControllerConfig) {
    const { channelIncludesPads } = this.state;
    const shared = sharedChannel(config, channelIncludesPads);
    return (
      <div class="flex flex-wrap items-center gap-4 bg-gray-900 border border-gray-800 rounded-lg px-4 py-3">
        <label class="flex items-center gap-2 text-sm text-gray-300">
          <span class="font-semibold">MIDI channel for all controls</span>
          <select
            class="bg-gray-950 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={shared ?? "mixed"}
            onChange={(e) => this.handleAllChannels(parseInt(e.currentTarget.value) as MidiChannel)}
          >
            {shared === null && (
              <option value="mixed" disabled>
                Mixed
              </option>
            )}
            {[...Array(16).keys()].map((i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <label class="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
          <input
            type="checkbox"
            checked={channelIncludesPads}
            onChange={(e) => this.handleChannelIncludesPads(e.currentTarget.checked)}
          />
          Include drum pads
        </label>
        <span class="text-xs text-gray-500">
          Keys, wheels, sustain, knobs and buttons{channelIncludesPads ? " and pads" : ""}. You can still change single controls below.
        </span>
      </div>
    );
  }

  addLogEntry = (entry: MidiLogEntry) => {
    this.setState({ lastMidiMessage: entry });

    if (entry.direction === "in" && entry.type === "cc" && this.state.config) {
      const cc = entry.data[1];

      const modWheel = this.state.config.modWheel;
      if (modWheel.cc === cc && modWheel.channel === (entry.data[0]! & 0x0f)) {
        this.setActiveControl("modwheel");
        return;
      }

      const sustain = this.state.config.sustain;
      if (sustain.cc === cc && sustain.channel === (entry.data[0]! & 0x0f)) {
        this.setActiveControl("sustain");
        return;
      }

      const knobIndex = this.state.config.knobs.findIndex((k) => k.mode === "cc" && k.cc === cc);
      if (knobIndex !== -1) {
        this.setActiveControl("knob", knobIndex);
        return;
      }

      const padIndex = this.state.config.pads.findIndex(
        (p) => (p.mode === "toggle_cc" || p.mode === "momentary_cc") && p.noteOrCC === cc
      );
      if (padIndex !== -1) {
        this.setActiveControl("pad", padIndex);
        return;
      }

      const buttonIndex = this.state.config.buttons.findIndex((b) => b.cc === cc);
      if (buttonIndex !== -1) {
        this.setActiveControl("button", buttonIndex);
        return;
      }
    }

    if (entry.direction === "in" && (entry.data[0]! & 0xf0) === 0xe0) {
      this.setActiveControl("pitchwheel");
      return;
    }

    if (entry.direction === "in" && entry.type === "note" && this.state.config) {
      const note = entry.data[1];
      const padIndex = this.state.config.pads.findIndex((p) => p.mode === "note" && p.noteOrCC === note);
      if (padIndex !== -1) {
        this.setActiveControl("pad", padIndex);
        return;
      }

      this.setActiveControl("keys");
    }
  };

  setActiveControl = (type: ControlType, index?: number) => {
    if (this.activeControlTimeout) {
      clearTimeout(this.activeControlTimeout);
    }

    this.setState({ activeControl: { type, index } });

    this.activeControlTimeout = window.setTimeout(() => {
      this.setState({ activeControl: null });
    }, 1000);
  };

  handleControlClick = (type: ControlType, index?: number) => {
    const elementId = index === undefined ? `${type}-editor` : `${type}-${index}`;
    const element = document.getElementById(elementId);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      this.setActiveControl(type, index);
    }
  };

  renderModelPicker() {
    return (
      <div class="flex-1 flex items-center justify-center">
        <div class="text-center max-w-2xl w-full px-6">
          <h2 class="text-2xl font-semibold text-gray-300 mb-2">Which keyboard do you have?</h2>
          <p class="text-gray-500 mb-8">The V49 and VI49 use different SysEx protocols.</p>
          <div class="grid grid-cols-2 gap-4">
            {MODEL_IDS.map((id) => {
              const m = MODELS[id];
              return (
                <button
                  key={id}
                  onClick={() => this.handleSelectModel(m)}
                  class="px-6 py-6 bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-blue-500 rounded-lg transition-colors text-left"
                >
                  <div class="font-semibold text-xl text-gray-100 mb-1">{m.name}</div>
                  <div class="text-sm text-gray-400">
                    {m.knobs} knobs · {m.pads} pads · {m.buttons} buttons
                  </div>
                  <div class="text-xs text-gray-500 mt-2">
                    {m.slots ? `${m.slots} program slots` : "Single configuration"}
                    {m.canRead ? " · read & write" : " · write-only"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  renderDiscovery(model: ModelInfo) {
    const { devices, discovering } = this.state;
    const changeModel = (
      <button onClick={this.handleChangeModel} class="text-gray-500 hover:text-gray-300 text-sm transition-colors">
        ← Choose another model
      </button>
    );

    return (
      <div class="flex-1 flex items-center justify-center">
        <div class="text-center max-w-md w-full px-6">
          {devices.length === 0 && !discovering && (
            <>
              <div class="mb-6">
                <svg class="w-24 h-24 mx-auto text-gray-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                </svg>
              </div>
              <h2 class="text-2xl font-semibold text-gray-300 mb-3">No {model.name} found</h2>
              <p class="text-gray-500 mb-6">Connect your {model.name} via USB, then search again.</p>
              <button
                onClick={this.handleDiscover}
                class="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-8 py-3 rounded-lg transition-colors text-lg mb-6"
              >
                Discover Devices
              </button>
              <div>{changeModel}</div>
            </>
          )}

          {discovering && (
            <>
              <div class="mb-6">
                <div class="animate-spin rounded-full h-24 w-24 border-b-4 border-blue-500 mx-auto"></div>
              </div>
              <h2 class="text-2xl font-semibold text-gray-300">Looking for {model.name}...</h2>
            </>
          )}

          {devices.length > 0 && !discovering && (
            <>
              <h2 class="text-2xl font-semibold text-gray-300 mb-6">Select {model.name}</h2>
              <div class="space-y-3 mb-6">
                {devices.map((device) => (
                  <button
                    key={device.inputId}
                    onClick={() => this.handleConnect(device)}
                    class="w-full px-6 py-4 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-lg transition-colors text-left flex items-center gap-4"
                  >
                    <div class="w-3 h-3 bg-blue-500 rounded-full flex-shrink-0"></div>
                    <span class="font-semibold text-lg">{device.name}</span>
                  </button>
                ))}
              </div>
              <div class="flex justify-center gap-6">
                <button onClick={this.handleDiscover} class="text-gray-500 hover:text-gray-300 text-sm transition-colors">
                  Refresh
                </button>
                {changeModel}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  renderToolbar(model: ModelInfo) {
    const { connected, connectedDevice, devices, discovering, slot, transfer } = this.state;
    const busy = transfer !== null;
    const progress = (verb: string) => (transfer && transfer.total > 1 ? `${verb} ${transfer.sent}/${transfer.total}` : `${verb}...`);
    const btn = "px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 text-sm rounded-lg transition-colors";

    return (
      <div class="flex items-center gap-3">
        <DeviceSelector
          connected={connected}
          connectedDevice={connectedDevice}
          devices={devices}
          discovering={discovering}
          onDiscover={this.handleDiscover}
          onConnect={this.handleConnect}
        />
        <button onClick={this.handleSave} class={btn} title="Save this program as a JSON file">
          Save
        </button>
        <button onClick={() => this.fileInput?.click()} class={btn} title="Load a program saved with Save">
          Load
        </button>
        <input
          type="file"
          accept="application/json,.json"
          class="hidden"
          ref={(el) => {
            this.fileInput = el;
          }}
          onChange={this.handleLoad}
        />
        {model.slots > 0 && (
          <label class="flex items-center gap-2 text-sm text-gray-400">
            Slot
            <select
              class="bg-gray-900 border border-gray-700 rounded px-2 py-2 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={slot}
              disabled={busy}
              onChange={(e) => this.setState({ slot: parseInt(e.currentTarget.value) })}
            >
              {[...Array(model.slots).keys()].map((i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
        {model.slots > 0 && (
          <button
            onClick={this.handleRead}
            disabled={busy}
            class={`${btn} disabled:opacity-50 min-w-32`}
            title="Replace the editor contents with the program stored in this slot"
          >
            {transfer?.kind === "read" ? progress("Reading") : `Read slot ${slot + 1}`}
          </button>
        )}
        <button
          onClick={this.handleSendToDevice}
          disabled={busy}
          class="px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-400 text-white font-semibold rounded-lg transition-colors min-w-40"
        >
          {transfer?.kind === "send"
            ? progress("Sending")
            : model.slots
              ? `Send to slot ${slot + 1}`
              : "Send to Device"}
        </button>
        <button onClick={this.handleChangeModel} disabled={busy} class="text-gray-500 hover:text-gray-300 text-sm">
          Change model
        </button>
      </div>
    );
  }

  render() {
    const { model, config, connected, lastMidiMessage, activeControl, notice } = this.state;
    const { state } = this.props;

    return (
      <ErrorBoundary>
        <div class="flex flex-col h-screen bg-gray-950 text-gray-100">
          <header class="bg-gray-900 border-b border-gray-800 px-6 py-4">
            <div class="flex items-center justify-between gap-4">
              <div>
                <h1 class="text-2xl font-bold text-gray-100">{model ? `${model.name} Editor` : "Alesis Editor"}</h1>
                <p class="text-sm text-gray-400">MIDI Configuration Tool</p>
              </div>
              {connected && model && this.renderToolbar(model)}
            </div>
          </header>

          {notice && (
            <div
              class={`px-6 py-2 text-sm flex justify-between ${
                notice.kind === "error" ? "bg-red-950 text-red-300" : "bg-green-950 text-green-300"
              }`}
            >
              <span>{notice.text}</span>
              <button onClick={() => this.setState({ notice: null })} class="opacity-70 hover:opacity-100">
                ✕
              </button>
            </div>
          )}

          {!model && this.renderModelPicker()}
          {model && !connected && this.renderDiscovery(model)}

          {connected && model && config && (
            <div class="flex-1 overflow-auto p-6 space-y-6">
              {this.state.source && (
                <p class="text-xs text-gray-500">
                  Editing: <span class="text-gray-300">{this.state.source}</span>
                  {model.slots > 0 && " · Send writes the whole program to the selected slot."}
                </p>
              )}

              {this.renderChannelBar(config)}

              <div class="flex justify-center">
                <div class="w-full max-w-5xl">
                  <ControllerIllustration
                    model={model}
                    config={config}
                    activeControl={activeControl}
                    onControlClick={this.handleControlClick}
                  />
                </div>
              </div>

              <div class="flex flex-wrap gap-6 items-start">
                <section class="flex-none">
                  <div class="flex items-center justify-between mb-3">
                    <h2 class="text-lg font-semibold text-gray-200 pr-6">Keybed</h2>
                    <span class="text-xs text-gray-500">49-Key Keybed</span>
                  </div>
                  <div id="keys-editor">
                    <KeysEditor
                      config={config.keys}
                      active={activeControl?.type === "keys"}
                      onUpdate={(updates) => state.updateKeys(updates)}
                    />
                  </div>
                </section>

                <section class="flex-none">
                  <div class="flex items-center justify-between mb-3">
                    <h2 class="text-lg font-semibold text-gray-200 pr-6">Wheels</h2>
                    <span class="text-xs text-gray-500">Pitch & Mod</span>
                  </div>
                  <div class="flex gap-4">
                    <div id="pitchwheel-editor">
                      <PitchWheelEditor
                        config={config.pitchWheel}
                        active={activeControl?.type === "pitchwheel"}
                        onUpdate={(updates) => state.updatePitchWheel(updates)}
                      />
                    </div>
                    <div id="modwheel-editor">
                      <ModWheelEditor
                        config={config.modWheel}
                        active={activeControl?.type === "modwheel"}
                        onUpdate={(updates) => state.updateModWheel(updates)}
                      />
                    </div>
                  </div>
                </section>

                <section class="flex-none">
                  <div class="flex items-center justify-between mb-3">
                    <h2 class="text-lg font-semibold text-gray-200 pr-6">Pedal</h2>
                    <span class="text-xs text-gray-500">Sustain input</span>
                  </div>
                  <div id="sustain-editor">
                    <SustainEditor
                      config={config.sustain}
                      active={activeControl?.type === "sustain"}
                      onUpdate={(updates) => state.updateSustain(updates)}
                    />
                  </div>
                </section>

                <section class="flex-1 min-w-0">
                  <div class="flex items-center justify-between mb-3">
                    <h2 class="text-lg font-semibold text-gray-200">Knobs</h2>
                    <span class="text-xs text-gray-500">{config.knobs.length} Rotary Knobs</span>
                  </div>
                  <div class="flex flex-wrap gap-4">
                    {config.knobs.map((knob, i) => (
                      <KnobEditor
                        key={i}
                        index={i}
                        config={knob}
                        active={activeControl?.type === "knob" && activeControl.index === i}
                        onUpdate={(idx, updates) => state.updateKnob(idx, updates)}
                      />
                    ))}
                  </div>
                </section>
              </div>

              <section>
                <div class="flex items-center justify-between mb-3">
                  <h2 class="text-lg font-semibold text-gray-200">Pads</h2>
                  <span class="text-xs text-gray-500">{config.pads.length} Velocity-Sensitive Pads</span>
                </div>
                <div class="flex flex-wrap gap-4">
                  {config.pads.map((pad, i) => (
                    <PadEditor
                      key={i}
                      index={i}
                      config={pad}
                      active={activeControl?.type === "pad" && activeControl.index === i}
                      onUpdate={(idx, updates) => state.updatePad(idx, updates)}
                    />
                  ))}
                </div>
              </section>

              <section>
                <div class="flex items-center justify-between mb-3">
                  <h2 class="text-lg font-semibold text-gray-200">Buttons</h2>
                  <span class="text-xs text-gray-500">{config.buttons.length} Function Buttons</span>
                </div>
                <div class="flex flex-wrap gap-4">
                  {config.buttons.map((button, i) => (
                    <ButtonEditor
                      key={i}
                      index={i}
                      config={button}
                      active={activeControl?.type === "button" && activeControl.index === i}
                      onUpdate={(idx, updates) => state.updateButton(idx, updates)}
                    />
                  ))}
                </div>
              </section>
            </div>
          )}

          {connected && !config && (
            <div class="flex-1 flex items-center justify-center">
              <div class="text-center">
                <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
                <p class="text-gray-400">Loading configuration...</p>
              </div>
            </div>
          )}

          {connected && <MidiStatus lastEntry={lastMidiMessage} />}
        </div>
      </ErrorBoundary>
    );
  }
}
