# /// script
# requires-python = ">=3.10"
# dependencies = ["mido>=1.3", "python-rtmidi>=1.5"]
# ///
"""
VI49 SysEx sniffer: a dummy MIDI device for reverse-engineering the Alesis VI49 Editor.

  listen  Create virtual "VI49" ports, log everything the editor sends, auto-reply to handshakes.
  dump    Query a real (plugged-in) VI49 and save its identity + config replies.
  diff    Show which payload bytes changed between consecutive config sends in a capture.

Frame layout (from the V49 protocol in src/midi/protocol.ts):
  F0 | 00 00 0E (Alesis) | hh hh (model header) | cmd | LL LL | payload... | F7
  cmd: 61 = set, 62 = query, 63 = reply
  LL LL looks like the payload length as a 14-bit value (V49: 00 5D = 93 bytes).
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

import mido

HERE = Path(__file__).resolve().parent
CAPTURES = HERE / "captures"

ALESIS_ID = (0x00, 0x00, 0x0E)
CMD_SET, CMD_QUERY, CMD_REPLY = 0x61, 0x62, 0x63
IDENTITY_REQUEST = (0x7E, None, 0x06, 0x01)  # None = any device id

BOLD, DIM, CYAN, YELLOW, GREEN, RESET = "\033[1m", "\033[2m", "\033[36m", "\033[33m", "\033[32m", "\033[0m"


# ---------------------------------------------------------------- frame helpers

def hexs(data: bytes | list[int]) -> str:
    return " ".join(f"{b:02X}" for b in data)


def parse_hex(s: str) -> list[int]:
    return [int(x, 16) for x in s.replace(",", " ").split()]


def full_sysex(msg: mido.Message) -> list[int]:
    """mido strips F0/F7 from sysex data; put them back."""
    return [0xF0, *msg.data, 0xF7]


def decode(data: list[int]) -> dict | None:
    """Decode an Alesis frame. Returns None for anything else."""
    if len(data) < 10 or data[0] != 0xF0 or tuple(data[1:4]) != ALESIS_ID:
        return None
    payload = data[9:-1]
    declared = (data[7] << 7) | data[8]
    return {
        "header": data[4:6],
        "cmd": data[6],
        "len_bytes": data[7:9],
        "declared_len": declared,
        "payload": payload,
    }


def describe(data: list[int]) -> str:
    if data[:1] != [0xF0]:
        return mido.Message.from_bytes(data).type if data else "?"
    if len(data) >= 5 and data[1] == 0x7E and data[3:5] == [0x06, 0x01]:
        return "Universal Identity Request"
    if len(data) >= 5 and data[1] == 0x7E and data[3:5] == [0x06, 0x02]:
        return "Universal Identity Reply"
    f = decode(data)
    if not f:
        return f"{BOLD}unknown sysex{RESET}"
    name = {CMD_SET: "SET", CMD_QUERY: "QUERY", CMD_REPLY: "REPLY", 0x64: "PARAM WRITE"}.get(f["cmd"], f"{BOLD}CMD {f['cmd']:02X} (new!){RESET}")
    mismatch = "" if not f["payload"] or f["declared_len"] == len(f["payload"]) else f" {YELLOW}(len field {f['declared_len']}){RESET}"
    return f"Alesis hdr {hexs(f['header'])} {name} payload={len(f['payload'])}{mismatch}"


def build_frame(header: list[int], cmd: int, payload: list[int]) -> list[int]:
    n = len(payload)
    return [0xF0, *ALESIS_ID, *header, cmd, (n >> 7) & 0x7F, n & 0x7F, *payload, 0xF7]


def split_syx(raw: bytes) -> list[list[int]]:
    msgs, cur = [], []
    for b in raw:
        if b == 0xF0:
            cur = [b]
        elif cur:
            cur.append(b)
            if b == 0xF7:
                msgs.append(cur)
                cur = []
    return msgs


# ---------------------------------------------------------------- listen

class Session:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.Lock()
        self.fh = path.open("a", buffering=1)

    def log(self, kind: str, data: list[int] | None = None, text: str | None = None):
        entry = {"t": time.time(), "kind": kind}
        if data is not None:
            entry["hex"] = hexs(data)
        if text is not None:
            entry["text"] = text
        with self.lock:
            self.fh.write(json.dumps(entry) + "\n")
            stamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
            if kind == "note":
                print(f"{DIM}{stamp}{RESET} {GREEN}# {text}{RESET}", flush=True)
            elif kind == "info":
                print(f"{DIM}{stamp} {text}{RESET}", flush=True)
            else:
                arrow = {"in": f"{CYAN}editor →{RESET}", "out": f"{YELLOW}→ editor{RESET}"}.get(kind, f"{YELLOW}keyboard →{RESET}")
                print(f"{DIM}{stamp}{RESET} {arrow} {describe(data)}\n         {DIM}{hexs(data)}{RESET}", flush=True)


def cmd_listen(args):
    CAPTURES.mkdir(exist_ok=True)
    path = CAPTURES / f"{args.session or datetime.now().strftime('%Y%m%d-%H%M%S')}.jsonl"
    sess = Session(path)

    reply_file: list[list[int]] = split_syx(Path(args.reply_file).read_bytes()) if args.reply_file else []
    file_reply = next((m for m in reply_file if (d := decode(m)) and d["cmd"] == CMD_REPLY), None)
    file_ident = next((m for m in reply_file if m[1:2] == [0x7E] and m[3:5] == [0x06, 0x02]), None)
    last_set: dict = {}

    out = mido.open_output(args.name, virtual=True)

    def send(data: list[int]):
        out.send(mido.Message("sysex", data=data[1:-1]))
        sess.log("out", data)

    def on_message(msg: mido.Message):
        if msg.type == "clock" or msg.type == "active_sensing":
            return
        data = full_sysex(msg) if msg.type == "sysex" else list(msg.bytes())
        sess.log("in", data)
        if msg.type != "sysex" or args.no_reply:
            return

        # Universal identity request: F0 7E <dev> 06 01 F7
        if len(data) >= 6 and data[1] == 0x7E and data[3:5] == [0x06, 0x01]:
            if file_ident:
                send(file_ident)
            else:
                send([0xF0, 0x7E, data[2], 0x06, 0x02, *ALESIS_ID,
                      *parse_hex(args.family), *parse_hex(args.model), *parse_hex(args.version), 0xF7])
            return

        f = decode(data)
        if not f:
            return
        if f["cmd"] == CMD_SET:
            last_set["header"], last_set["payload"] = f["header"], f["payload"]
        elif f["cmd"] == CMD_QUERY:
            if last_set:
                send(build_frame(last_set["header"], CMD_REPLY, last_set["payload"]))
            elif file_reply:
                send(file_reply)
            else:
                sess.log("info", text="query received but no reply available (use --reply-file or send from the editor first)")

    inp = mido.open_input(args.name, virtual=True, callback=on_message)

    print(f"{BOLD}Virtual device '{args.name}' is up.{RESET} Logging to {path}")
    print("Open the VI49 Editor and select this port. Type a label + Enter to mark a change; Ctrl-C to stop.\n")
    sess.log("info", text=f"session start (port name '{args.name}')")
    try:
        for line in sys.stdin:
            if line.strip():
                sess.log("note", text=line.strip())
    except KeyboardInterrupt:
        pass
    finally:
        inp.close()
        out.close()
        print(f"\nSaved {path}")


# ---------------------------------------------------------------- dump

def find_port(names: list[str], needle: str) -> str:
    matches = [n for n in names if needle.lower() in n.lower()]
    if not matches:
        sys.exit(f"No port containing '{needle}'. Available: {names}")
    return matches[0]


def cmd_monitor(args):
    """Listen to the real keyboard's output alongside other apps. Creates no ports and sends nothing."""
    names = mido.get_input_names()
    port = find_port(names, args.match)
    CAPTURES.mkdir(exist_ok=True)
    path = CAPTURES / f"{args.session or datetime.now().strftime('%Y%m%d-%H%M%S')}-monitor.jsonl"
    sess = Session(path)

    def on_message(msg: mido.Message):
        if msg.type in ("clock", "active_sensing"):
            return
        if args.sysex_only and msg.type != "sysex":
            return
        sess.log("dev", full_sysex(msg) if msg.type == "sysex" else list(msg.bytes()))

    inp = mido.open_input(port, callback=on_message)
    print(f"{BOLD}Monitoring '{port}' (listen-only).{RESET} Logging to {path}")
    print("Use the official editor with the real keyboard as usual. Type a label + Enter to mark an action; Ctrl-C to stop.\n")
    sess.log("info", text=f"monitor start on '{port}'")
    try:
        for line in sys.stdin:
            if line.strip():
                sess.log("note", text=line.strip())
    except KeyboardInterrupt:
        pass
    finally:
        inp.close()
        print(f"\nSaved {path}")


