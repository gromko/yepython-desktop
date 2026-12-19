"""Модуль ``microbit`` — емуляція BBC micro:bit у ЄPython.

Підтримує основний API: display/Image, buttons, sleep/running_time/temperature,
accelerometer, compass, pins, radio (через модуль radio), speech (через модуль speech),
audio, uart/spi/i2c. Команди виконуються в JS-симуляторі.
"""

import sys as _sys
import time as _time

_bridge = _sys.modules.get("__main__")
if _bridge is None or not hasattr(_bridge, "_ui_call"):
    raise ImportError("Модуль microbit доступний лише під час запуску в ЄPython")


def _call(op, *args):
    return _bridge._ui_call("microbit", op, list(args))


_start = _time.time()
try:
    _call("init")
except Exception:
    pass


def sleep(ms):
    ms = max(0, int(ms))
    _time.sleep(ms / 1000.0)
    return _call("sleep", ms)


def running_time():
    return int((_time.time() - _start) * 1000)


def temperature():
    r = _call("temperature")
    return int(r) if r is not None else 20


def scale(value, from_, to=None, frm=None, t=None):
    if isinstance(from_, (tuple, list)):
        fl, fh = from_
        tl, th = to if isinstance(to, (tuple, list)) else (frm, t)
    else:
        fl, fh = from_, to
        tl, th = frm, t
    if fh == fl:
        return tl
    return tl + (float(value) - fl) * (th - tl) / (fh - fl)


class _Image:
    def __init__(self, *args):
        if len(args) == 1:
            s = str(args[0]).replace(":", "\n").strip()
            self._s = s
        elif len(args) == 2:
            w, h = int(args[0]), int(args[1])
            self._s = ("\n".join(["0" * w for _ in range(h)])).strip()
        elif len(args) >= 3:
            w, h = int(args[0]), int(args[1])
            buf = list(args[2])
            rows = []
            for y in range(h):
                row = ''.join(str(buf[y*w+x]) for x in range(w))
                rows.append(row)
            self._s = "\n".join(rows)
        else:
            self._s = "00000\n00000\n00000\n00000\n00000"
    def width(self): return len(self._s.splitlines()[0]) if self._s else 0
    def height(self): return len(self._s.splitlines()) if self._s else 0
    def get_pixel(self, x, y): return int(self._s.splitlines()[int(y)][int(x)])
    def set_pixel(self, x, y, v):
        rows = [list(r) for r in self._s.splitlines()]
        rows[int(y)][int(x)] = str(max(0, min(9, int(v))))
        self._s = "\n".join(''.join(r) for r in rows)
    def __str__(self): return self._s
    def __repr__(self): return "Image('" + self._s.replace("\n", ":") + "')"
    def __add__(self, other): return self
    def __mul__(self, n): return self

