/**
 * Supported keyboard models. Everything model-specific that the UI needs lives here.
 */

export type ModelId = "v49" | "vi49";

export interface ModelInfo {
  id: ModelId;
  name: string;
  /** Matches the model's MIDI port names. Whole word, so V49 never matches VI49 and vice versa. */
  portPattern: RegExp;
  /**
   * Some models expose a separate port for SysEx (the VI49 has "VI49" for playing and
   * "VI49 EDITOR" for the editor). When present, SysEx goes there and the other port is
   * only listened to for activity.
   */
  editorPortPattern?: RegExp;
  knobs: number;
  pads: number;
  /** Pads per row in the illustration. */
  padColumns: number;
  buttons: number;
  /** Number of program slots to choose from when sending; 0 = the device has a single config. */
  slots: number;
  /** Whether the current config can be read back from the device. */
  canRead: boolean;
}

export const MODELS: Record<ModelId, ModelInfo> = {
  v49: {
    id: "v49",
    name: "Alesis V49",
    portPattern: /\bV49\b/i,
    knobs: 4,
    pads: 8,
    padColumns: 4,
    buttons: 4,
    slots: 0,
    canRead: true,
  },
  vi49: {
    id: "vi49",
    name: "Alesis VI49",
    portPattern: /\bVI49\b/i,
    editorPortPattern: /\bVI49 EDITOR\b/i,
    knobs: 12,
    pads: 16,
    padColumns: 4,
    buttons: 36,
    slots: 24,
    canRead: true,
  },
};

export const MODEL_IDS = Object.keys(MODELS) as ModelId[];

export function isModelId(value: unknown): value is ModelId {
  return typeof value === "string" && value in MODELS;
}