def cmd_read(args):
    """Read VI49 program slots directly (the editor's own read request) and save app-loadable files."""
    in_name = find_port(mido.get_input_names(), args.match)
    out_name = find_port(mido.get_output_names(), args.match)
    slots = list(range(24)) if args.slot == "all" else [int(x) - 1 for x in args.slot.split(",")]
    if any(not 0 <= s < 24 for s in slots):
        sys.exit("--slot must be 1-24, a comma list, or 'all'")
    out_dir = Path(args.out_dir) if args.out_dir else CAPTURES / "backup"
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"Reading via in='{in_name}' out='{out_name}'")

    with mido.open_input(in_name) as inp, mido.open_output(out_name) as out:
        for slot in slots:
            values: dict[int, int] = {}

            def drain():
                for msg in inp.iter_pending():
                    d = full_sysex(msg) if msg.type == "sysex" else []
                    f = decode(d)
                    if f and f["header"] == [0x00, 0x3F] and f["cmd"] == 0x66 and len(f["payload"]) == 3:
                        hi, lo, val = f["payload"]
                        values.setdefault((hi << 7) | lo, val)

            for attempt in range(3):
                missing = [a for a in range(385) if a not in values]
                if not missing:
                    break
                for a in missing:
                    out.send(mido.Message("sysex", data=[0, 0, 0x0E, 0, 0x3F, 0x65, 0, 3, slot, a >> 7, a & 0x7F]))
                    time.sleep(0.004)
                    drain()
                end = time.time() + 0.5
                while time.time() < end:
                    drain()
                    time.sleep(0.01)
            if len(values) < 385:
                print(f"slot {slot + 1}: only {len(values)}/385 replies, not saved")
                continue
            program = [values[a] for a in range(385)]
            dest = out_dir / f"vi49-slot-{slot + 1:02d}.json"
            dest.write_text(json.dumps({"format": "alesis-editor-program", "version": 1, "model": "vi49",
                                        "config": {"raw": program}}))
            print(f"slot {slot + 1}: saved {dest}")