def _img(s): return _Image(s)
Image = _Image
Image.HEART=_img("09090:99999:99999:09990:00900")
Image.HEART_SMALL=_img("00000:09090:09990:00900:00000")
Image.HAPPY=_img("00000:09090:00000:90009:09990")
Image.SMILE=_img("00000:00000:00000:90009:09990")
Image.SAD=_img("00000:09090:00000:09990:90009")
Image.CONFUSED=_img("00000:09090:00000:09090:90909")
Image.ANGRY=_img("90009:09090:00000:99999:90909")
Image.ASLEEP=_img("00000:99099:00000:09990:00000")
Image.SURPRISED=_img("09090:00000:00900:09090:00900")
Image.SILLY=_img("90009:00000:99999:00909:00999")
Image.FABULOUS=_img("99999:99099:00000:09090:09990")
Image.MEH=_img("09090:00000:00090:00900:09000")
Image.YES=_img("00000:00009:00090:90900:09000")
Image.NO=_img("90009:09090:00900:09090:90009")
Image.CLOCK12=_img("00900:00900:00900:00000:00000")
Image.CLOCK1=_img("00090:00090:00900:00000:00000")
Image.CLOCK2=_img("00000:00099:00900:00000:00000")
Image.CLOCK3=_img("00000:00000:00999:00000:00000")
Image.CLOCK4=_img("00000:00000:00900:00099:00000")
Image.CLOCK5=_img("00000:00000:00900:00090:00090")
Image.CLOCK6=_img("00000:00000:00900:00900:00900")
Image.CLOCK7=_img("00000:00000:00900:09000:09000")
Image.CLOCK8=_img("00000:00000:00900:99000:00000")
Image.CLOCK9=_img("00000:00000:99900:00000:00000")
Image.CLOCK10=_img("00000:99000:00900:00000:00000")
Image.CLOCK11=_img("09000:09000:00900:00000:00000")
Image.ARROW_N=_img("00900:09990:90909:00900:00900")
Image.ARROW_NE=_img("00999:00099:00909:09000:90000")
Image.ARROW_E=_img("00900:00090:99999:00090:00900")
Image.ARROW_SE=_img("90000:09000:00909:00099:00999")
Image.ARROW_S=_img("00900:00900:90909:09990:00900")
Image.ARROW_SW=_img("00009:00090:90900:99000:99900")
Image.ARROW_W=_img("00900:09000:99999:09000:00900")
Image.ARROW_NW=_img("99900:99000:90900:00090:00009")
Image.TRIANGLE=_img("00000:00900:09090:99999:00000")
Image.TRIANGLE_LEFT=_img("90000:99000:90900:90090:99999")
Image.CHESSBOARD=_img("09090:90909:09090:90909:09090")
Image.DIAMOND=_img("00900:09090:90009:09090:00900")
Image.DIAMOND_SMALL=_img("00000:00900:09090:00900:00000")
Image.SQUARE=_img("99999:90009:90009:90009:99999")
Image.SQUARE_SMALL=_img("00000:09990:09090:09990:00000")
Image.RABBIT=_img("90900:90900:99990:99090:99990")
Image.COW=_img("90009:90009:99999:09990:00900")
Image.MUSIC_CROTCHET=_img("00900:00900:00900:99900:99900")
Image.MUSIC_QUAVER=_img("00999:00909:00900:99900:99900")
Image.MUSIC_QUAVERS=_img("09999:09009:09009:99099:99099")
Image.PITCHFORK=_img("90909:90909:99999:00900:00900")
Image.XMAS=_img("00900:09990:00900:09990:99999")
Image.PACMAN=_img("09999:99090:99900:99990:09999")
Image.TARGET=_img("00900:09990:99099:09990:00900")
Image.TSHIRT=_img("99099:99999:09990:09990:09990")
Image.ROLLERSKATE=_img("00099:00099:99999:99999:09090")
Image.DUCK=_img("09900:99900:09999:09990:00000")
Image.HOUSE=_img("00900:09990:99999:09990:09090")
Image.TORTOISE=_img("00000:09990:99999:09090:00000")
Image.BUTTERFLY=_img("99099:99999:00900:99999:99099")
Image.STICKFIGURE=_img("00900:99999:00900:09090:90009")
Image.GHOST=_img("99999:90909:99999:99999:90909")
Image.SWORD=_img("00900:00900:00900:09990:00900")
Image.GIRAFFE=_img("99000:09000:09000:09990:09090")
Image.SKULL=_img("09990:90909:99999:09990:09990")
Image.UMBRELLA=_img("09990:99999:00900:90900:09900")
Image.SNAKE=_img("99000:99099:09090:09990:00000")
ALL_CLOCKS=[Image.CLOCK12,Image.CLOCK1,Image.CLOCK2,Image.CLOCK3,Image.CLOCK4,Image.CLOCK5,Image.CLOCK6,Image.CLOCK7,Image.CLOCK8,Image.CLOCK9,Image.CLOCK10,Image.CLOCK11]
ALL_ARROWS=[Image.ARROW_N,Image.ARROW_NE,Image.ARROW_E,Image.ARROW_SE,Image.ARROW_S,Image.ARROW_SW,Image.ARROW_W,Image.ARROW_NW]


class _Display:
    def show(self, value, delay=400, wait=True, loop=False, clear=False):
        if isinstance(value, _Image):
            return _call("display.show_image", str(value._s))
        if isinstance(value, str):
            if len(value) <= 1:
                return _call("display.show_text", value)
            for ch in value:
                _call("display.show_text", ch)
                sleep(delay)
            if clear: _call("display.clear")
            return None
        items = list(value)
        while True:
            for it in items:
                if isinstance(it, _Image):
                    _call("display.show_image", str(it._s))
                else:
                    _call("display.show_text", str(it))
                sleep(delay)
            if not loop: break
        if clear: _call("display.clear")
        return None
    def scroll(self, text, delay=150, wait=True, loop=False, monospace=False):
        return _call("display.scroll", str(text), int(delay))
    def clear(self): return _call("display.clear")
    def set_pixel(self, x, y, value): return _call("display.set_pixel", int(x), int(y), int(value))
    def get_pixel(self, x, y): return int(_call("display.get_pixel", int(x), int(y)) or 0)
    def on(self): return _call("display.on")
    def off(self): return _call("display.off")
    def is_on(self): return bool(_call("display.is_on"))


class _Button:
    def __init__(self, name): self._name = name
    def is_pressed(self): return bool(_call("button.is_pressed", self._name))
    def was_pressed(self): return bool(_call("button.was_pressed", self._name))
    def get_presses(self): return int(_call("button.get_presses", self._name) or 0)


