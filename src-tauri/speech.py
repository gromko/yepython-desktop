"""Модуль speech для micro:bit (симулятор ЄPython)."""
import sys as _sys
_bridge = _sys.modules.get("__main__")
if _bridge is None or not hasattr(_bridge, "_ui_call"):
    raise ImportError("Модуль speech доступний лише під час запуску в ЄPython")

def _call(op, *args):
    return _bridge._ui_call("microbit", op, list(args))

def say(words, pitch=64, speed=72, mouth=128, throat=128): return _call("speech.say", str(words), int(pitch), int(speed), int(mouth), int(throat))
def sing(words, pitch=64, speed=72, mouth=128, throat=128): return _call("speech.sing", str(words), int(pitch), int(speed), int(mouth), int(throat))
def pronounce(words, pitch=64, speed=72, mouth=128, throat=128): return _call("speech.pronounce", str(words), int(pitch), int(speed), int(mouth), int(throat))
def translate(words): return str(words)
