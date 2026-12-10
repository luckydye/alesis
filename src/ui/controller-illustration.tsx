/**
 * Procedurally generated illustration of the selected controller (V49 or VI49).
 * Shows visual feedback for active controls.
 */

import type { ControllerConfig } from "../model/config.ts";
import type { ModelInfo } from "../model/models.ts";

interface ControllerIllustrationProps {
  model: ModelInfo;
  config: ControllerConfig | null;
  activeControl: { type: "knob" | "pad" | "button" | "keys" | "sustain" | "pitchwheel" | "modwheel"; index?: number } | null;
  onControlClick?: (type: "knob" | "pad" | "button" | "keys" | "sustain" | "pitchwheel" | "modwheel", index?: number) => void;
}

/**
 * Positions for each model. Knob, pad and button positions are relative to the top section
 * (which starts at y=40); wheels and keys are absolute.
 *
 * V49:  knobs, a 2×4 pad grid and a stack of 4 buttons in one row; wheels + keys below.
 * VI49: left column with the pitch/mod wheels and the 4×4 pads in front of them; to the right
 *       a row of 12 knobs over 3 rows of 12 buttons, with the keys underneath.
 */
const TOP = 40;

function computeLayout(model: ModelInfo) {
  const padRows = Math.ceil(model.pads / model.padColumns);

  if (model.knobs > 4) {
    const right = 210;
    const spacing = 54;
    const buttonRows = Math.ceil(model.buttons / 12);
    const buttonsY = 52;
    const pads = { x: 20, y: 80, columns: model.padColumns };
    const keys = { x: right, y: TOP + buttonsY + buttonRows * 16 + 20, keyWidth: (12 * spacing) / 28 };
    const bottom = Math.max(TOP + pads.y + padRows * 28, keys.y + 65);
    return {
      knobs: { x: right, y: 0, spacing },
      buttons: { x: right, y: buttonsY, columns: 12, colSpacing: spacing, rowSpacing: 16, width: spacing - 8 },
      pads,
      wheels: { x: 20, y: TOP },
      keys,
      height: bottom + 15,
    };
  }

  const keysY = TOP + Math.max(50, padRows * 28, model.buttons * 15) + 20;
  return {
    knobs: { x: 40, y: 0, spacing: 45 },
    buttons: { x: 420, y: 0, columns: 1, colSpacing: 0, rowSpacing: 15, width: 40 },
    pads: { x: 240, y: 0, columns: model.padColumns },
    wheels: { x: 20, y: keysY },
    keys: { x: 60, y: keysY, keyWidth: 28 },
    height: keysY + 80,
  };
}

