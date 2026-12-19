"""Модуль radio для micro:bit (симулятор ЄPython)."""
import sys as _sys
_bridge = _sys.modules.get("__main__")
if _bridge is None or not hasattr(_bridge, "_ui_call"):
    raise ImportError("Модуль radio доступний лише під час запуску в ЄPython")

def _call(op, *args):
    return _bridge._ui_call("microbit", op, list(args))

RATE_250KBIT = 2
RATE_1MBIT = 1
RATE_2MBIT = 0

def on(): return _call("radio.on")
def off(): return _call("radio.off")
def reset(): return _call("radio.reset")
def config(length=32, queue=3, channel=7, power=6, address=0x75626974, group=0, data_rate=RATE_1MBIT):
    return _call("radio.config", {"length":length,"queue":queue,"channel":channel,"power":power,"address":address,"group":group,"data_rate":data_rate})
def send(message): return _call("radio.send", str(message))
def send_bytes(message): return _call("radio.send_bytes", list(message) if not isinstance(message, str) else message)
def receive():
    r = _call("radio.receive")
    return None if r is None else str(r)
def receive_bytes():
    r = _call("radio.receive_bytes")
    if r is None: return None
    if isinstance(r, str): return r.encode('utf-8')
    return bytes(r)
def receive_bytes_into(buffer):
    r = receive_bytes()
    if r is None: return None
    n = min(len(buffer), len(r))
    for i in range(n): buffer[i] = r[i]
    return n
def receive_full():
    r = _call("radio.receive_full")
    if r is None: return None
    # [value, rssi, timestamp]
    if isinstance(r, (list, tuple)) and len(r) >= 3:
        val = r[0]
        if isinstance(val, str): val = val
        return (val, int(r[1]), int(r[2]))
    return r
