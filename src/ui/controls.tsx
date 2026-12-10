/**
 * Control editors for knobs, pads, and buttons.
 * Pure UI components - receive data and dispatch updates via callbacks.
 */

import type {
  KeysConfig,
  SustainConfig,
  PitchWheelConfig,
  ModWheelConfig,
  KnobConfig,
  PadConfig,
  ButtonConfig,
  MidiChannel,
  KnobMode,
  PadMode,
  ButtonMode,
} from "../model/config.ts";

interface KeysEditorProps {
  config: KeysConfig;
  active?: boolean;
  onUpdate: (updates: Partial<KeysConfig>) => void;
}

export function KeysEditor({ config, active, onUpdate }: KeysEditorProps) {
  return (
    <div
      class={`border rounded-lg p-3 transition-all ${
        active
          ? "border-amber-500 bg-amber-950 shadow-lg shadow-amber-500/50"
          : "border-gray-700 bg-gray-800 hover:border-gray-600"
      }`}
    >
      <h3 class="font-semibold mb-2 text-sm text-gray-200">Keybed</h3>

      <div class="space-y-2">
        <div>
          <label class="block text-xs text-gray-400 mb-1">Base Note</label>
          <input
            type="number"
            min="0"
            max="127"
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.baseNote}
            onChange={(e) => onUpdate({ baseNote: parseInt(e.currentTarget.value) })}
          />
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">Octave</label>
          <input
            type="number"
            min="-5"
            max="5"
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.octave}
            onChange={(e) => onUpdate({ octave: parseInt(e.currentTarget.value) })}
          />
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">Channel</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.channel}
            onChange={(e) => onUpdate({ channel: parseInt(e.currentTarget.value) as MidiChannel })}
          >
            {[...Array(16)].map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">Velocity Curve</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.velocityCurve}
            onChange={(e) => onUpdate({ velocityCurve: parseInt(e.currentTarget.value) })}
          >
            <option value="0">Curve 1 (Linear)</option>
            <option value="1">Curve 2 (Soft)</option>
            <option value="2">Curve 3 (Hard)</option>
            <option value="3">Curve 4 (Fixed)</option>
            <option value="4">Curve 5</option>
            <option value="5">Curve 6</option>
            <option value="6">Curve 7</option>
            <option value="7">Curve 8</option>
          </select>
        </div>
      </div>
    </div>
  );
}

interface KnobEditorProps {
  index: number;
  config: KnobConfig;
  active?: boolean;
  onUpdate: (index: number, updates: Partial<KnobConfig>) => void;
}

