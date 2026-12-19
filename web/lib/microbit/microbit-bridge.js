/*
 * microbit-bridge.js — CPython <-> JS симулятор micro:bit для ЄPython desktop.
 * Підтримує: display/Image, buttons, sleep/running_time/temperature,
 * accelerometer, compass (+UI), radio (+UI), speech, audio, uart/spi/i2c (stubs), pins.
 */
(function (global) {
  'use strict';

  var currentToken = null;
  var S = null; // simulator state

  function ensureCss() {
    if (document.getElementById('mb-css-link')) return;
    var link = document.createElement('link');
    link.id = 'mb-css-link';
    link.rel = 'stylesheet';
    link.href = './lib/microbit/mb.css?v2';
    document.head.appendChild(link);
  }

  function defState() {
    return {
      pixels: Array(25).fill(0),
      on: true,
      buttons: { a:{pressed:false,was:false,presses:0}, b:{pressed:false,was:false,presses:0} },
      accel: { x:0, y:0, z:-1024, gesture:'face up', gestures:[] },
      compass: { calibrated:false, x:0, y:0, z:0, heading:0, strength:0 },
      temp: 20,
      pins: {},
      radio: { on:false, config:{length:32,queue:3,channel:7,power:6,address:0x75626974,group:0,data_rate:1}, rx:[] },
      uart: { buf: [] },
      audio: { playing:false },
      speech: { last:'' }
    };
  }

  function ensureUI() {
    ensureCss();
    if (document.getElementById('microbit-sim-container') && S) return;
    var old = document.getElementById('microbit-sim-container');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    S = defState();

    var html = '';
    html += '<div id="microbit-sim-container" style="margin:8px 0;">';
    html += '<div id="mb_tabs">';
    html += '<ul>';
    html += '<li><a href="#mb_tabs_board" class="mb-tablink" data-tab="mb_tabs_board">micro:bit</a></li>';
    html += '<li><a href="#mb_tabs_accelerometer" class="mb-tablink" data-tab="mb_tabs_accelerometer">Акселерометр</a></li>';
    html += '<li><a href="#mb_tabs_compass" class="mb-tablink" data-tab="mb_tabs_compass">Компас</a></li>';
    html += '<li><a href="#mb_tabs_pins" class="mb-tablink" data-tab="mb_tabs_pins">Контакти I/O</a></li>';
    html += '<li><a href="#mb_tabs_thermometer" class="mb-tablink" data-tab="mb_tabs_thermometer">Термометр</a></li>';
    html += '<li><a href="#mb_tabs_radio" class="mb-tablink" data-tab="mb_tabs_radio">Радіо</a></li>';
    html += '</ul>';

    html += '<div id="mb_tabs_board" class="mb-tabpane">';
    html += '  <div id="microbit" style="position:relative;">';
    html += '    <div id="mb_btn_A" class="mb_btn" title="A" style="cursor:pointer;"></div>';
    html += '    <div id="mb_btn_B" class="mb_btn" title="B" style="cursor:pointer;"></div>';
    for (var y = 0; y < 5; y++) {
      for (var x = 0; x < 5; x++) {
        html += '<div class="mb_led mb_led_row_' + y + ' mb_led_col_' + x + '" data-x="' + x + '" data-y="' + y + '"></div>';
      }
    }
    html += '  </div>';
    html += '  <div class="mb_info">micro:bit simulator (ЄPython, CPython)</div>';
    html += '</div>';

    html += '<div id="mb_tabs_accelerometer" class="mb-tabpane" style="display:none">';
    html += '  x: <span id="mb_acc_value_x">0</span><input type="range" class="mb_slider" id="mb_acc_slider_x" min="-2000" max="2000" value="0">';
    html += '  y: <span id="mb_acc_value_y">0</span><input type="range" class="mb_slider" id="mb_acc_slider_y" min="-2000" max="2000" value="0">';
    html += '  z: <span id="mb_acc_value_z">-1024</span><input type="range" class="mb_slider" id="mb_acc_slider_z" min="-2000" max="2000" value="-1024">';
    html += '  <h3>Жести</h3>';
    var gestures = ['up','down','left','right','face up','face down','freefall','3g','6g','8g','shake'];
    for (var gi=0; gi<gestures.length; gi++) html += '<button type="button" class="mb_gesture mb_help_link" data-gesture="'+gestures[gi]+'">'+gestures[gi]+'</button> ';
    html += '  <div id="mb_gesture_list"></div>';
    html += '</div>';

    html += '<div id="mb_tabs_compass" class="mb-tabpane" style="display:none">';
    html += '  Heading: <span id="mb_com_value_heading">0</span>°<input type="range" class="mb_slider" id="mb_com_slider_heading" min="0" max="359" value="0">';
    html += '  <div id="mb_compass_pointer" style="width:60px;height:60px;border:2px solid #555;border-radius:50%;margin:8px 0;position:relative;"><div id="mb_compass_needle" style="width:2px;height:26px;background:red;position:absolute;left:29px;top:4px;transform-origin:50% 26px;"></div></div>';
    html += '  x: <span id="mb_com_value_x">0</span><input type="range" class="mb_slider" id="mb_com_slider_x" min="-2000" max="2000" value="0">';
    html += '  y: <span id="mb_com_value_y">0</span><input type="range" class="mb_slider" id="mb_com_slider_y" min="-2000" max="2000" value="0">';
    html += '  z: <span id="mb_com_value_z">0</span><input type="range" class="mb_slider" id="mb_com_slider_z" min="-2000" max="2000" value="0">';
    html += '  <div>Калібровано: <span id="mb_com_calibrated">ні</span> <button type="button" id="mb_com_calibrate">Калібрувати</button> <button type="button" id="mb_com_clear">Скинути</button></div>';
    html += '</div>';

    html += '<div id="mb_tabs_pins" class="mb-tabpane" style="display:none">';
    html += '  <label>Пін: <select id="mb_pin_num"><option>0</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option><option>7</option><option>8</option><option>9</option><option>10</option><option>11</option><option>12</option><option>13</option><option>14</option><option>15</option><option>16</option></select></label>';
    html += '  <div>Значення: <span id="mb_pin_value">0</span></div>';
    html += '  <input type="range" class="mb_slider" id="mb_pin_slider" min="0" max="1023" value="0">';
    html += '  <div id="mb_pin_detail" style="font-size:12px;color:#666;">Аналоговий/цифровий ввід-вивід (симуляція)</div>';
    html += '</div>';

    html += '<div id="mb_tabs_thermometer" class="mb-tabpane" style="display:none">';
    html += '  Температура: <span id="mb_therm_value">20</span>&deg;C <input type="range" class="mb_slider" id="mb_therm_slider" min="-10" max="50" value="20">';
    html += '</div>';

    html += '<div id="mb_tabs_radio" class="mb-tabpane" style="display:none">';
    html += '  <fieldset><legend>Налаштування:</legend>';
    html += '    <label>Канал (0-100): <input id="mb_radio_channel" value="7" size="4"></label> ';
    html += '    <label>Адреса: <input id="mb_radio_address" value="0x75626974" size="10"></label> ';
    html += '    <label>Група (0-255): <input id="mb_radio_group" value="0" size="4"></label> ';
    html += '    <label>Data rate: <select id="mb_radio_rate"><option value="250">RATE_250KBIT</option><option value="1000" selected>RATE_1MBIT</option><option value="2000">RATE_2MBIT</option></select></label>';
    html += '    <button type="button" id="mb_btn_radio_update">Оновити</button>';
    html += '    <div id="mb_radio_status" style="font-size:12px;color:#555;"></div>';
    html += '  </fieldset>';
    html += '  <fieldset><legend>Дані:</legend>';
    html += '    <label>Повідомлення: <input id="mb_radio_message" size="30"></label>';
    html += '    <button type="button" id="mb_btn_radio_send">Надіслати</button>';
    html += '  </fieldset>';
    html += '</div>';
    html += '</div></div>';

    if (global.PythonIDE && PythonIDE.python && PythonIDE.python.output) {
      PythonIDE.python.output(html, true);
    } else {
      var host = document.getElementById('consoleOut') || document.body;
      var div = document.createElement('div'); div.innerHTML = html; host.appendChild(div);
    }

    wireUI();
    render();
  }
  function byId(id){ return document.getElementById(id); }

  function wireUI() {
    // tabs
    var links = document.querySelectorAll('.mb-tablink');
    links.forEach(function(a){
      a.addEventListener('click', function(e){
        e.preventDefault();
        var tab = a.getAttribute('data-tab');
        document.querySelectorAll('.mb-tabpane').forEach(function(p){ p.style.display = 'none'; });
        var pane = byId(tab); if (pane) pane.style.display = 'block';
        links.forEach(function(l){ l.style.fontWeight = 'normal'; });
        a.style.fontWeight = 'bold';
      });
    });

    // buttons A/B
    ['A','B'].forEach(function(name){
      var key = name.toLowerCase();
      var el = byId('mb_btn_' + name);
      if (!el) return;
      var down = function(e){ e.preventDefault(); S.buttons[key].pressed=true; S.buttons[key].was=true; S.buttons[key].presses++; el.classList.add('mb_btn_pressed'); };
      var up = function(e){ e.preventDefault(); S.buttons[key].pressed=false; el.classList.remove('mb_btn_pressed'); };
      el.addEventListener('mousedown', down);
      el.addEventListener('mouseup', up);
      el.addEventListener('mouseleave', up);
      el.addEventListener('touchstart', down, {passive:false});
      el.addEventListener('touchend', up, {passive:false});
    });

    // accelerometer sliders
    function bindSlider(sliderId, valId, obj, key, parseFn) {
      var sl = byId(sliderId), vl = byId(valId);
      if (!sl) return;
      sl.addEventListener('input', function(){ var v=parseFn(sl.value); obj[key]=v; if(vl) vl.textContent = String(v); if(key==='heading') updateCompassNeedle(); });
    }
    bindSlider('mb_acc_slider_x','mb_acc_value_x',S.accel,'x', function(v){return parseInt(v,10)||0;});
    bindSlider('mb_acc_slider_y','mb_acc_value_y',S.accel,'y', function(v){return parseInt(v,10)||0;});
    bindSlider('mb_acc_slider_z','mb_acc_value_z',S.accel,'z', function(v){return parseInt(v,10)||0;});

    // gestures
    document.querySelectorAll('.mb_gesture').forEach(function(btn){
      btn.addEventListener('click', function(){
        var g = btn.getAttribute('data-gesture');
        S.accel.gesture = g;
        S.accel.gestures.push(g);
        var gl = byId('mb_gesture_list'); if (gl) gl.textContent = S.accel.gestures.join(' ');
      });
    });

    // compass
    bindSlider('mb_com_slider_x','mb_com_value_x',S.compass,'x', function(v){return parseInt(v,10)||0;});
    bindSlider('mb_com_slider_y','mb_com_value_y',S.compass,'y', function(v){return parseInt(v,10)||0;});
    bindSlider('mb_com_slider_z','mb_com_value_z',S.compass,'z', function(v){return parseInt(v,10)||0;});
    var hs = byId('mb_com_slider_heading');
    if (hs) hs.addEventListener('input', function(){ S.compass.heading = parseInt(hs.value,10)||0; var hv=byId('mb_com_value_heading'); if(hv) hv.textContent=String(S.compass.heading); updateCompassNeedle(); });
    var cal = byId('mb_com_calibrate');
    if (cal) cal.addEventListener('click', function(){ S.compass.calibrated = true; var c=byId('mb_com_calibrated'); if(c) c.textContent='так'; });
    var clr = byId('mb_com_clear');
    if (clr) clr.addEventListener('click', function(){ S.compass.calibrated = false; var c=byId('mb_com_calibrated'); if(c) c.textContent='ні'; });

    // thermometer
    var ts = byId('mb_therm_slider');
    if (ts) ts.addEventListener('input', function(){ S.temp = parseInt(ts.value,10)||20; var tv=byId('mb_therm_value'); if(tv) tv.textContent=String(S.temp); });

    // pins
    var ps = byId('mb_pin_slider');
    if (ps) ps.addEventListener('input', function(){ var pin = byId('mb_pin_num').value; S.pins[pin] = parseInt(ps.value,10)||0; var pv=byId('mb_pin_value'); if(pv) pv.textContent=String(S.pins[pin]); });
    var pn = byId('mb_pin_num');
    if (pn) pn.addEventListener('change', function(){ var pin=pn.value; var v=S.pins[pin]||0; if(ps) ps.value=String(v); var pv=byId('mb_pin_value'); if(pv) pv.textContent=String(v); });

    // radio
    var ru = byId('mb_btn_radio_update');
    if (ru) ru.addEventListener('click', function(){ applyRadioConfigFromUI(); setRadioStatus('Налаштування оновлено'); });
    var rs = byId('mb_btn_radio_send');
    if (rs) rs.addEventListener('click', function(){
      if (!S.radio.on) { setRadioStatus('Радіо вимкнено (radio.on())'); return; }
      var msg = (byId('mb_radio_message')||{}).value || '';
      S.radio.rx.push({type:'str', value: msg, rssi:-50, ts:Date.now()});
      setRadioStatus('Повідомлення додано в чергу прийому');
    });
  }

  function updateCompassNeedle(){
    var n = byId('mb_compass_needle');
    if (n) n.style.transform = 'rotate(' + (S.compass.heading||0) + 'deg)';
    var hv=byId('mb_com_value_heading'); if(hv) hv.textContent=String(S.compass.heading||0);
  }

  function setRadioStatus(msg){ var el=byId('mb_radio_status'); if(el) el.textContent=msg; }
  function getNum(id, def){ var el=byId(id); if(!el) return def; var v=parseInt(el.value,10); return isNaN(v)?def:v; }
  function applyRadioConfigFromUI(){
    S.radio.config.channel = Math.max(0, Math.min(83, getNum('mb_radio_channel',7)));
    S.radio.config.group = Math.max(0, Math.min(255, getNum('mb_radio_group',0)));
    var addr = (byId('mb_radio_address')||{}).value || '0x75626974';
    try { S.radio.config.address = parseInt(addr,16) || S.radio.config.address; } catch(e){}
    var rate = getNum('mb_radio_rate',1);
    S.radio.config.data_rate = (rate===250?2:(rate===2000?0:1));
  }
  function render() {
    if (!S) return;
    for (var y = 0; y < 5; y++) {
      for (var x = 0; x < 5; x++) {
        var el = document.querySelector('.mb_led_row_' + y + '.mb_led_col_' + x);
        if (!el) continue;
        var v = S.on ? (S.pixels[y * 5 + x] || 0) : 0;
        var op = v <= 0 ? 0 : (0.15 + (v / 9) * 0.85);
        el.style.background = v > 0 ? 'rgba(255,40,40,' + op.toFixed(3) + ')' : '';
        el.style.boxShadow = v > 0 ? '0 0 ' + (2 + v) + 'px rgba(255,40,40,' + (op*0.8).toFixed(3) + ')' : '';
      }
    }
  }
  function clearPixels(){ for (var i=0;i<25;i++) S.pixels[i]=0; }
  function showImageStr(s){
    var rows = String(s).replace(/:/g,'\n').trim().split(/\n/);
    clearPixels();
    for (var y=0; y<5 && y<rows.length; y++) {
      var row = rows[y];
      for (var x=0; x<5 && x<row.length; x++) {
        var v = parseInt(row[x],10);
        S.pixels[y*5+x] = isNaN(v)?0:Math.max(0,Math.min(9,v));
      }
    }
    render();
  }

  var FONT = {
    ' ':["000","000","000","000","000"],'A':["090","909","999","909","909"],'B':["990","909","990","909","990"],
    'C':["099","900","900","900","099"],'D':["990","909","909","909","990"],'E':["999","900","990","900","999"],
    'F':["999","900","990","900","900"],'G':["099","900","909","909","099"],'H':["909","909","999","909","909"],
    'I':["999","090","090","090","999"],'J':["099","009","009","909","090"],'K':["909","990","900","990","909"],
    'L':["900","900","900","900","999"],'M':["909","999","999","909","909"],'N':["909","999","999","999","909"],
    'O':["090","909","909","909","090"],'P':["990","909","990","900","900"],'Q':["090","909","909","999","099"],
    'R':["990","909","990","909","909"],'S':["099","900","090","009","990"],'T':["999","090","090","090","090"],
    'U':["909","909","909","909","099"],'V':["909","909","909","090","090"],'W':["909","909","999","999","909"],
    'X':["909","090","090","090","909"],'Y':["909","909","090","090","090"],'Z':["999","009","090","900","999"],
    '0':["090","909","909","909","090"],'1':["090","990","090","090","999"],'2':["990","009","090","900","999"],
    '3':["990","009","090","009","990"],'4':["909","909","999","009","009"],'5':["999","900","990","009","990"],
    '6':["099","900","990","909","090"],'7':["999","009","090","090","090"],'8':["090","909","090","909","090"],
    '9':["090","909","099","009","090"],'!':["090","090","090","000","090"],'?':["990","009","090","000","090"],
    '-':["000","000","990","000","000"],'_':["000","000","000","000","999"],'+':["000","090","999","090","000"],
    '=':["000","999","000","999","000"],':':["000","090","000","090","000"],';':["000","090","000","090","900"],
    '"':["090","090","000","000","000"],"'":["090","000","000","000","000"],'(' :["090","900","900","900","090"],
    ')':["090","009","009","009","090"],'/':["009","009","090","900","900"],'<':["009","090","900","090","009"],
    '>':["900","090","009","090","900"],'*':["909","090","999","090","909"],'#':["090","999","090","999","090"]
  };
  function charToImage(ch){ var g = FONT[String(ch).toUpperCase()]; return (g||["000","000","000","000","000"]).join('\n'); }
  function showText(ch){ showImageStr(charToImage(ch)); }
  function scrollText(text, delayMs){
    var s = String(text); var i = 0;
    function next(){ if (i >= s.length){ clearPixels(); render(); return Promise.resolve(); } showText(s[i]); i++; return new Promise(function(res){ setTimeout(res, Math.max(20, delayMs|0)); }).then(next); }
    return next();
  }

  function reply(id, value){ if (!global.PyBridge || !PyBridge.uiReply) return Promise.resolve(); return PyBridge.uiReply('microbit', id, value).catch(function(){}); }
  function replyError(id, err){ if (!global.PyBridge || !PyBridge.uiError) return Promise.resolve(); var kind=(err&&err.kind)||'RuntimeError'; var message=(err&&err.message)||String(err||'Помилка'); return PyBridge.uiError('microbit', id, kind, message).catch(function(){}); }

  function waitMs(ms){ return new Promise(function(res){ setTimeout(res, Math.max(0, ms|0)); }); }
  function handle(evt) {
    var op = evt.op, args = evt.args || [], id = evt.id;
    var token = evt.token || null;
    if (token && token !== currentToken) { prepare(token); currentToken = token; }
    else if (token) { currentToken = token; }

    Promise.resolve().then(function () {
      ensureUI();
      switch (op) {
        case 'init': return null;
        // display
        case 'display.scroll': return scrollText(args[0] == null ? '' : String(args[0]), args[1] == null ? 150 : Number(args[1]));
        case 'display.show_image': showImageStr(args[0] || ''); return null;
        case 'display.show_text': showText(args[0] == null ? '' : String(args[0])); return null;
        case 'display.clear': clearPixels(); render(); return null;
        case 'display.set_pixel': { var x=Number(args[0])|0,y=Number(args[1])|0,v=Number(args[2])|0; if(x>=0&&x<5&&y>=0&&y<5) S.pixels[y*5+x]=Math.max(0,Math.min(9,v)); render(); return null; }
        case 'display.get_pixel': { var gx=Number(args[0])|0,gy=Number(args[1])|0; return (gx>=0&&gx<5&&gy>=0&&gy<5)?(S.pixels[gy*5+gx]||0):0; }
        case 'display.on': S.on=true; render(); return null;
        case 'display.off': S.on=false; render(); return null;
        case 'display.is_on': return !!S.on;

        // buttons
        case 'button.is_pressed': { var b=S.buttons[String(args[0]||'a')]; return !!(b&&b.pressed); }
        case 'button.was_pressed': { var bw=S.buttons[String(args[0]||'a')]; if(!bw) return false; var r=bw.was; bw.was=false; return r; }
        case 'button.get_presses': { var bg=S.buttons[String(args[0]||'a')]; if(!bg) return 0; var c=bg.presses; bg.presses=0; return c; }

        // basic
        case 'sleep': return null; // python slept
        case 'temperature': return S.temp;
        case 'running_time': return 0;

        // accelerometer
        case 'accel.get_x': return S.accel.x|0;
        case 'accel.get_y': return S.accel.y|0;
        case 'accel.get_z': return S.accel.z|0;
        case 'accel.current_gesture': return String(S.accel.gesture||'');
        case 'accel.was_gesture': { var name=String(args[0]||''); var i=S.accel.gestures.indexOf(name); if(i>=0){S.accel.gestures.splice(i,1); return true;} return false; }
        case 'accel.get_gestures': { var g=S.accel.gestures.slice(); S.accel.gestures=[]; return g; }

        // compass
        case 'compass.calibrate': S.compass.calibrated=true; {var c=byId('mb_com_calibrated'); if(c) c.textContent='так';} return null;
        case 'compass.is_calibrated': return !!S.compass.calibrated;
        case 'compass.clear_calibration': S.compass.calibrated=false; {var c2=byId('mb_com_calibrated'); if(c2) c2.textContent='ні';} return null;
        case 'compass.get_x': return S.compass.x|0;
        case 'compass.get_y': return S.compass.y|0;
        case 'compass.get_z': return S.compass.z|0;
        case 'compass.heading': return ((S.compass.heading%360)+360)%360;
        case 'compass.get_field_strength': return S.compass.strength|0;

        // pins
        case 'pin.read_analog': return Number(S.pins[String(args[0])]||0)|0;
        case 'pin.write_analog': S.pins[String(args[0])] = Number(args[1])|0; return null;
        case 'pin.read_digital': return Number(S.pins[String(args[0])]||0) ? 1 : 0;
        case 'pin.write_digital': S.pins[String(args[0])] = Number(args[1])?1:0; return null;
        case 'pin.is_touched': return !!S.pins['touch_'+String(args[0])];

        // radio
        case 'radio.on': S.radio.on = true; setRadioStatus('Радіо увімкнено'); return null;
        case 'radio.off': S.radio.on = false; setRadioStatus('Радіо вимкнено'); return null;
        case 'radio.reset': S.radio.rx = []; S.radio.on = false; S.radio.config = {length:32,queue:3,channel:7,power:6,address:0x75626974,group:0,data_rate:1}; setRadioStatus('Скинуто'); return null;
        case 'radio.config':
          if (args && args[0] && typeof args[0] === 'object') {
            var cfg = args[0];
            if (cfg.length!=null) S.radio.config.length = cfg.length|0;
            if (cfg.queue!=null) S.radio.config.queue = cfg.queue|0;
            if (cfg.channel!=null) S.radio.config.channel = cfg.channel|0;
            if (cfg.power!=null) S.radio.config.power = cfg.power|0;
            if (cfg.address!=null) S.radio.config.address = cfg.address;
            if (cfg.group!=null) S.radio.config.group = cfg.group|0;
            if (cfg.data_rate!=null) S.radio.config.data_rate = cfg.data_rate|0;
          }
          setRadioStatus('Налаштовано'); return null;
        case 'radio.send':
          // loopback to own queue for simple local testing
          if (S.radio.on) S.radio.rx.push({type:'str', value:String(args[0]||''), rssi:-42, ts:Date.now()});
          return null;
        case 'radio.send_bytes':
          if (S.radio.on) S.radio.rx.push({type:'bytes', value:String(args[0]||''), rssi:-42, ts:Date.now()});
          return null;
        case 'radio.receive': {
          if (!S.radio.rx.length) return null;
          var m = S.radio.rx.shift();
          return m.value;
        }
        case 'radio.receive_bytes': {
          if (!S.radio.rx.length) return null;
          var mb = S.radio.rx.shift();
          return mb.value;
        }
        case 'radio.receive_full': {
          if (!S.radio.rx.length) return null;
          var mf = S.radio.rx.shift();
          return [mf.value, mf.rssi||-50, mf.ts||Date.now()];
        }

        // speech
        case 'speech.say':
        case 'speech.sing':
        case 'speech.pronounce': {
          var text = String(args[0]||'');
          S.speech.last = text;
          if (global.speechSynthesis && op === 'speech.say') {
            try { var u = new SpeechSynthesisUtterance(text); global.speechSynthesis.cancel(); global.speechSynthesis.speak(u); } catch(e) {}
          }
          // also show on console for visibility
          if (global.PythonIDE && PythonIDE.python && PythonIDE.python.output) {
            PythonIDE.python.output('<span style="color:#888">[speech] ' + text.replace(/</g,'&lt;') + '</span>\n');
          }
          return null;
        }

        // audio
        case 'audio.play':
        case 'audio.stop':
        case 'audio.is_playing':
          if (op === 'audio.is_playing') return !!S.audio.playing;
          if (op === 'audio.play') {
            S.audio.playing = true;
            // simple beep/ack; real frame-by-frame audio is not supported
            if (global.PythonIDE && PythonIDE.python && PythonIDE.python.output) {
              PythonIDE.python.output('<span style="color:#888">[audio] play</span>\n');
            }
            setTimeout(function(){ S.audio.playing=false; }, 200);
          } else { S.audio.playing = false; }
          return null;

        // uart
        case 'uart.init': return null;
        case 'uart.write': {
          var t = String(args[0]||''); S.uart.buf.push(t);
          if (global.PythonIDE && PythonIDE.python && PythonIDE.python.output) PythonIDE.python.output('<span style="color:#888">[uart] ' + t.replace(/</g,'&lt;') + '</span>');
          return t.length;
        }
        case 'uart.read': return null;
        case 'uart.readline': return null;
        case 'uart.any': return S.uart.buf.length > 0;

        // spi
        case 'spi.init': return null;
        case 'spi.write': return null;
        case 'spi.read': { var n=Number(args[0])||0; var out=[]; for(var k=0;k<n;k++) out.push(0); return out; }
        case 'spi.write_readinto': return null;

        // i2c
        case 'i2c.init': return null;
        case 'i2c.read': { var n2=Number(args[1])||0; var out2=[]; for(var k2=0;k2<n2;k2++) out2.push(0); return out2; }
        case 'i2c.write': return null;

        default:
          throw { kind: 'RuntimeError', message: 'Невідома команда microbit: ' + op };
      }
    }).then(function (value) {
      return reply(id, value);
    }).catch(function (err) {
      return replyError(id, err);
    });
  }

  function stop() { /* keep UI */ }

  function prepare(token) {
    currentToken = token || null;
    var old = document.getElementById('microbit-sim-container');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    S = null;
  }

  global.MicrobitBridge = { handle: handle, stop: stop, prepare: prepare };
})(window);