def cmd_dump(args):
    in_name = find_port(mido.get_input_names(), args.match)
    out_name = find_port(mido.get_output_names(), args.match)
    print(f"Using in='{in_name}' out='{out_name}'")
    received: list[list[int]] = []

    with mido.open_input(in_name) as inp, mido.open_output(out_name) as out:
        if args.send:
            queries = [parse_hex(m) for m in args.send]
            bad = [q for q in queries if q[:1] != [0xF0] or q[-1:] != [0xF7] or any(b > 0x7F for b in q[1:-1])]
            if bad:
                sys.exit(f"--send must be complete SysEx (F0 ... F7, data bytes <= 7F): {hexs(bad[0])}")
        else:
            queries = [
                [0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7],
                [0xF0, *ALESIS_ID, *parse_hex(args.header), CMD_QUERY, *parse_hex(args.len_bytes), 0xF7],
            ]
        for q in queries:
            print(f"→ {hexs(q)}")
            out.send(mido.Message("sysex", data=q[1:-1]))
            deadline = time.time() + args.timeout
            while time.time() < deadline:
                for msg in inp.iter_pending():
                    if msg.type == "sysex":
                        data = full_sysex(msg)
                        received.append(data)
                        print(f"← {describe(data)}\n  {hexs(data)}")
                time.sleep(0.01)

    if not received:
        sys.exit("No SysEx replies. Try another --header (e.g. '00 41', '00 43') or --len-bytes '00 00'.")
    CAPTURES.mkdir(exist_ok=True)
    dest = Path(args.out) if args.out else CAPTURES / "vi49-dump.syx"
    dest.write_bytes(bytes(b for m in received for b in m))
    print(f"Saved {len(received)} message(s) to {dest}")


# ---------------------------------------------------------------- diff

# VI49 per-parameter writes: F0 00 00 0E 00 3F 64 00 04 <slot> <addr hi> <addr lo> <value> F7
CMD_PARAM_WRITE = 0x64

