/**
 * Application state management for the controller configuration (any model).
 *
 * Usage:
 *   const state = new ControllerState();
 *
 *   // Subscribe to changes
 *   const unsubscribe = state.subscribe((config) => {
 *     console.log("Config updated:", config);
 *   });
 *
 *   // Set initial config from device
 *   state.setConfig(parsedConfig);
 *
 *   // Update individual controls
 *   state.updateKnob(0, { cc: 42, channel: 4 });
 *   state.updatePad(2, { mode: "toggle_cc", noteOrCC: 20 });
 *
 *   // Clean up
 *   unsubscribe();
 */

import type {
  ControllerConfig,
  KnobConfig,
  PadConfig,
  ButtonConfig,
  KeysConfig,
  PitchWheelConfig,
  ModWheelConfig,
  SustainConfig,
  MidiChannel,
} from "./config.ts";

/**
 * The channel shared by every control (pads only when `includePads`), or null when they differ.
 */
export function sharedChannel(config: ControllerConfig, includePads: boolean): MidiChannel | null {
  const channels = [
    config.keys.channel,
    config.pitchWheel.channel,
    config.modWheel.channel,
    config.sustain.channel,
    ...config.knobs.map((k) => k.channel),
    ...config.buttons.map((b) => b.channel),
    ...(includePads ? config.pads.map((p) => p.channel) : []),
  ];
  return channels.every((c) => c === channels[0]) ? channels[0]! : null;
}

export type StateListener = (config: ControllerConfig | null) => void;

export class ControllerState {
  config: ControllerConfig | null = null;
  listeners = new Set<StateListener>();

  setConfig(config: ControllerConfig): void {
    this.config = config;
    this.notifyListeners();
  }

  clear(): void {
    this.config = null;
    this.notifyListeners();
  }

  updateKeys(updates: Partial<KeysConfig>): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    this.config.keys = { ...this.config.keys, ...updates };
    this.notifyListeners();
  }

  updatePitchWheel(updates: Partial<PitchWheelConfig>): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    this.config.pitchWheel = { ...this.config.pitchWheel, ...updates };
    this.notifyListeners();
  }

  updateModWheel(updates: Partial<ModWheelConfig>): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    this.config.modWheel = { ...this.config.modWheel, ...updates };
    this.notifyListeners();
  }

  updateSustain(updates: Partial<SustainConfig>): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    this.config.sustain = { ...this.config.sustain, ...updates };
    this.notifyListeners();
  }

  updateKnob(index: number, updates: Partial<KnobConfig>): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    if (index < 0 || index >= this.config.knobs.length) {
      throw new Error(`Knob index out of range: ${index}`);
    }
    this.config.knobs[index] = { ...this.config.knobs[index]!, ...updates };
    this.notifyListeners();
  }

  updatePad(index: number, updates: Partial<PadConfig>): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    if (index < 0 || index >= this.config.pads.length) {
      throw new Error(`Pad index out of range: ${index}`);
    }
    this.config.pads[index] = { ...this.config.pads[index]!, ...updates };
    this.notifyListeners();
  }

  updateButton(index: number, updates: Partial<ButtonConfig>): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    if (index < 0 || index >= this.config.buttons.length) {
      throw new Error(`Button index out of range: ${index}`);
    }
    this.config.buttons[index] = { ...this.config.buttons[index]!, ...updates };
    this.notifyListeners();
  }

  /** Puts the keys, wheels, sustain, knobs and buttons (and optionally the pads) on one channel. */
  setAllChannels(channel: MidiChannel, includePads: boolean): void {
    if (!this.config) {
      throw new Error("Config not initialized");
    }
    const c = this.config;
    c.keys = { ...c.keys, channel };
    c.pitchWheel = { ...c.pitchWheel, channel };
    c.modWheel = { ...c.modWheel, channel };
    c.sustain = { ...c.sustain, channel };
    c.knobs = c.knobs.map((k) => ({ ...k, channel }));
    c.buttons = c.buttons.map((b) => ({ ...b, channel }));
    if (includePads) {
      c.pads = c.pads.map((p) => ({ ...p, channel }));
    }
    this.notifyListeners();
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notifyListeners(): void {
    for (const listener of this.listeners) {
      listener(this.config);
    }
  }
}
