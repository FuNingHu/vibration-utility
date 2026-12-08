"""XML-RPC and measurement server.

URScript publishes joint peak and temperature samples. The sidebar reads the
latest sample over HTTP.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xmlrpc.server import SimpleXMLRPCRequestHandler, SimpleXMLRPCServer

LOG = logging.getLogger("vibration-xmlrpc")

TITLE = "MAX PEAK-PEAK POSITION ERROR"
MEASUREMENT_PORT = 12346

_lock = threading.Lock()
_time_s = 0.0
_joints: list[dict[str, int]] = []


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


def snapshot() -> dict[str, object]:
    with _lock:
        return {"title": TITLE, "timeSeconds": _time_s, "joints": [dict(row) for row in _joints]}


class VibrationMeasurements:
    def update_measurements(self, payload: str) -> bool:
        global _time_s
        time_s, rows = parse_measurements(payload)
        if not rows:
            LOG.info("Ignored empty measurement update")
            return True
        with _lock:
            _time_s = time_s
            _joints.clear()
            _joints.extend(rows)
        LOG.info("Stored %s joint rows at %.3fs", len(rows), time_s)
        return True


class MeasurementHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path not in ("/", "/measurements"):
            self.send_error(404)
            return
        body = json.dumps(snapshot()).encode("utf-8")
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