class _Accelerometer:
    def get_x(self): return int(_call("accel.get_x") or 0)
    def get_y(self): return int(_call("accel.get_y") or 0)
    def get_z(self): return int(_call("accel.get_z") or 0)
    def get_values(self): return (self.get_x(), self.get_y(), self.get_z())
    def current_gesture(self): return str(_call("accel.current_gesture") or "none")
    def was_gesture(self, name): return bool(_call("accel.was_gesture", str(name)))
    def get_gestures(self): return list(_call("accel.get_gestures") or ())


class _Compass:
    def calibrate(self): return _call("compass.calibrate")
    def is_calibrated(self): return bool(_call("compass.is_calibrated"))
    def clear_calibration(self): return _call("compass.clear_calibration")
    def get_x(self): return int(_call("compass.get_x") or 0)
    def get_y(self): return int(_call("compass.get_y") or 0)
    def get_z(self): return int(_call("compass.get_z") or 0)
    def heading(self): return int(_call("compass.heading") or 0)
    def get_field_strength(self): return int(_call("compass.get_field_strength") or 0)


class _Pin:
    def __init__(self, name, analog=True, touch=False): self._name=name; self._analog=analog; self._touch=touch
    def read_analog(self): return int(_call("pin.read_analog", self._name) or 0)
    def write_analog(self, v): return _call("pin.write_analog", self._name, int(v))
    def read_digital(self): return int(_call("pin.read_digital", self._name) or 0)
    def write_digital(self, v): return _call("pin.write_digital", self._name, int(v))
    def is_touched(self): return bool(_call("pin.is_touched", self._name)) if self._touch else False


class _I2C:
    def init(self, freq=100000, sda=None, scl=None): return _call("i2c.init", int(freq))
    def read(self, addr, n, repeat=False): return bytes(_call("i2c.read", int(addr), int(n), bool(repeat)) or ([0]*int(n)))
    def write(self, addr, buf, repeat=False): return _call("i2c.write", int(addr), list(buf) if not isinstance(buf,(str,bytes,bytearray)) else list(bytes(buf) if isinstance(buf,(bytes,bytearray)) else buf.encode('utf-8')), bool(repeat))


class _SPI:
    def init(self, baudrate=1000000, bits=8, mode=0, sclk=None, mosi=None, miso=None): return _call("spi.init")
    def read(self, nbytes): return bytes(_call("spi.read", int(nbytes)) or ([0]*int(nbytes)))
    def write(self, buffer): return _call("spi.write")
    def write_readinto(self, out, inp): return _call("spi.write_readinto")


class _UART:
    def init(self, baudrate=9600, bits=8, parity=None, stop=1, tx=None, rx=None): return _call("uart.init", int(baudrate))
    def any(self): return bool(_call("uart.any"))
    def read(self, n=None): return _call("uart.read")
    def readinto(self, buf, nbytes=None): return 0
    def readline(self): return _call("uart.readline")
    def write(self, buf): return _call("uart.write", str(buf) if not isinstance(buf,(bytes,bytearray)) else buf.decode('utf-8','ignore'))


class _Speaker:
    def on(self): return None
    def off(self): return None

class _Microphone:
    def current_event(self): return None
    def was_event(self, event): return False
    def is_event(self, event): return False
    def get_events(self): return ()
    def set_threshold(self, event, value): return None
    def sound_level(self): return 0

display = _Display()
button_a = _Button('a')
button_b = _Button('b')
accelerometer = _Accelerometer()
compass = _Compass()
i2c = _I2C()
spi = _SPI()
uart = _UART()
speaker = _Speaker()
microphone = _Microphone()

pin0=_Pin('0', analog=True, touch=True)
pin1=_Pin('1', analog=True, touch=True)
pin2=_Pin('2', analog=True, touch=True)
pin3=_Pin('3', analog=True)
pin4=_Pin('4', analog=True)
pin5=_Pin('5')
pin6=_Pin('6')
pin7=_Pin('7')
pin8=_Pin('8')
pin9=_Pin('9')
pin10=_Pin('10', analog=True)
pin11=_Pin('11')
pin12=_Pin('12')
pin13=_Pin('13')
pin14=_Pin('14')
pin15=_Pin('15')
pin16=_Pin('16')
pin19=_Pin('19')
pin20=_Pin('20')
pin_logo=_Pin('logo', analog=False, touch=True)
pin_speaker=_Pin('speaker', analog=False)

__all__ = [
 'display','Image','button_a','button_b','accelerometer','compass','i2c','spi','uart','speaker','microphone',
 'sleep','running_time','temperature','scale',
 'pin0','pin1','pin2','pin3','pin4','pin5','pin6','pin7','pin8','pin9','pin10','pin11','pin12','pin13','pin14','pin15','pin16','pin19','pin20','pin_logo','pin_speaker'
]
