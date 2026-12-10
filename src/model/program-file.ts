/**
 * Per-model codecs and JSON save/load of programs.
 *
 * A loaded file is validated by round-tripping it through the model's device codec, so anything
 * that would produce an invalid SysEx message is rejected at load time, not at send time.
 */

import { type ControllerConfig, parseV49Config, encodeV49Config } from "./config.ts";
import { parseVI49Program, encodeVI49Program, defaultVI49Config } from "./vi49.ts";
import { MODELS, isModelId, type ModelId } from "./models.ts";

const FILE_FORMAT = "alesis-editor-program";
const FILE_VERSION = 1;

interface ProgramFile {
  format: typeof FILE_FORMAT;
  version: number;
  model: ModelId;
  config: ControllerConfig;
}

/** Encodes to the device image and parses it back: validates every field and drops unknown keys. */
export function normalizeConfig(model: ModelId, config: ControllerConfig): ControllerConfig {
  if (model === "vi49") return parseVI49Program(encodeVI49Program(config));
  return parseV49Config(encodeV49Config(config));
}

/** Starting point when the device can't be read. Null for models that are read on connect. */
export function defaultConfig(model: ModelId): ControllerConfig | null {
  return model === "vi49" ? defaultVI49Config() : null;
}

export function serializeProgram(model: ModelId, config: ControllerConfig): string {
  const file: ProgramFile = { format: FILE_FORMAT, version: FILE_VERSION, model, config };
  return JSON.stringify(file, null, 2);
}

export function parseProgramFile(text: string, expectedModel: ModelId): ControllerConfig {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Not a JSON file");
  }

  const file = data as Partial<ProgramFile>;
  if (file?.format !== FILE_FORMAT) throw new Error("Not a program file saved by this editor");
  if (file.version !== FILE_VERSION) throw new Error(`Unsupported file version ${file.version}`);
  if (!isModelId(file.model)) throw new Error(`Unknown model "${String(file.model)}"`);
  if (file.model !== expectedModel) {
    throw new Error(`This program is for the ${MODELS[file.model].name}, not the ${MODELS[expectedModel].name}`);
  }
  if (!file.config || typeof file.config !== "object") throw new Error("File has no config");

  const raw = file.config.raw;
  if (raw !== undefined && (!Array.isArray(raw) || raw.some((b) => !Number.isInteger(b) || b < 0 || b > 127))) {
    throw new Error("File has an invalid raw program image");
  }

  try {
    // Raw-only files (e.g. slot backups from `task sniff:read`) carry just the device image.
    if (expectedModel === "vi49" && raw !== undefined && !("keys" in file.config)) {
      return parseVI49Program(raw);
    }
    return normalizeConfig(expectedModel, file.config);
  } catch (err) {
    throw new Error(`Invalid program: ${err instanceof Error ? err.message : String(err)}`);
  }
}