export function ControllerIllustration({ model, config, activeControl, onControlClick }: ControllerIllustrationProps) {
  const layout = computeLayout(model);
  const range = (n: number) => [...Array(n).keys()];

  const isActive = (type: string, index: number) =>
    activeControl?.type === type && activeControl?.index === index;

  const handleClick = (type: "knob" | "pad" | "button" | "keys" | "sustain" | "pitchwheel" | "modwheel", index?: number) => {
    if (onControlClick) {
      onControlClick(type, index);
    }
  };

  return (
    <svg
      viewBox={`0 0 900 ${layout.height}`}
      class="w-full h-auto"
      style="filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.5))"
    >
      {/* Controller body */}
      <rect x="5" y="5" width="890" height={layout.height - 10} rx="8" fill="#1a1a1a" stroke="#333" stroke-width="2" />

      {/* Brand */}
      <text x="450" y="25" text-anchor="middle" fill="#4a5568" font-size="12" font-weight="bold" font-family="sans-serif">
        {model.name.toUpperCase()}
      </text>

      {/* Top section: Knobs, Pads, Buttons in a row */}
      <g transform={`translate(0, ${TOP})`}>
        {/* Knobs - left */}
        <g transform={`translate(${layout.knobs.x}, ${layout.knobs.y})`}>
          {range(model.knobs).map((i) => {
            const active = isActive("knob", i);
            return (
              <g
                key={i}
                transform={`translate(${i * layout.knobs.spacing}, 0)`}
                onClick={() => handleClick("knob", i)}
                class="cursor-pointer"
              >
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill={active ? "#06b6d4" : "#2d3748"}
                  stroke={active ? "#0891b2" : "#4a5568"}
                  stroke-width="2"
                  class="transition-all duration-300 hover:brightness-125"
                />
                <line
                  x1="18"
                  y1="18"
                  x2="18"
                  y2="7"
                  stroke={active ? "#fff" : "#718096"}
                  stroke-width="2"
                  stroke-linecap="round"
                />
                <text
                  x="18"
                  y="45"
                  text-anchor="middle"
                  fill={active ? "#0891b2" : "#718096"}
                  font-size="8"
                  font-family="monospace"
                >
                  K{i + 1}
                </text>
              </g>
            );
          })}
        </g>

        {/* Pads - grid, pad 1 top-left (VI49 default notes: top row 48-51, bottom row 36-39) */}
        <g transform={`translate(${layout.pads.x}, ${layout.pads.y})`}>
          {range(model.pads).map((i) => {
            const active = isActive("pad", i);
            const row = Math.floor(i / layout.pads.columns);
            const col = i % layout.pads.columns;
            return (
              <g
                key={i}
                transform={`translate(${col * 40}, ${row * 28})`}
                onClick={() => handleClick("pad", i)}
                class="cursor-pointer"
              >
                <rect
                  x="2"
                  y="2"
                  width="32"
                  height="22"
                  rx="2"
                  fill={active ? "#a855f7" : "#2d3748"}
                  stroke={active ? "#9333ea" : "#4a5568"}
                  stroke-width="2"
                  class="transition-all duration-300 hover:brightness-125"
                />
                <text
                  x="18"
                  y="16"
                  text-anchor="middle"
                  fill={active ? "#fff" : "#718096"}
                  font-size="10"
                  font-weight="bold"
                  font-family="monospace"
                >
                  {i + 1}
                </text>
              </g>
            );
          })}
        </g>

        {/* Buttons - vertical stack (V49) or grid under the knobs (VI49) */}
        <g transform={`translate(${layout.buttons.x}, ${layout.buttons.y})`}>
          {range(model.buttons).map((i) => {
            const active = isActive("button", i);
            const col = i % layout.buttons.columns;
            const row = Math.floor(i / layout.buttons.columns);
            return (
              <g
                key={i}
                transform={`translate(${col * layout.buttons.colSpacing}, ${row * layout.buttons.rowSpacing})`}
                onClick={() => handleClick("button", i)}
                class="cursor-pointer"
              >
                <rect
                  x="0"
                  y="0"
                  width={layout.buttons.width}
                  height="12"
                  rx="2"
                  fill={active ? "#22c55e" : "#2d3748"}
                  stroke={active ? "#16a34a" : "#4a5568"}
                  stroke-width="1.5"
                  class="transition-all duration-300 hover:brightness-125"
                />
                <text
                  x={layout.buttons.width / 2}
                  y="9"
                  text-anchor="middle"
                  fill={active ? "#fff" : "#718096"}
                  font-size="8"
                  font-family="monospace"
                >
                  B{i + 1}
                </text>
              </g>
            );
          })}
        </g>
      </g>

      {/* Bottom section: Wheels + Keyboard */}
      <g>
        {/* Pitch/Mod wheels */}
        <g transform={`translate(${layout.wheels.x}, ${layout.wheels.y})`}>
          {(["pitchwheel", "modwheel"] as const).map((type, i) => {
            const active = activeControl?.type === type;
            const x = i * 16;
            return (
              <g key={type} onClick={() => handleClick(type)} class="cursor-pointer">
                <rect
                  x={x}
                  y="10"
                  width="12"
                  height="55"
                  rx="2"
                  fill={active ? "#f59e0b" : "#2d3748"}
                  stroke={active ? "#d97706" : "#4a5568"}
                  stroke-width="1"
                  class="transition-all duration-300 hover:brightness-125"
                />
                <rect x={x + 1.5} y="30" width="9" height="12" rx="1" fill={active ? "#fff" : "#718096"} />
                <text x={x + 6} y="70" text-anchor="middle" fill={active ? "#d97706" : "#718096"} font-size="7">
                  {type === "pitchwheel" ? "PW" : "MW"}
                </text>
              </g>
            );
          })}
        </g>

        {/* Keyboard */}
        <g
          transform={`translate(${layout.keys.x}, ${layout.keys.y})`}
          onClick={() => handleClick("keys")}
          class="cursor-pointer"
        >
          {/* White keys (49 keys = 28 white keys approximately) */}
          {[...Array(28)].map((_, i) => {
            const active = activeControl?.type === "keys";
            return (
              <rect
                key={i}
                x={i * layout.keys.keyWidth}
                y="0"
                width={layout.keys.keyWidth - 1}
                height="65"
                rx="2"
                fill={active ? "#fbbf24" : "#e5e7eb"}
                stroke={active ? "#f59e0b" : "#9ca3af"}
                stroke-width="1"
                class="transition-all duration-300"
              />
            );
          })}
          {/* Black keys pattern */}
          {[...Array(28)].map((_, i) => {
            const octavePos = i % 7;
            if (octavePos === 2 || octavePos === 6) return null;
            const active = activeControl?.type === "keys";
            return (
              <rect
                key={i}
                x={i * layout.keys.keyWidth + layout.keys.keyWidth * 0.72}
                y="0"
                width={layout.keys.keyWidth * 0.5}
                height="38"
                rx="1"
                fill={active ? "#d97706" : "#1f2937"}
                stroke={active ? "#b45309" : "#111827"}
                stroke-width="1"
                class="transition-all duration-300"
              />
            );
          })}
        </g>
      </g>
    </svg>
  );
}
