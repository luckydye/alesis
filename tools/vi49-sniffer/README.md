# VI49 SysEx sniffer

A dummy MIDI device that stands in for the VI49. Its job is to reverse-engineer the SysEx messages the official Alesis VI49 Editor sends. It creates virtual CoreMIDI ports named `VI49`, logs everything the editor sends, and answers the editor's handshake so it keeps talking.

A browser can't create virtual MIDI ports, so this is a native Python tool (`mido` + `python-rtmidi`, run through `uv`). The final editor itself stays in the browser.

## Capture workflow

1. **Unplug the real VI49.** Otherwise there are two ports named `VI49`.
2. `task sniff` (or `task sniff -- --session knobs`)
3. Open **Alesis VI49 Editor** and select the `VI49` port.
4. In the terminal, type what you're about to change and press Enter, e.g. `knob1 cc 20->21`.
5. Change **one** parameter in the editor and send it to the device.
6. Repeat 4–5. Ctrl-C when done.
7. `task sniff:diff -- captures/<session>.jsonl` prints, for each send, your label and the payload byte offsets that changed.

Tips:
- Change one thing at a time. Use distinctive values (CC 21 → 99) so the changed byte is easy to spot.
- `--full` on `diff` hex-dumps the baseline payload.
- If the editor never sends, see what it *did* send in the log. An unknown command is shown in bold.

## Reading and backing up slots (`read`)

The VI49 shows up as two MIDI ports: **`VI49`** (playing: notes/CCs) and **`VI49 EDITOR`** (SysEx). Only the EDITOR port answers SysEx, so `read`, `dump` and `monitor` default to it.

```shell
task sniff:read                     # all 24 slots → captures/backup/vi49-slot-NN.json
task sniff:read -- --slot 1,5       # just slots 1 and 5
```

The files load in the web app with *Load*. Reads are non-destructive. They use the editor's own request:

```
request: F0 00 00 0E 00 3F 65 00 03 <slot> <addrHi> <addrLo> F7   → VI49 EDITOR In
reply:   F0 00 00 0E 00 3F 66 00 03 <addrHi> <addrLo> <value> F7  ← VI49 EDITOR Out
```

The reply doesn't echo the slot, so replies are matched by address. The keyboard answered all 385 reads even at 2 ms pacing.

## Listening next to the real keyboard (`monitor`)

`task sniff:monitor` opens the real VI49's MIDI output **listen-only**: it creates no ports and sends nothing. The official editor keeps talking to the keyboard directly, and you see everything the keyboard sends back (e.g. its reply when the editor reads a program). Labels work the same as in `listen`. Add `-- --sysex-only` to skip notes and CCs from playing. Captures are saved as `captures/<session>-monitor.jsonl`; diff them with `--direction dev`.

What the *editor* sends to the keyboard can't be seen this way: macOS doesn't let one app see another app's output. Get that from a `listen` session with the dummy, or with the spy driver of [MIDI Monitor](https://www.snoize.com/midimonitor/) (*Spy on output to destinations*).

## Handshake replies

- **Identity Request** (`F0 7E .. 06 01 F7`): answered with an Alesis identity reply. Family/model default to `00 00`. Override with `--family/--model/--version`, or use `--reply-file`.
- **Config query** (cmd `62`): answered with cmd `63` plus the last payload the editor sent. If the editor hasn't sent anything yet, the dummy uses the reply from `--reply-file`.

If the editor needs a realistic first reply before it will do anything, capture one from the real keyboard (plug it in briefly):

```shell
task sniff:dump                       # writes captures/vi49-dump.syx
task sniff -- --reply-file captures/vi49-dump.syx
```

`dump` defaults to the V49 framing (`--header "00 42" --len-bytes "00 5D"`). If you get no reply, try other values.

## Frame layout (from the V49 code)

```
F0 | 00 00 0E | hh hh  | cmd | LL LL      | payload | F7
   | Alesis   | header | 61 set / 62 query / 63 reply | 14-bit length (V49: 00 5D = 93)
```

## VI49 findings (capture `20261210-120234`)

The VI49 does **not** use the V49 framing. The editor sends a program as 385 single-parameter writes, about 9 ms apart, with no query and no handshake:

```
F0 00 00 0E | 00 3F  | 64  | 00 04  | slot addrHi addrLo value | F7
            | header | cmd | len=4  | slot 0-based, addr 14-bit (0x000-0x180)
```

Program layout. The block structure matches the V49 field order; the meaning of each field still needs to be confirmed with single-change captures:

| Addr | Size | Guess |
|------|------|-------|
| 0x000 | 16 | probably the preset name, 16 ASCII chars (factory: `000000000000000` + `0`-`9`/`A`-`N` per slot) |
| 0x010 | 4 | keys: base note, octave, **channel** (confirmed it changes), velocity curve |
| 0x014 | 26 | unknown: two more `0C 03 00 04` groups (zones?), `31`, CCs 116-119/115/114 (transport?) |
| 0x02E | 1 | pitch wheel channel |
| 0x02F | 4 | mod wheel: channel, cc (01), min, max |
| 0x033 | 4 | sustain: cc (40), 7F, 00, channel |
| 0x037 | 60 | 12 knobs × (mode, cc, min, max, channel), CC 20-31 |
| 0x073 | 80 | 16 pads × (mode, note, fixed, velocity, channel), notes 36-51 in a 4×4 grid |
| 0x0C3 | 180 | 36 buttons × (mode, cc, on, off, channel), CC 48-59 / 64-75 / 80-91 |
| 0x177 | 10 | all `01`: unknown |

Channels are 0-based. Slot 1 → slot 2 only changed the channel of keys, pitch, mod, sustain and buttons 1-8 (0 → 1).
