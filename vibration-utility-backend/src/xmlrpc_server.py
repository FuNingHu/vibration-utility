"""XML-RPC and measurement server.

URScript publishes joint peak and temperature samples. The process keeps the
series so the sidebar can close and reopen without losing the recording, and
can write that series to a USB drive as CSV.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import logging
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xmlrpc.server import SimpleXMLRPCRequestHandler, SimpleXMLRPCServer

LOG = logging.getLogger("vibration-xmlrpc")

TITLE = "MAX PEAK-PEAK POSITION ERROR"
MEASUREMENT_PORT = 12346
USB_DIR = "/usb"
EXPORT_DIR = "export"
MAX_SAMPLES = 4000
JOINT_COUNT = 6
_USB_FS = {"vfat", "exfat", "ntfs", "ntfs3", "msdos", "fuseblk", "udf"}
_VIRTUAL_FS = {"tmpfs", "devtmpfs", "overlay", "proc", "sysfs", "cgroup", "cgroup2", "squashfs"}
_SKIP_DIRS = {"System Volume Information", "lost+found", "$RECYCLE.BIN"}

_lock = threading.Lock()
_time_s = 0.0
_joints: list[dict[str, int]] = []
_samples: list[dict[str, object]] = []


class RequestHandler(SimpleXMLRPCRequestHandler):
    rpc_paths = ("/",)


def parse_measurements(payload: str) -> tuple[float, list[dict[str, int]]]:
    text = str(payload).strip()
    time_s = 0.0
    body = text
    if "|" in text:
        head, body = text.split("|", 1)
        try:
            time_s = float(head.strip())
        except ValueError:
            time_s = 0.0
    rows: list[dict[str, int]] = []
    for part in body.split(";"):
        fields = [field.strip() for field in part.split(",")]
        if len(fields) != 4 or any(field == "" for field in fields):
            continue
        joint, peak, temp_min, temp_max = (int(float(field)) for field in fields)
        rows.append(
            {
                "joint": joint,
                "peakUrad": peak,
                "tempMin": temp_min,
                "tempMax": temp_max,
            }
        )
    return time_s, rows


def _trim_samples() -> None:
    if len(_samples) <= MAX_SAMPLES:
        return
    stride = (len(_samples) + MAX_SAMPLES - 1) // MAX_SAMPLES
    kept = _samples[::stride]
    last = _samples[-1]
    if kept[-1] is not last:
        kept.append(last)
    _samples[:] = kept


def _record_sample(time_s: float, rows: list[dict[str, int]]) -> None:
    global _time_s
    stored = [dict(row) for row in rows]
    with _lock:
        _time_s = time_s
        _joints.clear()
        _joints.extend(stored)
        if _samples and time_s + 1e-6 < float(_samples[-1]["time"]):
            _samples.clear()
        if _samples and time_s <= float(_samples[-1]["time"]) + 1e-4:
            return
        _samples.append({"time": time_s, "joints": [dict(row) for row in stored]})
        _trim_samples()


def snapshot() -> dict[str, object]:
    with _lock:
        payload: dict[str, object] = {
            "title": TITLE,
            "timeSeconds": _time_s,
            "joints": [dict(row) for row in _joints],
        }
    payload["usbMounted"] = _writable_usb_dir() is not None
    return payload


def history_snapshot() -> dict[str, object]:
    with _lock:
        samples = [
            {"time": sample["time"], "joints": [dict(row) for row in sample["joints"]]}
            for sample in _samples
        ]
    return {"samples": samples}


def _mounted_volumes() -> list[tuple[str, str, str]]:
    found: list[tuple[str, str, str]] = []
    try:
        with open("/proc/mounts", encoding="utf-8", errors="replace") as handle:
            for line in handle:
                parts = line.split()
                if len(parts) < 3:
                    continue
                device = parts[0]
                mount = parts[1].replace("\\040", " ")
                fstype = parts[2]
                if mount == USB_DIR or mount.startswith(USB_DIR + os.sep):
                    found.append((device, mount, fstype))
    except OSError:
        pass
    return found


def _is_block_device(device: str) -> bool:
    return device.startswith("/dev/sd") or device.startswith("/dev/mmc") or device.startswith("/dev/nvme")


def _writable_dir(path: str) -> bool:
    return os.path.isdir(path) and os.access(path, os.W_OK)


def _writable_usb_dir() -> str | None:
    """Return the inserted USB volume, not the RemovableStorage parent directory."""
    if not os.path.isdir(USB_DIR):
        return None
    mounts = _mounted_volumes()
    children = [item for item in mounts if item[1] != USB_DIR]

    def first_writable(items: list[tuple[str, str, str]]) -> str | None:
        for _device, mount, _fstype in items:
            if _writable_dir(mount):
                return mount
        return None

    volume = first_writable(
        [item for item in children if item[2] in _USB_FS or _is_block_device(item[0])]
    )
    if volume:
        return volume
    volume = first_writable([item for item in children if item[2] not in _VIRTUAL_FS])
    if volume:
        return volume

    parent = next((item for item in mounts if item[1] == USB_DIR), None)
    parent_fstype = parent[2] if parent else ""
    if parent_fstype in _USB_FS and _writable_dir(USB_DIR):
        return USB_DIR

    try:
        names = sorted(os.listdir(USB_DIR))
    except OSError:
        return None
    folders = []
    for name in names:
        if name in _SKIP_DIRS or name.startswith("."):
            continue
        path = os.path.join(USB_DIR, name)
        if os.path.isdir(path) and not os.path.islink(path) and _writable_dir(path):
            folders.append(path)
    if not folders:
        return None
    mounted = [path for path in folders if os.path.ismount(path)]
    if mounted:
        return mounted[0]
    return folders[0]


def _csv_text(samples: list[dict[str, object]]) -> str:
    header = ["time_s"]
    for joint in range(JOINT_COUNT):
        header.extend(
            [
                f"joint{joint}_peak_urad",
                f"joint{joint}_temp_min_c",
                f"joint{joint}_temp_max_c",
            ]
        )
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(header)
    for sample in samples:
        by_joint = {
            int(row["joint"]): row
            for row in sample["joints"]
            if isinstance(row, dict) and isinstance(row.get("joint"), int)
        }
        row_out: list[object] = [sample["time"]]
        for joint in range(JOINT_COUNT):
            item = by_joint.get(joint)
            if item is None:
                row_out.extend(["", "", ""])
            else:
                row_out.extend([item["peakUrad"], item["tempMin"], item["tempMax"]])
        writer.writerow(row_out)
    return buffer.getvalue()


def _safe_serial(serial: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in serial.strip())
    return cleaned or "unknown"


def _report_name(serial: str) -> str:
    # yyyyddmm-hhmmss, for example 20260812-142530 on 8 December 2026.
    stamp = time.strftime("%Y%d%m-%H%M%S")
    return f"vibration-utility-report-{_safe_serial(serial)}-{stamp}.csv"


def export_csv(serial: str = "") -> dict[str, object]:
    with _lock:
        samples = [
            {"time": sample["time"], "joints": [dict(row) for row in sample["joints"]]}
            for sample in _samples
        ]
    if not samples:
        return {"ok": False, "error": "no_data"}
    volume = _writable_usb_dir()
    if not volume:
        return {"ok": False, "error": "no_usb"}
    directory = os.path.join(volume, EXPORT_DIR)
    name = _report_name(serial)
    path = os.path.join(directory, name)
    try:
        os.makedirs(directory, exist_ok=True)
        volume_real = os.path.realpath(volume)
        directory_real = os.path.realpath(directory)
        if directory_real != os.path.join(volume_real, EXPORT_DIR):
            return {"ok": False, "error": "write_failed"}
        stem, ext = os.path.splitext(name)
        suffix = 2
        while os.path.exists(path):
            name = f"{stem}-{suffix}{ext}"
            path = os.path.join(directory, name)
            suffix += 1
        with open(path, "w", encoding="utf-8-sig", newline="") as handle:
            handle.write(_csv_text(samples))
            handle.flush()
            os.fsync(handle.fileno())
        try:
            dir_fd = os.open(directory, os.O_RDONLY)
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
        except OSError:
            LOG.info("Directory sync is not supported for %s", directory)
    except OSError:
        LOG.exception("Failed to write %s", path)
        return {"ok": False, "error": "write_failed"}
    relative = os.path.relpath(path, USB_DIR).replace("\\", "/")
    LOG.info("Exported %s samples to %s", len(samples), path)
    return {"ok": True, "file": relative}


class VibrationMeasurements:
    def update_measurements(self, payload: str) -> bool:
        time_s, rows = parse_measurements(payload)
        if not rows:
            LOG.info("Ignored empty measurement update")
            return True
        _record_sample(time_s, rows)
        LOG.info("Stored %s joint rows at %.3fs", len(rows), time_s)
        return True


class MeasurementHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path in ("/", "/measurements"):
            self._send_json(snapshot())
            return
        if path == "/measurements/history":
            self._send_json(history_snapshot())
            return
        self.send_error(404)

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length) if length else b""
        if path != "/measurements/export":
            self.send_error(404)
            return
        serial = ""
        if raw:
            try:
                payload = json.loads(raw.decode("utf-8"))
                serial = str(payload.get("serial") or "")
            except (UnicodeError, json.JSONDecodeError, AttributeError):
                serial = ""
        self._send_json(export_csv(serial))

    def _send_json(self, payload: dict[str, object]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args) -> None:
        return


def serve_measurements(port: int) -> None:
    server = ThreadingHTTPServer(("0.0.0.0", port), MeasurementHandler)
    LOG.info("Measurement HTTP listening on 0.0.0.0:%s", port)
    server.serve_forever()


def main(ip: str, port: int) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    threading.Thread(target=serve_measurements, args=(MEASUREMENT_PORT,), daemon=True).start()
    server = SimpleXMLRPCServer((ip, port), requestHandler=RequestHandler, allow_none=True)
    server.register_introspection_functions()
    server.register_instance(VibrationMeasurements())
    LOG.info("XML-RPC listening on %s:%s", ip, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        LOG.info("Shutting down server")
        server.server_close()
        sys.exit(0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="XML-RPC server for Vibration Utility measurements")
    parser.add_argument("--ip", default="0.0.0.0", help="IP address of the XML-RPC server")
    parser.add_argument("--port", default=12345, type=int, help="Port of the XML-RPC server")
    args = parser.parse_args()
    main(args.ip, args.port)