export function KnobEditor({ index, config, active, onUpdate }: KnobEditorProps) {
  return (
    <div
      id={`knob-${index}`}
      class={`border rounded-lg p-3 transition-all ${
        active
          ? "border-cyan-500 bg-cyan-950 shadow-lg shadow-cyan-500/50"
          : "border-gray-700 bg-gray-800 hover:border-gray-600"
      }`}
    >
      <h3 class="font-semibold mb-2 text-sm text-gray-200">Knob {index + 1}</h3>

      <div class="space-y-2">
        <div>
          <label class="block text-xs text-gray-400 mb-1">Mode</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.mode}
            onChange={(e) => onUpdate(index, { mode: e.currentTarget.value as KnobMode })}
          >
            <option value="cc">CC</option>
            <option value="aftertouch">Aftertouch</option>
          </select>
        </div>

        {config.mode === "cc" && (
          <div>
            <label class="block text-xs text-gray-400 mb-1">CC Number</label>
            <input
              type="number"
              min="0"
              max="127"
              class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={config.cc}
              onChange={(e) => onUpdate(index, { cc: parseInt(e.currentTarget.value) })}
            />
          </div>
        )}

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="block text-xs text-gray-400 mb-1">Min</label>
            <input
              type="number"
              min="0"
              max="127"
              class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={config.min}
              onChange={(e) => onUpdate(index, { min: parseInt(e.currentTarget.value) })}
            />
          </div>
          <div>
            <label class="block text-xs text-gray-400 mb-1">Max</label>
            <input
              type="number"
              min="0"
              max="127"
              class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={config.max}
              onChange={(e) => onUpdate(index, { max: parseInt(e.currentTarget.value) })}
            />
          </div>
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">Channel</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.channel}
            onChange={(e) =>
              onUpdate(index, { channel: parseInt(e.currentTarget.value) as MidiChannel })
            }
          >
            {[...Array(16)].map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

interface PadEditorProps {
  index: number;
  config: PadConfig;
  active?: boolean;
  onUpdate: (index: number, updates: Partial<PadConfig>) => void;
}

export function PadEditor({ index, config, active, onUpdate }: PadEditorProps) {
  return (
    <div
      id={`pad-${index}`}
      class={`border rounded-lg p-3 transition-all ${
        active
          ? "border-purple-500 bg-purple-950 shadow-lg shadow-purple-500/50"
          : "border-gray-700 bg-gray-800 hover:border-gray-600"
      }`}
    >
      <h3 class="font-semibold mb-2 text-sm text-gray-200">Pad {index + 1}</h3>

      <div class="space-y-2">
        <div>
          <label class="block text-xs text-gray-400 mb-1">Mode</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.mode}
            onChange={(e) => onUpdate(index, { mode: e.currentTarget.value as PadMode })}
          >
            <option value="note">Note</option>
            <option value="toggle_cc">Toggle CC</option>
            <option value="momentary_cc">Momentary CC</option>
          </select>
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">
            {config.mode === "note" ? "Note" : "CC"}
          </label>
          <input
            type="number"
            min="0"
            max="127"
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.noteOrCC}
            onChange={(e) => onUpdate(index, { noteOrCC: parseInt(e.currentTarget.value) })}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="block text-xs text-gray-400 mb-1">
              {config.mode === "note" ? "Fixed" : "Min"}
            </label>
            <input
              type="number"
              min="0"
              max="127"
              class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={config.fixedOrMin}
              onChange={(e) => onUpdate(index, { fixedOrMin: parseInt(e.currentTarget.value) })}
            />
          </div>
          <div>
            <label class="block text-xs text-gray-400 mb-1">
              {config.mode === "note" ? "Velocity" : "Max"}
            </label>
            <input
              type="number"
              min="0"
              max="127"
              class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={config.velocityOrMax}
              onChange={(e) =>
                onUpdate(index, { velocityOrMax: parseInt(e.currentTarget.value) })
              }
            />
          </div>
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">Channel</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.channel}
            onChange={(e) =>
              onUpdate(index, { channel: parseInt(e.currentTarget.value) as MidiChannel })
            }
          >
            {[...Array(16)].map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

interface ButtonEditorProps {
  index: number;
  config: ButtonConfig;
  active?: boolean;
  onUpdate: (index: number, updates: Partial<ButtonConfig>) => void;
}

export function ButtonEditor({ index, config, active, onUpdate }: ButtonEditorProps) {
  return (
    <div
      id={`button-${index}`}
      class={`border rounded-lg p-3 transition-all ${
        active
          ? "border-green-500 bg-green-950 shadow-lg shadow-green-500/50"
          : "border-gray-700 bg-gray-800 hover:border-gray-600"
      }`}
    >
      <h3 class="font-semibold mb-2 text-sm text-gray-200">Button {index + 1}</h3>

      <div class="space-y-2">
        <div>
          <label class="block text-xs text-gray-400 mb-1">Mode</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.mode}
            onChange={(e) => onUpdate(index, { mode: e.currentTarget.value as ButtonMode })}
          >
            <option value="toggle">Toggle</option>
            <option value="momentary">Momentary</option>
          </select>
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">CC Number</label>
          <input
            type="number"
            min="0"
            max="127"
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.cc}
            onChange={(e) => onUpdate(index, { cc: parseInt(e.currentTarget.value) })}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="block text-xs text-gray-400 mb-1">On Value</label>
            <input
              type="number"
              min="0"
              max="127"
              class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={config.on}
              onChange={(e) => onUpdate(index, { on: parseInt(e.currentTarget.value) })}
            />
          </div>
          <div>
            <label class="block text-xs text-gray-400 mb-1">Off Value</label>
            <input
              type="number"
              min="0"
              max="127"
              class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
              value={config.off}
              onChange={(e) => onUpdate(index, { off: parseInt(e.currentTarget.value) })}
            />
          </div>
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">Channel</label>
          <select
            class="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none"
            value={config.channel}
            onChange={(e) =>
              onUpdate(index, { channel: parseInt(e.currentTarget.value) as MidiChannel })
            }
          >
            {[...Array(16)].map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

interface SustainEditorProps {
  config: SustainConfig;
  active?: boolean;
  onUpdate: (updates: Partial<SustainConfig>) => void;
}

/**
 * Sustain pedal. The model's `min`/`max` hold the values sent when the pedal is pressed and
 * released (device order: cc, pressed, released, channel; default 127 / 0).
 */
export function SustainEditor({ config, active, onUpdate }: SustainEditorProps) {
  const input =
    "w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none";
  return (
    <div
      class={`border rounded-lg p-3 transition-all ${
        active
          ? "border-amber-500 bg-amber-950 shadow-lg shadow-amber-500/50"
          : "border-gray-700 bg-gray-800 hover:border-gray-600"
      }`}
    >
      <h3 class="font-semibold mb-2 text-sm text-gray-200">Sustain Pedal</h3>

      <div class="space-y-2">
        <div>
          <label class="block text-xs text-gray-400 mb-1">CC Number</label>
          <input
            type="number"
            min="0"
            max="127"
            class={input}
            value={config.cc}
            onChange={(e) => onUpdate({ cc: parseInt(e.currentTarget.value) })}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="block text-xs text-gray-400 mb-1">Pressed</label>
            <input
              type="number"
              min="0"
              max="127"
              class={input}
              value={config.min}
              onChange={(e) => onUpdate({ min: parseInt(e.currentTarget.value) })}
            />
          </div>
          <div>
            <label class="block text-xs text-gray-400 mb-1">Released</label>
            <input
              type="number"
              min="0"
              max="127"
              class={input}
              value={config.max}
              onChange={(e) => onUpdate({ max: parseInt(e.currentTarget.value) })}
            />
          </div>
        </div>

        <div>
          <label class="block text-xs text-gray-400 mb-1">Channel</label>
          <select
            class={input}
            value={config.channel}
            onChange={(e) => onUpdate({ channel: parseInt(e.currentTarget.value) as MidiChannel })}
          >
            {[...Array(16)].map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

const fieldClass =
  "w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-gray-200 focus:border-blue-500 focus:outline-none";

const cardClass = (active?: boolean) =>
  `border rounded-lg p-3 transition-all ${
    active ? "border-amber-500 bg-amber-950 shadow-lg shadow-amber-500/50" : "border-gray-700 bg-gray-800 hover:border-gray-600"
  }`;

function ChannelField({ value, onChange }: { value: MidiChannel; onChange: (channel: MidiChannel) => void }) {
  return (
    <div>
      <label class="block text-xs text-gray-400 mb-1">Channel</label>
      <select class={fieldClass} value={value} onChange={(e) => onChange(parseInt(e.currentTarget.value) as MidiChannel)}>
        {[...Array(16)].map((_, i) => (
          <option key={i} value={i}>
            {i + 1}
          </option>
        ))}
      </select>
    </div>
  );
}

interface PitchWheelEditorProps {
  config: PitchWheelConfig;
  active?: boolean;
  onUpdate: (updates: Partial<PitchWheelConfig>) => void;
}

/** Pitch wheel: always sends pitch bend, only the channel is configurable. */
export function PitchWheelEditor({ config, active, onUpdate }: PitchWheelEditorProps) {
  return (
    <div class={cardClass(active)}>
      <h3 class="font-semibold mb-2 text-sm text-gray-200">Pitch Wheel</h3>
      <div class="space-y-2">
        <p class="text-xs text-gray-500 w-28">Sends pitch bend.</p>
        <ChannelField value={config.channel} onChange={(channel) => onUpdate({ channel })} />
      </div>
    </div>
  );
}

interface ModWheelEditorProps {
  config: ModWheelConfig;
  active?: boolean;
  onUpdate: (updates: Partial<ModWheelConfig>) => void;
}

export function ModWheelEditor({ config, active, onUpdate }: ModWheelEditorProps) {
  return (
    <div class={cardClass(active)}>
      <h3 class="font-semibold mb-2 text-sm text-gray-200">Mod Wheel</h3>
      <div class="space-y-2">
        <div>
          <label class="block text-xs text-gray-400 mb-1">CC Number</label>
          <input
            type="number"
            min="0"
            max="127"
            class={fieldClass}
            value={config.cc}
            onChange={(e) => onUpdate({ cc: parseInt(e.currentTarget.value) })}
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="block text-xs text-gray-400 mb-1">Min</label>
            <input
              type="number"
              min="0"
              max="127"
              class={fieldClass}
              value={config.min}
              onChange={(e) => onUpdate({ min: parseInt(e.currentTarget.value) })}
            />
          </div>
          <div>
            <label class="block text-xs text-gray-400 mb-1">Max</label>
            <input
              type="number"
              min="0"
              max="127"
              class={fieldClass}
              value={config.max}
              onChange={(e) => onUpdate({ max: parseInt(e.currentTarget.value) })}
            />
          </div>
        </div>
        <ChannelField value={config.channel} onChange={(channel) => onUpdate({ channel })} />
      </div>
    </div>
  );
}
