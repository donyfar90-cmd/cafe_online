#!/usr/bin/env python3
"""
Server Lokal LAN Kafe Nusantara (:8080)
Menghubungkan Owner/Kasir (index.html / kasir.html) dan Customer (customer.html)
secara real-time lewat Wi-Fi lokal dengan CORS penuh.
"""
import json
import os
import socket
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PORT = 8080
STATE_FILE = "kafe_lan_state.json"
ACTIVE_CUSTOMERS = {}

def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

def load_state():
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"orders": [], "menuList": [], "brand": None}

def save_state(state):
    with open(STATE_FILE, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)

class KafeLanHandler(SimpleHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, code, payload):
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self._cors()
        self.end_headers()
        self.wfile.write(json.dumps(payload, ensure_ascii=False).encode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(200)
        self._cors()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        now = time.time()
        # Hapus customer heartbeat > 15 detik
        for k in list(ACTIVE_CUSTOMERS.keys()):
            if now - ACTIVE_CUSTOMERS[k] > 15:
                del ACTIVE_CUSTOMERS[k]

        if path == "/api/ping":
            return self._json(200, {"status": "online", "ip": get_lan_ip(), "port": PORT})

        if path == "/api/heartbeat":
            table = (qs.get("table") or ["Meja"])[0]
            ACTIVE_CUSTOMERS[table] = now
            st = load_state()
            return self._json(200, {
                "status": "online",
                "menuList": st.get("menuList", []),
                "brand": st.get("brand")
            })

        if path == "/api/status":
            st = load_state()
            return self._json(200, {
                "status": "online",
                "ip": get_lan_ip(),
                "activeCustomers": len(ACTIVE_CUSTOMERS),
                "tables": list(ACTIVE_CUSTOMERS.keys()),
                "orders": st.get("orders", []),
                "menuList": st.get("menuList", []),
                "brand": st.get("brand")
            })

        if path == "/api/orders":
            st = load_state()
            return self._json(200, st.get("orders", []))

        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length).decode("utf-8")
        try:
            body = json.loads(raw)
        except Exception as e:
            return self._json(400, {"ok": False, "error": str(e)})

        st = load_state()
        if path == "/api/orders":
            orders = st.get("orders", [])
            if not any(o.get("id") == body.get("id") for o in orders):
                orders.insert(0, body)
                st["orders"] = orders
                save_state(st)
            return self._json(200, {"ok": True})

        if path == "/api/sync":
            if "orders" in body:
                st["orders"] = body["orders"]
            if "menuList" in body:
                st["menuList"] = body["menuList"]
            if "brand" in body:
                st["brand"] = body["brand"]
            save_state(st)
            return self._json(200, {"ok": True})

        return self._json(404, {"ok": False, "error": "Not found"})

if __name__ == "__main__":
    ip = get_lan_ip()
    print(f"Server Kafe Nusantara aktif di http://{ip}:{PORT}")
    print(f"Link Customer QR Meja 01: http://{ip}:{PORT}/customer.html?meja=01&server=http://{ip}:{PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), KafeLanHandler).serve_forever()