# Hypothesised VI49 program layout (385 bytes, addresses 0x000-0x180). Verify with single-change captures.
def vi49_field(addr: int) -> str:
    def block(base, count, size, name, fields):
        i, f = divmod(addr - base, size)
        return f"{name} {i + 1} {fields[f]}" if 0 <= i < count else None
    fixed = {0x10: "keys base note", 0x11: "keys octave", 0x12: "keys channel", 0x13: "keys velocity curve",
             0x2E: "pitch wheel channel", 0x2F: "mod wheel channel", 0x30: "mod wheel cc", 0x31: "mod wheel min",
             0x32: "mod wheel max", 0x33: "sustain cc", 0x34: "sustain min", 0x35: "sustain max", 0x36: "sustain channel"}
    if addr in fixed:
        return fixed[addr]
    for args in [(0x37, 12, 5, "knob", ["mode", "cc", "min", "max", "channel"]),
                 (0x73, 16, 5, "pad", ["mode", "note/cc", "fixed/min", "velocity/max", "channel"]),
                 (0xC3, 36, 5, "button", ["mode", "cc", "on", "off", "channel"])]:
        if (name := block(*args)):
            return name
    return "unknown"


def cmd_diff(args):
    entries = [json.loads(l) for l in Path(args.capture).read_text().splitlines() if l.strip()]
    frames = [(e, decode(parse_hex(e["hex"]))) for e in entries if e["kind"] == args.direction]
    if any(f and f["cmd"] == CMD_PARAM_WRITE for _, f in frames) and args.cmd == CMD_SET:
        args.cmd = CMD_PARAM_WRITE
    if args.cmd == CMD_PARAM_WRITE:
        return diff_param_writes(entries, args)
    return diff_frames(entries, args)


def diff_param_writes(entries, args):
    """Group per-parameter writes into 'sends' (split at labels), then diff consecutive sends by address."""
    sends: list[dict] = []
    label: list[str] = []
    last_t = 0.0
    for e in entries:
        if e["kind"] == "note":
            label.append(e["text"])
            continue
        if e["kind"] != args.direction:
            continue
        f = decode(parse_hex(e["hex"]))
        if not f or f["cmd"] != CMD_PARAM_WRITE or len(f["payload"]) != 4:
            continue
        slot, hi, lo, val = f["payload"]
        gap = e["t"] - last_t > 1.0  # the editor sends a program in one burst; a pause means a new send
        last_t = e["t"]
        if label or gap or not sends:
            sends.append({"label": " / ".join(label) or "(no label)", "slots": set(), "mem": {}, "hdr": f["header"]})
            label = []
        sends[-1]["slots"].add(slot)
        sends[-1]["mem"][(hi << 7) | lo] = val

    prev = None
    for n, s in enumerate(sends, 1):
        mem = s["mem"]
        slots = ", ".join(str(x + 1) for x in sorted(s["slots"]))
        print(f"{BOLD}#{n} {s['label']}{RESET}  hdr {hexs(s['hdr'])}  slot(s) {slots}  {len(mem)} params")
        if prev is None:
            print(f"  {DIM}baseline{RESET}")
            if args.full:
                addrs = range(max(mem) + 1)
                vals = [mem.get(a) for a in addrs]
                for i in range(0, len(vals), 16):
                    row = " ".join("--" if v is None else f"{v:02X}" for v in vals[i:i + 16])
                    print(f"  {i:4d} 0x{i:03X}: {row}")
        else:
            changes = [(a, prev.get(a), mem[a]) for a in sorted(mem) if prev.get(a) != mem[a]]
            if not changes:
                print(f"  {DIM}no changes{RESET}")
            for a, old, new in changes:
                old_s = "  -" if old is None else f"{old:3d} (0x{old:02X})"
                print(f"  addr {a:4d} (0x{a:03X}): {old_s} → {new:3d} (0x{new:02X})  {DIM}{vi49_field(a)}{RESET}")
        prev = mem
    if not sends:
        print(f"No param writes in {args.capture}")


def diff_frames(entries, args):
    prev: list[int] | None = None
    pending_label: list[str] = []
    n = 0
    for e in entries:
        if e["kind"] == "note":
            pending_label.append(e["text"])
            continue
        if e["kind"] != args.direction:
            continue
        f = decode(parse_hex(e["hex"]))
        if not f or f["cmd"] != args.cmd:
            continue
        payload = f["payload"]
        n += 1
        label = " / ".join(pending_label) or "(no label)"
        pending_label = []
        print(f"{BOLD}#{n} {label}{RESET}  hdr {hexs(f['header'])}  payload={len(payload)} len-field={f['declared_len']}")
        if prev is None:
            print(f"  {DIM}baseline{RESET}")
            if args.full:
                for i in range(0, len(payload), 16):
                    print(f"  {i:4d}: {hexs(payload[i:i + 16])}")
        else:
            if len(prev) != len(payload):
                print(f"  {YELLOW}length changed {len(prev)} → {len(payload)}{RESET}")
            changes = [(i, a, b) for i, (a, b) in enumerate(zip(prev, payload)) if a != b]
            if not changes:
                print(f"  {DIM}no changes{RESET}")
            for i, a, b in changes:
                print(f"  offset {i:4d} (0x{i:02X}): {a:3d} (0x{a:02X}) → {b:3d} (0x{b:02X})")
        prev = payload
    if n == 0:
        print(f"No cmd {args.cmd:02X} messages with direction '{args.direction}' in {args.capture}")


# ---------------------------------------------------------------- main

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)

    l = sub.add_parser("listen", help="run the dummy VI49 device")
    l.add_argument("--name", default="VI49", help="virtual port name (default: VI49)")
    l.add_argument("--session", help="capture file name (default: timestamp)")
    l.add_argument("--reply-file", help=".syx from 'dump' used to answer queries/identity requests")
    l.add_argument("--no-reply", action="store_true", help="log only, never answer")
    l.add_argument("--family", default="00 00", help="identity reply family code (2 bytes hex)")
    l.add_argument("--model", default="00 00", help="identity reply model code (2 bytes hex)")
    l.add_argument("--version", default="00 00 00 00", help="identity reply version (4 bytes hex)")
    l.set_defaults(func=cmd_listen)

    m = sub.add_parser("monitor", help="listen-only on the real keyboard's output, next to the official editor")
    m.add_argument("--match", default="VI49 EDITOR", help="substring of the real device port name (SysEx goes over the EDITOR port)")
    m.add_argument("--session", help="capture file name (default: timestamp)")
    m.add_argument("--sysex-only", action="store_true", help="skip notes/CCs from playing the keyboard")
    m.set_defaults(func=cmd_monitor)

    r = sub.add_parser("read", help="read program slots from the real VI49 into app-loadable JSON files")
    r.add_argument("--slot", default="all", help="1-24, a comma list like '1,2,5', or 'all' (default)")
    r.add_argument("--match", default="VI49 EDITOR", help="port name substring (the VI49 answers SysEx on its EDITOR port)")
    r.add_argument("--out-dir", help="default captures/backup")
    r.set_defaults(func=cmd_read)

    d = sub.add_parser("dump", help="query a real VI49 and save the replies")
    d.add_argument("--match", default="VI49 EDITOR", help="substring of the real device port name (SysEx goes over the EDITOR port)")
    d.add_argument("--header", default="00 42", help="model header bytes (V49 code uses 00 42)")
    d.add_argument("--len-bytes", default="00 5D", help="the two bytes after the query cmd")
    d.add_argument("--send", action="append", metavar="HEX",
                   help="exact SysEx to send instead of the default queries, e.g. a request copied from a "
                        "capture; repeatable")
    d.add_argument("--timeout", type=float, default=1.5, help="seconds to wait for replies after each message")
    d.add_argument("--out", help="output .syx (default captures/vi49-dump.syx)")
    d.set_defaults(func=cmd_dump)

    f = sub.add_parser("diff", help="diff consecutive config messages in a capture")
    f.add_argument("capture", help="captures/<session>.jsonl")
    f.add_argument("--cmd", type=lambda s: int(s, 16), default=CMD_SET, help="command byte to diff (hex; default 61, auto-switches to 64 for VI49 param writes)")
    f.add_argument("--direction", choices=["in", "out", "dev"], default="in",
                   help="in = editor→device (default), dev = real keyboard→computer (monitor captures)")
    f.add_argument("--full", action="store_true", help="hex-dump the baseline payload")
    f.set_defaults(func=cmd_diff)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
