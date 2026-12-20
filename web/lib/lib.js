// Мову визначає langloader.js (параметр ?lang=, збережений вибір, мова браузера, інакше en).
// Рядки, які ще не винесені до мовних файлів, є лише українською та англійською: для всіх мов, крім uk, показується англійський варіант.
let selectedLang = (window.EpyLang && window.EpyLang.current) || 'en';
var t;
var wscale =0.5;
/*! @source http://purl.eligrey.com/github/FileSaver.js/blob/master/FileSaver.js */
var saveAs=saveAs||function(e){"use strict";if("undefined"==typeof navigator||!/MSIE [1-9]\./.test(navigator.userAgent)){var t=e.document,n=function(){return e.URL||e.webkitURL||e},o=t.createElementNS("http://www.w3.org/1999/xhtml","a"),r="download"in o,i=function(e){var t=new MouseEvent("click");e.dispatchEvent(t)},a=e.webkitRequestFileSystem,c=e.requestFileSystem||a||e.mozRequestFileSystem,u=function(t){(e.setImmediate||e.setTimeout)(function(){throw t},0)},f="application/octet-stream",s=0,d=500,l=function(t){var o=function(){"string"==typeof t?n().revokeObjectURL(t):t.remove()};e.chrome?o():setTimeout(o,d)},v=function(e,t,n){t=[].concat(t);for(var o=t.length;o--;){var r=e["on"+t[o]];if("function"==typeof r)try{r.call(e,n||e)}catch(i){u(i)}}},p=function(e){return/^\s*(?:text\/\S*|application\/xml|\S*\/\S*\+xml)\s*;.*charset\s*=\s*utf-8/i.test(e.type)?new Blob(["﻿",e],{type:e.type}):e},w=function(t,u,d){d||(t=p(t));var w,y,m,S=this,h=t.type,O=!1,R=function(){v(S,"writestart progress write writeend".split(" "))},b=function(){if((O||!w)&&(w=n().createObjectURL(t)),y)y.location.href=w;else{var o=e.open(w,"_blank");void 0==o&&"undefined"!=typeof safari&&(e.location.href=w)}S.readyState=S.DONE,R(),l(w)},g=function(e){return function(){return S.readyState!==S.DONE?e.apply(this,arguments):void 0}},E={create:!0,exclusive:!1};return S.readyState=S.INIT,u||(u="download"),r?(w=n().createObjectURL(t),o.href=w,o.download=u,void setTimeout(function(){i(o),R(),l(w),S.readyState=S.DONE})):(e.chrome&&h&&h!==f&&(m=t.slice||t.webkitSlice,t=m.call(t,0,t.size,f),O=!0),a&&"download"!==u&&(u+=".download"),(h===f||a)&&(y=e),c?(s+=t.size,void c(e.TEMPORARY,s,g(function(e){e.root.getDirectory("saved",E,g(function(e){var n=function(){e.getFile(u,E,g(function(e){e.createWriter(g(function(n){n.onwriteend=function(t){y.location.href=e.toURL(),S.readyState=S.DONE,v(S,"writeend",t),l(e)},n.onerror=function(){var e=n.error;e.code!==e.ABORT_ERR&&b()},"writestart progress write abort".split(" ").forEach(function(e){n["on"+e]=S["on"+e]}),n.write(t),S.abort=function(){n.abort(),S.readyState=S.DONE},S.readyState=S.WRITING}),b)}),b)};e.getFile(u,{create:!1},g(function(e){e.remove(),n()}),g(function(e){e.code===e.NOT_FOUND_ERR?n():b()}))}),b)}),b)):void b())},y=w.prototype,m=function(e,t,n){return new w(e,t,n)};return"undefined"!=typeof navigator&&navigator.msSaveOrOpenBlob?function(e,t,n){return n||(e=p(e)),navigator.msSaveOrOpenBlob(e,t||"download")}:(y.abort=function(){var e=this;e.readyState=e.DONE,v(e,"abort")},y.readyState=y.INIT=0,y.WRITING=1,y.DONE=2,y.error=y.onwritestart=y.onprogress=y.onwrite=y.onabort=y.onerror=y.onwriteend=null,m)}}("undefined"!=typeof self&&self||"undefined"!=typeof window&&window||this.content);"undefined"!=typeof module&&module.exports?module.exports.saveAs=saveAs:"undefined"!=typeof define&&null!==define&&null!=define.amd&&define([],function(){return saveAs});
// Close dialog
$(document).on("click touchend", ".ui-dialog-titlebar-close", function(e) {
    e.preventDefault();
    // Знайти контейнер діалогу, до якого належить кнопка
    var dialogContainer = $(this).closest(".ui-dialog");
    // Знайти оригінальний DOM-елемент діалогу (всередині контейнера)
    var dialogId = dialogContainer.find(".ui-dialog-content").attr("id");
    // Закрити цей конкретний діалог
    $("#" + dialogId).dialog("close");
});
// Main PythonIDE object
var PythonIDE = {
	dirty: false,
	updateConsoleSize: function() {
		var h = $('#output').height() - $('#headerOut').height();
		if(h < 100) {
			h = 100;
		}
		$('#consoleOut').css({
			'max-height': h + "px"
		});
	},
    // --- Події рядків виконання від CPython (anim/step/debugging) ---
    // Агент надсилає {file, line, vars, paused}; vars: {ім'я: [тип, repr]}.
    onLineEvent: function(evt) {
        if(!evt || !evt.line) return;
        var filename = evt.file || PythonIDE.currentFile;
        if(filename != PythonIDE.currentFile && PythonIDE.files[filename] !== undefined) {
            PythonIDE._curLine = null;
            PythonIDE.editFile(filename, evt.line);
        } else {
            PythonIDE.editor.setCursor(evt.line - 1, 0);
            try { PythonIDE.editor.scrollIntoView({line: evt.line - 1, ch: 0}, 0); } catch(e) {}
        }
        if(PythonIDE._curLine !== null && PythonIDE._curLine !== undefined) {
            PythonIDE.editor.removeLineClass(PythonIDE._curLine, 'background', 'py-current-line');
        }
        PythonIDE.editor.addLineClass(evt.line - 1, 'background', 'py-current-line');
        PythonIDE._curLine = evt.line - 1;
        PythonIDE.lineNumber = evt.line;
        PythonIDE.stepPaused = !!evt.paused;
        if(evt.vars) PythonIDE.renderWatchVars(evt.vars, evt.line);
    },
    renderWatchVars: function(vars, lineno) {
        var rows = '';
        for(var key in vars) {
            var info = vars[key];
            var type = info[0] === 'str' ? 'string' : info[0];
            var val = info[1];
            if(val && val.length > 40) val = val.substring(0, 37) + '...';
            rows += '<tr><td>' + PythonIDE.escapeHtml(key) + '</td><td>' + PythonIDE.escapeHtml(type) + '</td><td>' + PythonIDE.escapeHtml(val) + '</td></tr>';
        }
        var html = '<i id="btnToggleGlobals" class="fa fa-arrows-h"></i> <div id="globals"><h3 data-i18n="global_vars">Глобальні змінні: </h3><table><tr><th>Ім\'я</th><th data-i18n="data_type">Тип даних</th><th data-i18n="variable_values">Значення</th></tr>' + rows + '</table></div>';
        $('#watch').html(html);
        $('#btnToggleGlobals').click(function() {
            PythonIDE.showGlobalVariables = !PythonIDE.showGlobalVariables;
            $('#watch').css({"max-width": PythonIDE.showGlobalVariables ? "30%" : "2em"});
        });
    },
    escapeHtml: function(s) {
        return $('<div/>').text(s == null ? '' : String(s)).html();
    },
	// edit a file
	// filename: string (name of file to edit)
	editFile: function(filename, lineno) {
		filename = filename.replace("./", "");
		if(filename == PythonIDE.projectName + ".py") {
			filename = "mycode.py";
		}
		if(!lineno)
			lineno = 1;
		if(filename != PythonIDE.currentFile) {
			if(undefined === PythonIDE.files[filename]) {
				return;
			}
			if(PythonIDE.files[PythonIDE.currentFile]) {
				PythonIDE.files[PythonIDE.currentFile] = PythonIDE.editor.getValue();
			}
			PythonIDE.currentFile = filename;
			PythonIDE.disableChangeEvent = true;
			PythonIDE.editor.setValue(PythonIDE.files[filename]);
			PythonIDE.disableChangeEvent = false;
			//PythonIDE.editor.focus();
			var extension = filename.match(/(\.[^.]+)/);
			if(extension.length > 1)
				extension = extension[1];
			switch(extension) {
				case '.py':
					PythonIDE.editor.setOption("mode", "python");
				break;
				case '.html':
					PythonIDE.editor.setOption("mode", "htmlmixed");
				break;
				case '.json':
					PythonIDE.editor.setOption("mode", "javascript");
				break;
				case '.css':
					PythonIDE.editor.setOption("mode", "css");
				break;
				case '.js':
					PythonIDE.editor.setOption("mode", "javascript");
					break;
				default:
					PythonIDE.editor.setOption("mode", "");
				break;
			}
			if(PythonIDE.breakpoints[filename]) {
				for (var line in Object.keys(PythonIDE.breakpoints[filename])) {
					PythonIDE.addBreakpoint(filename, line);
				}
			}
			PythonIDE.updateFileTabs();
			PythonIDE.editor.refresh();
		}
		PythonIDE.editor.setCursor(lineno - 1);
		// Файл відкрито — скидаємо прапорець незбережених змін
		PythonIDE.dirty = false;
		// Якщо файл відкрито успішно — закриваємо діалог "Файли"
		if ($("#save").length && $("#save").dialog("isOpen")) {
			$("#save").dialog("close");
		}
	},
	// update the list of files at the top of the screen
	updateFileTabs: function() {
		// Ім'я поточного файлу над редактором (без вкладок)
		var displayCurrent = PythonIDE.currentFile;
		if(displayCurrent == 'mycode.py') {
			displayCurrent = PythonIDE.projectName + ".py";
		}
		$('#current_file_name').text(displayCurrent);
		// Перелік файлів у бічній панелі
		var html = '';
		for(var file in PythonIDE.files){
			var displayName = file;
			if(file == 'mycode.py'){
				displayName = PythonIDE.projectName + ".py";
			}
			var isSelected = (file == PythonIDE.currentFile);
			html += '<div class="sidebar_file_item' + (isSelected ? ' sidebar_file_selected' : '') + '" data-file="' + file + '">';
			html += '<span class="sidebar_file_name">' + displayName + '</span>';
			if(isSelected) {
				html += '<button type="button" class="btn_file_menu"><img src="./media/file-settings.png" alt="⚙" class="file-menu-icon"></button>';
				html += '<div class="file_item_menu" style="display:none">';
				html += '<div class="file_item_menu_option" data-action="rename" data-i18n="menu_rename">' + (selectedLang !== 'uk' ? 'Rename' : 'Перейменувати') + '</div>';
				html += '<div class="file_item_menu_option" data-action="delete" data-i18n="menu_delete_file">' + (selectedLang !== 'uk' ? 'Delete file' : 'Видалити файл') + '</div>';
				html += '</div>';
			}
			html += '</div>';
		}
		// Файли-ресурси проєкту (наприклад, .png), що не редагуються у вкладках,
		// але входять до переліку файлів проєкту
		for(var assetName in PythonIDE.projectAssets) {
			html += '<div class="sidebar_file_item" data-file="' + assetName + '" data-asset="1">';
			html += '<span class="sidebar_file_name">🖼️ ' + assetName + '</span>';
			html += '<button type="button" class="btn_file_menu"><img src="./media/file-settings.png" alt="⚙" class="file-menu-icon"></button>';
			html += '<div class="file_item_menu" style="display:none">';
			html += '<div class="file_item_menu_option" data-action="preview" data-asset="1" data-i18n="menu_preview">' + (selectedLang !== 'uk' ? 'Preview' : 'Переглянути') + '</div>';
			html += '<div class="file_item_menu_option" data-action="rename" data-asset="1" data-i18n="menu_rename">' + (selectedLang !== 'uk' ? 'Rename' : 'Перейменувати') + '</div>';
			html += '<div class="file_item_menu_option" data-action="delete" data-asset="1" data-i18n="menu_delete_file">' + (selectedLang !== 'uk' ? 'Delete file' : 'Видалити файл') + '</div>';
			html += '</div>';
			html += '</div>';
		}
		$('#file_sidebar_list').html(html);
		// Клік по назві файлу в переліку — відкрити його в редакторі
		$('#file_sidebar_list').off('click.sidebarfile').on('click.sidebarfile', '.sidebar_file_name', function(e) {
			e.stopPropagation();
			var $item = $(this).closest('.sidebar_file_item');
			var fileName = $item.attr('data-file');
			if($item.attr('data-asset') === '1') {
				PythonIDE.previewAsset(fileName);
			} else {
				PythonIDE.editFile(fileName);
			}
		});
		// Кнопка "↓" біля обраного файлу — показати/сховати спадне меню
		$('#file_sidebar_list').off('click.filemenu').on('click.filemenu', '.btn_file_menu', function(e) {
			e.stopPropagation();
			var $menu = $(this).siblings('.file_item_menu');
			$('.file_item_menu').not($menu).hide();
			$menu.toggle();
		});
		// Пункти спадного меню: перейменувати / видалити файл
		$('#file_sidebar_list').off('click.filemenuoption').on('click.filemenuoption', '.file_item_menu_option', function(e) {
			e.stopPropagation();
			var $item = $(this).closest('.sidebar_file_item');
			var fileName = $item.attr('data-file');
			var action = $(this).attr('data-action');
			var isAsset = $item.attr('data-asset') === '1';
			$(this).closest('.file_item_menu').hide();
			if(isAsset) {
				if(action === 'preview') {
					PythonIDE.previewAsset(fileName);
				} else if(action === 'rename') {
					PythonIDE.renamingAssetName = fileName;
					$('#txt_file_name').val(fileName);
					$('#file_settings').dialog('open');
				} else if(action === 'delete') {
					delete PythonIDE.projectAssets[fileName];
					PythonIDE.fsDeleteFile(fileName);
					PythonIDE.updateFileTabs();
				}
				return;
			}
			PythonIDE.renamingAssetName = null;
			if(action === 'rename') {
				if(fileName == 'mycode.py') {
					$('#txt_project_name').val(PythonIDE.projectName);
					$('#project_settings').dialog('open');
				} else {
					$('#txt_file_name').val(fileName);
					$('#file_settings').dialog('open');
				}
			} else if(action === 'delete') {
				if(fileName === 'mycode.py') {
					PythonIDE.deleteMainFile();
				} else {
					delete PythonIDE.files[fileName];
					PythonIDE.fsDeleteFile(fileName);
					PythonIDE.editFile("mycode.py");
				}
			}
		});
		// Клік поза меню — закрити всі відкриті спадні меню
		$(document).off('click.closefilemenu').on('click.closefilemenu', function() {
			$('.file_item_menu').hide();
		});
	},
	// видалення файлу mycode.py: якщо в проєкті лишились інші файли,
	// один з них (пріоритетно .py) стає новим mycode.py; інакше створюється порожній
	deleteMainFile: function() {
		delete PythonIDE.files['mycode.py'];
		PythonIDE.fsDeleteFile('mycode.py');
		var remaining = [];
		for(var n in PythonIDE.files) { remaining.push(n); }
		if(remaining.length > 0) {
			var promote = null;
			for(var i = 0; i < remaining.length; i++) {
				if(/\.py$/i.test(remaining[i])) { promote = remaining[i]; break; }
			}
			if(!promote) promote = remaining[0];
			var content = PythonIDE.files[promote];
			delete PythonIDE.files[promote];
			PythonIDE.files['mycode.py'] = content;
			PythonIDE.fsRenameFile(promote, 'mycode.py', content);
			PythonIDE.projectName = promote.replace(/\.[^.]+$/, '');
		} else {
			PythonIDE.files['mycode.py'] = '';
			PythonIDE.projectName = 'mycode';
		}
		PythonIDE.currentFile = 'mycode.py';
		PythonIDE.disableChangeEvent = true;
		PythonIDE.editor.setValue(PythonIDE.files['mycode.py']);
		PythonIDE.disableChangeEvent = false;
		PythonIDE.updateFileTabs();
		PythonIDE.editor.refresh();
	},
	// показати вміст файлу-ресурсу (наприклад, .png) у модальному вікні
	previewAsset: function(name) {
		var dataUrl = PythonIDE.projectAssets[name];
		if(!dataUrl) return;
		var $existing = $('#asset_preview_dialog');
		if($existing.length) { $existing.dialog('destroy'); $existing.remove(); }
		var $dlg = $('<div id="asset_preview_dialog"><img src="' + dataUrl + '" style="max-width:100%;height:auto;display:block;margin:0 auto;"></div>');
		$('body').append($dlg);
		$dlg.dialog({
			title: name,
			modal: true,
			width: 'auto',
			close: function() { $dlg.dialog('destroy'); $dlg.remove(); }
		});
	},
    // Десктопна версія: файли проєкту живуть у PythonIDE.files/projectAssets,
    // на запуск CPython вони записуються у реальну робочу теку, а створені
    // програмою файли після завершення синхронізуються назад (finishRun).
    // Віртуальної ФС jsfs більше немає — методи лишились для сумісності викликів.
    ensureFsToBrowse: function() { return null; },
    fsDeleteFile: function(name) {},
    fsRenameFile: function(oldName, newName, content) {},
	// "Додати до проєкту" — завантажити файл(и) з пристрою користувача
	// до внутрішньої файлової системи, додавши їх назви до переліку файлів проєкту
	addFileToProject: function(file) {
		var name = file.name.replace(/ \(\d+\)\./, ".");
		var ext = (name.split('.').pop() || '').toLowerCase();
		if(!/^(py|txt|json|csv|png)$/.test(ext)) {
			PythonIDE.showHint(selectedLang !== 'uk' ? 'Unsupported file format' : 'Непідтримуваний формат файлу');
			return;
		}
		var reader = new FileReader();
		reader.onload = function(event) {
			var content = event.target.result;
			if(ext === 'png') {
				delete PythonIDE.files[name];
				PythonIDE.projectAssets[name] = content;
			} else {
				delete PythonIDE.projectAssets[name];
				PythonIDE.files[name] = content;
			}
			PythonIDE.updateFileTabs();
			PythonIDE.showHint((selectedLang !== 'uk' ? 'File added: ' : 'Файл додано: ') + name);
		};
		reader.onerror = function() {
			PythonIDE.showHint(selectedLang !== 'uk' ? 'File read error' : 'Помилка читання файлу');
		};
		if(ext === 'png') reader.readAsDataURL(file);
		else reader.readAsText(file);
	},
	// "Зберегти проєкт" — запакувати всі файли проєкту в архів .yepp
	saveProjectZip: function() {
		if(typeof JSZip === 'undefined') {
			PythonIDE.showHint(selectedLang !== 'uk' ? 'Archiving library is not available' : 'Бібліотека архівації недоступна');
			return;
		}
		if(PythonIDE.files[PythonIDE.currentFile] !== undefined) {
			PythonIDE.files[PythonIDE.currentFile] = PythonIDE.editor.getValue();
		}
		var zip = new JSZip();
		var firstName = null;
		for(var f in PythonIDE.files) {
			if(firstName === null) firstName = f;
			var outName = (f === 'mycode.py') ? (PythonIDE.projectName + '.py') : f;
			zip.file(outName, PythonIDE.files[f]);
		}
		for(var a in PythonIDE.projectAssets) {
			if(firstName === null) firstName = a;
			var dataUrl = PythonIDE.projectAssets[a];
			var base64 = (dataUrl.split(',')[1]) || '';
			zip.file(a, base64, {base64: true});
		}
		var baseName = (firstName === null || firstName === 'mycode.py') ? PythonIDE.projectName : firstName.replace(/\.[^.]+$/, '');
		if(!baseName) baseName = PythonIDE.projectName || 'mycode';
		var zipName = baseName + '.yepp';
		zip.generateAsync({type: 'blob'}).then(function(blob) {
			if(window.PyBridge && PyBridge.available()) {
				var reader = new FileReader();
				reader.onload = function() {
					var b64 = String(reader.result).split(',', 2)[1] || '';
					PyBridge.saveBinaryFile(zipName, b64).catch(function(err) { console.error(err); });
				};
				reader.readAsDataURL(blob);
			} else {
				saveAs(blob, zipName);
			}
		}).catch(function(err) {
			console.error(err);
			PythonIDE.showHint(selectedLang !== 'uk' ? 'Failed to save project' : 'Не вдалося зберегти проєкт');
		});
	},
	// "Відкрити проєкт" — розпакувати архів .yepp: текстові файли стають
	// вкладками редактора, .png додаються до внутрішньої файлової системи,
	// усі файли проєкту потрапляють до переліку файлів проєкту
	openProjectZip: function(file) {
		if(typeof JSZip === 'undefined') {
			PythonIDE.showHint(selectedLang !== 'uk' ? 'Archiving library is not available' : 'Бібліотека архівації недоступна');
			return;
		}
		PythonIDE.saveSnapshot();
		var zipBaseName = file.name.replace(/\.yepp$/i, '');
		var reader = new FileReader();
		reader.onload = function(event) {
			JSZip.loadAsync(event.target.result).then(function(zip) {
				var newFiles = {};
				var newAssets = {};
				var promises = [];
				zip.forEach(function(relPath, zipEntry) {
					if(zipEntry.dir) return;
					var name = relPath.split('/').pop();
					var ext = (name.split('.').pop() || '').toLowerCase();
					if(ext === 'png') {
						promises.push(zipEntry.async('base64').then(function(b64) {
							newAssets[name] = 'data:image/png;base64,' + b64;
						}));
					} else if(/^(py|txt|json|csv)$/.test(ext)) {
						promises.push(zipEntry.async('string').then(function(text) {
							newFiles[name] = text;
						}));
					}
				});
				Promise.all(promises).then(function() {
					var mainKey = zipBaseName + '.py';
					if(newFiles[mainKey] !== undefined) {
						newFiles['mycode.py'] = newFiles[mainKey];
						if(mainKey !== 'mycode.py') delete newFiles[mainKey];
						PythonIDE.projectName = zipBaseName;
					} else {
						var pyName = null;
						for(var n in newFiles) { if(/\.py$/i.test(n)) { pyName = n; break; } }
						if(pyName) {
							newFiles['mycode.py'] = newFiles[pyName];
							if(pyName !== 'mycode.py') delete newFiles[pyName];
							PythonIDE.projectName = pyName.replace(/\.py$/i, '');
						} else {
							newFiles['mycode.py'] = '';
							PythonIDE.projectName = zipBaseName || 'mycode';
						}
					}
					PythonIDE.files = newFiles;
					PythonIDE.projectAssets = newAssets;
					PythonIDE.currentFile = 'mycode.py';
					PythonIDE.disableChangeEvent = true;
					PythonIDE.editor.setValue(PythonIDE.files['mycode.py'] || '');
					PythonIDE.disableChangeEvent = false;
					PythonIDE.updateFileTabs();
					PythonIDE.editor.refresh();
					PythonIDE.showHint(selectedLang !== 'uk' ? 'Project loaded' : 'Проєкт завантажено');
				});
			}).catch(function(err) {
				console.error(err);
				PythonIDE.showHint(selectedLang !== 'uk' ? 'Failed to open project' : 'Не вдалося відкрити проєкт');
			});
		};
		reader.onerror = function() {
			PythonIDE.showHint(selectedLang !== 'uk' ? 'File read error' : 'Помилка читання файлу');
		};
		reader.readAsArrayBuffer(file);
	},
	projectName: 'mycode',
	// назва файлу-ресурсу (.png), що зараз перейменовується через діалог
	// #file_settings; null, якщо діалог відкрито для звичайного файлу
	renamingAssetName: null,
	// file currently being edited
	currentFile: 'mycode.py',
	// returns the number of files in the current project
	countFiles: function() {
		var c = 0;
		for(var f in PythonIDE.files) {
			c++;
		}
		return c;
	},
	// stores each of the files in the project
	files: {'mycode.py':''},
	// stores non-editable (binary) project files added via "Додати до проєкту"
	// or restored via "Відкрити проєкт" (e.g. .png), as {filename: dataURL}
	projectAssets: {},
    // (раніше тут був колбек запису файлів браузерного емулятора; тепер CPython пише на реальний диск)
	// message to display in the status bar at the bottom of the screen
	welcomeMessage: selectedLang !== 'uk'
    ? "Press F5 to run the code"
    : "Натисніть F5, щоб виконати код",
	// options are stored in browers's localstorage. Get the value of a specified option
	getOption: function(optionName, defaultValue) {
		if(localStorage && localStorage['OPT_' + optionName])
			return localStorage['OPT_' + optionName]
		return defaultValue;
	},
	// set the value of an option and store it in the browser's localstorage
	setOption: function(optionName, value) {
		localStorage['OPT_' + optionName] = value;
		return value;
	},
	// display text in the status bar
	showHint: function(msg) {
		if(PythonIDE.hideHintTimeout) {
			clearTimeout(PythonIDE.hideHintTimeout);
		}
		PythonIDE.hideHintTimeout = setTimeout(function(){
			delete PythonIDE.hideHintTimeout;
			$('#hintBar').fadeOut();
		}, 5000);
		$('#hintBar').html(msg).show();
	},
    // Форма введення для input() програми під час виконання (CPython чекає stdin).
    showProgramInput: function() {
        if($('#raw_input_holder').length > 0) {
            $('#raw_input').focus();
            return;
        }
        if(!window.PyBridge || !PyBridge.available()) return;
        PythonIDE.python.output('<form id="raw_input_form"><div id="raw_input_holder"><input class="ui-widget ui-state-default ui-corner-all" type="text" style="color:#ff0000;background:none;border:none;outline:none;" name="raw_input" id="raw_input" value="" autocomplete="off"/><button id="raw_input_accept" type="submit" style="border:none;padding:1em;background:none;">OK</button></div></form>');
        function submitInput(ev) {
            ev.preventDefault();
            var val = $('#raw_input').val();
            $('#raw_input_holder').remove();
            PythonIDE.python.output('<span class="console_input">' + PythonIDE.escapeHtml(val) + "</span>\n");
            PyBridge.sendStdin(val).catch(function() {});
        }
        $('#raw_input_accept').button().click(submitInput);
        $('#raw_input_form').submit(submitInput);
        $('#raw_input').focus();
    },
	// maximum number of editor lines (set by a map's codelimit: section)
	codeLimit: null,
	codeLimitWidget: null,
	// Службовий рядок "** кінець коду **" одразу після останнього дозволеного
	// рядка. Це віджет CodeMirror, а не частина документа, тому він не
	// потрапляє у код, що виконується, зберігається чи вбудовується в ланчер.
	// Якщо рядків менше за ліміт, віджет стоїть під останнім рядком із
	// відступом на кількість "порожніх" рядків, тож візуально залишається
	// на позиції (ліміт + 1). Без codelimit рядка немає.
	updateCodeLimitMarker: function() {
		var ed = PythonIDE.editor;
		if(!ed) return;
		if(PythonIDE.codeLimitWidget) {
			PythonIDE.codeLimitWidget.clear();
			PythonIDE.codeLimitWidget = null;
		}
		if(!PythonIDE.codeLimit) return;
		var total = ed.lineCount();
		var anchor = Math.min(total, PythonIDE.codeLimit) - 1;
		var missing = Math.max(0, PythonIDE.codeLimit - total);
		var node = document.createElement('div');
		node.className = 'code_limit_marker';
		node.textContent = '** кінець коду **';
		node.style.cssText = 'color:#ff0000;font-weight:bold;user-select:none;pointer-events:none;';
		node.style.paddingTop = (missing * ed.defaultTextHeight()) + 'px';
		PythonIDE.codeLimitWidget = ed.addLineWidget(anchor, node, {
			coverGutter: false,
			noHScroll: true,
			above: false
		});
	},
	// Перевіряє, чи програма, що буде запущена, довша за обмеження рядків.
	// Якщо так — показує підказку в hintBar і повертає true (запуск заборонено).
	codeLimitExceeded: function() {
		if(!PythonIDE.codeLimit) return false;
		// той самий вибір файлу, що й у runCode()
		var code = PythonIDE.files['mycode.py'];
		var fileParts = PythonIDE.currentFile.split(".");
		if(fileParts.length == 2 && fileParts[1] == "py") {
			code = PythonIDE.files[PythonIDE.currentFile];
		}
		var lines = String(code || '').split("\n").length;
		if(lines <= PythonIDE.codeLimit) return false;
		PythonIDE.showHint(selectedLang !== 'uk'
			? "Program not started: " + lines + " lines, but the limit is " + PythonIDE.codeLimit + ". Remove " + (lines - PythonIDE.codeLimit) + " line(s)."
			: "Програму не запущено: рядків " + lines + ", а обмеження — " + PythonIDE.codeLimit + ". Видаліть зайвих рядків: " + (lines - PythonIDE.codeLimit) + ".");
		return true;
	},
	setCodeLimit: function(limit) {
		var n = parseInt(limit, 10);
		PythonIDE.codeLimit = (isFinite(n) && n > 0) ? Math.floor(n) : null;
		PythonIDE.updateCodeLimitMarker();
		if(PythonIDE.editor) {
			PythonIDE.editor.refresh();
		}
		if(PythonIDE.codeLimit) {
			PythonIDE.showHint(selectedLang !== 'uk'
				? "Code limit: no more than " + PythonIDE.codeLimit + " lines"
				: "Обмеження коду: не більше " + PythonIDE.codeLimit + " рядків");
		}
	},
	sanitize: function(input) {
		return $("<div/>").text(input).html();
	  function replace(match) {
		// allow attributes for images and links except for event handlers
		if(match.match(/^\s*(href|src)/i)) {
			return match.replace(/on[a-z]+\s*=\s*(("[^"]*")|('[^']*'))/i, "");
		}
		return "";
	  }
	  var white="b|i|p|br|a|img";//allowed tags
	  var black="script|object|embed";//complete remove tags
	  var e=new RegExp("(<("+black+")[^>]*>.*<\\/2>|(?!<[\\/]?("+white+")(\\s[^<]*>|[\\/]>|>))<[^<>]*>|(?!<[^<>\\s]+)\\s[^<\\/>]+(?=[\\/>]))", "gi");
	  output = input.replace(e,replace);
		return output;
	},
	// functions and data needed for running theh python code
	python: {
		// --- REPL state ---
		replHistory: (function() {
			try {
				return JSON.parse(localStorage.replHistory || "[]");
			} catch(e) {
				return [];
			}
		})(),
		replHistoryIndex: 0,
		replBuffer: "",
		// Current auto-indent level (in spaces) applied to the next REPL
		// input line while a multi-line block is open.
		replIndent: 0,
		replActive: false,
		// Builds the console's base markup (#consoleOut / #headerOut) if it
		// isn't there yet. This covers opening the output console (e.g. via
		// the "show output" toolbar button) *without* having run any code
		// first - previously the REPL only ever appeared as a side effect of
		// runCode(), so it was missing in that case.
		ensureConsoleReady: function() {
			if($('#consoleOut').length > 0) {
				return;
			}
			var html = '<div id="headerOut"></div>';
			html += '<pre id="consoleOut"><div id="watch"><h2>Variables:</h2></div></pre>';
			$('#output').html(html);
		},
		// Called to (re)create the always-available REPL input line inside the console.
		// Unlike the old implementation, this no longer waits for the running program
		// to finish - it is inserted immediately whenever the console is opened
		// (whether or not a program has ever been run). While a program is
		// actively executing the input line is hidden so it doesn't collide
		// with the program's own output/input; it reappears as soon as
		// execution is idle, paused at a breakpoint, or finished.
		// Safe to call repeatedly: since PythonIDE.python.output() rebuilds the
		// console's innerHTML (which destroys/recreates all its children,
		// including the REPL input), replInit() is also called again after
		// every bit of console output to make sure the input line is always
		// present, empty state aside, and focused.
		replInit: function() {
			PythonIDE.python.ensureConsoleReady();
			var firstInitThisSession = !PythonIDE.python.replActive;
			PythonIDE.python.attachReplHandlers();
			PythonIDE.python.replActive = true;
			if(firstInitThisSession) {
				PythonIDE.python.replBuffer = "";
				PythonIDE.python.replIndent = 0;
				PythonIDE.python.replHistoryIndex = PythonIDE.python.replHistory.length;
			}
			if($('#repl_input').length === 0) {
				var html = '<div id="repl_container">' +
					'<span id="repl_prompt" class="repl_prompt">&gt;&gt;&gt;</span>' +
					'<textarea id="repl_input" rows="1" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off"></textarea>' +
					'</div>';
				PythonIDE.python.output(html);
				// Keep the "..." continuation prompt visible if console output
				// (e.g. from the running program) forced the input line to be
				// recreated while the user was still in the middle of typing a
				// multi-line block.
				if(PythonIDE.python.replBuffer) {
					$('#repl_prompt').text('...');
				}
			}
			// Hide the REPL while the program is actively running (normal/step/
			// anim execution), but keep it available when idle, paused at a
			// breakpoint, or after the program has finished.
			var activelyRunning = PythonIDE.running && PythonIDE.runMode !== "paused";
			if(activelyRunning) {
				$('#repl_container').hide();
			} else {
				$('#repl_container').show();
				$('#repl_input').focus();
			}
		},
		// Bound once, via delegation on the document, so the handlers keep
		// working even though the actual #repl_input element gets destroyed
		// and recreated every time PythonIDE.python.output() runs.
		attachReplHandlers: function() {
			if(PythonIDE.python.replHandlersAttached) {
				return;
			}
			PythonIDE.python.replHandlersAttached = true;
			if($('#repl_style').length === 0) {
				$('head').append(
					'<style id="repl_style">' +
					'#repl_container{display:flex;align-items:flex-start;margin-top:4px;}' +
					'.repl_prompt{color:#8a8a8a;margin-right:6px;flex-shrink:0;white-space:pre;font-family:monospace;line-height:1.4;}' +
					'#repl_input{flex:1;resize:none;overflow:hidden;border:none;outline:none;background:none;' +
						'color:inherit;font-family:monospace;font-size:inherit;line-height:1.4;padding:0;min-height:1.4em;}' +
					'.repl_echo{color:inherit;white-space:pre-wrap;font-family:monospace;}' +
					'.repl_echo .repl_prompt{margin-right:6px;}' +
					'</style>'
				);
			}
			function autoResize(el) {
				el.style.height = 'auto';
				el.style.height = el.scrollHeight + 'px';
			}
			$(document).on('input.repl_input', '#repl_input', function() {
				autoResize(this);
			});
			$(document).on('keydown.repl_input', '#repl_input', function(e) {
				// Tab support: insert spaces instead of moving focus away,
				// so users can type indented blocks (functions, loops, conditions).
				if(e.key === 'Tab') {
					e.preventDefault();
					var start = this.selectionStart;
					var end = this.selectionEnd;
					var val = this.value;
					this.value = val.substring(0, start) + '    ' + val.substring(end);
					this.selectionStart = this.selectionEnd = start + 4;
					autoResize(this);
					return;
				}
				if(e.key === 'ArrowUp' && !e.shiftKey) {
					var beforeCursor = this.value.substring(0, this.selectionStart);
					if(beforeCursor.indexOf('\n') === -1) {
						e.preventDefault();
						PythonIDE.python.replHistoryUp();
					}
					return;
				}
				if(e.key === 'ArrowDown' && !e.shiftKey) {
					var afterCursor = this.value.substring(this.selectionStart);
					if(afterCursor.indexOf('\n') === -1) {
						e.preventDefault();
						PythonIDE.python.replHistoryDown();
					}
					return;
				}
				if(e.key === 'Enter') {
					// Shift+Enter always inserts a newline, so multi-line
					// definitions can be edited freely before running.
					if(e.shiftKey) {
						return;
					}
					e.preventDefault();
					PythonIDE.python.replSubmitLine();
				}
			});
		},
		// Handles what happens when the user presses Enter in the REPL box:
		// either the line is appended to a growing multi-line block (function
		// definitions, loops, if/else, etc.) or, if the block is complete,
		// the whole thing is executed.
		replSubmitLine: function() {
			var $input = $('#repl_input');
			var line = $input.val();
			var wasContinuation = PythonIDE.python.replBuffer.length > 0;
			var newBuffer = wasContinuation ? PythonIDE.python.replBuffer + "\n" + line : line;
			var trimmedLine = line.trim();
			var currentIndent = PythonIDE.python.replIndent || 0;
			// A blank line while still indented inside an open block just
			// dedents one level (4 spaces), like most code editors, instead
			// of always ending the block. Only a blank line back at the top
			// level (no indent left) actually closes and runs the block.
			if(wasContinuation && trimmedLine === '' && currentIndent > 0) {
				PythonIDE.python.replBuffer = newBuffer;
				PythonIDE.python.replIndent = Math.max(0, currentIndent - 4);
				$('#repl_prompt').text('...');
				$input.val(' '.repeat(PythonIDE.python.replIndent));
				$input.css('height', 'auto');
				PythonIDE.python.moveReplCaretToEnd();
				return;
			}
			var needsContinuation = PythonIDE.python.replNeedsContinuation(newBuffer, line, wasContinuation);
			var echoPrompt = wasContinuation ? '...' : '&gt;&gt;&gt;';
			PythonIDE.python.output('<div class="repl_echo"><span class="repl_prompt">' + echoPrompt + '</span> ' + PythonIDE.sanitize(line) + '</div>');
			// output() re-creates #consoleOut's children (including
			// #repl_input, via replInit()), so the $input reference grabbed
			// at the top of this function now points to a detached, dead
			// element. Re-fetch the live one before touching it further.
			$input = $('#repl_input');
			if(needsContinuation) {
				PythonIDE.python.replBuffer = newBuffer;
				// Next line keeps this line's own indent, plus one more
				// level (4 spaces) if this line opens a new block (ends
				// with ":").
				var leading = (line.match(/^[ \t]*/) || [''])[0].length;
				var nextIndent = leading;
				if(/:\s*(#.*)?$/.test(trimmedLine)) {
					nextIndent += 4;
				}
				PythonIDE.python.replIndent = nextIndent;
				$('#repl_prompt').text('...');
				$input.val(' '.repeat(nextIndent));
				$input.css('height', 'auto');
				PythonIDE.python.moveReplCaretToEnd();
				return;
			}
			var codeToRun = newBuffer;
			PythonIDE.python.replBuffer = "";
			PythonIDE.python.replIndent = 0;
			$('#repl_prompt').text('>>>');
			$input.val('');
			$input.css('height', 'auto');
			if(codeToRun.trim().length > 0) {
				PythonIDE.python.replHistory.push(codeToRun);
				if(PythonIDE.python.replHistory.length > 200) {
					PythonIDE.python.replHistory = PythonIDE.python.replHistory.slice(PythonIDE.python.replHistory.length - 200);
				}
				try {
					localStorage.replHistory = JSON.stringify(PythonIDE.python.replHistory);
				} catch(e) {}
				PythonIDE.python.replHistoryIndex = PythonIDE.python.replHistory.length;
				PythonIDE.python.repl(codeToRun);
			}
		},
		// Decides whether the block the user is typing needs another line
		// before it can be run. Supports multi-line function/class definitions,
		// for/while loops and if/elif/else blocks (Python-REPL style: a blank
		// line closes and runs the block), as well as unbalanced
		// brackets/quotes and explicit "\" line continuations.
		replNeedsContinuation: function(buffer, lastLine, wasContinuation) {
			// A blank line always ends a block that is already open.
			if(wasContinuation && lastLine.trim() === '') {
				return false;
			}
			if(PythonIDE.python.replUnbalanced(buffer)) {
				return true;
			}
			if(/\\\s*$/.test(lastLine)) {
				return true;
			}
			var trimmedLast = lastLine.trim();
			if(/:\s*(#.*)?$/.test(trimmedLast)) {
				return true;
			}
			// Already inside a block (e.g. after "def foo():") - keep
			// accepting lines until the user submits a blank line.
			if(wasContinuation) {
				return true;
			}
			return false;
		},
		// Simple bracket/quote balance checker so multi-line literals
		// (lists, dicts, strings spanning several lines, etc.) keep prompting
		// for more input instead of erroring out early.
		replUnbalanced: function(code) {
			var depth = 0;
			var inStr = null;
			for(var i = 0; i < code.length; i++) {
				var c = code[i];
				if(inStr) {
					if(c === '\\') { i++; continue; }
					if(c === inStr) { inStr = null; }
					continue;
				}
				if(c === '"' || c === "'") { inStr = c; continue; }
				if(c === '(' || c === '[' || c === '{') { depth++; }
				if(c === ')' || c === ']' || c === '}') { depth--; }
			}
			return depth > 0 || !!inStr;
		},
		replHistoryUp: function() {
			if(PythonIDE.python.replHistory.length === 0) {
				return;
			}
			if(PythonIDE.python.replHistoryIndex > 0) {
				PythonIDE.python.replHistoryIndex--;
			}
			$('#repl_input').val(PythonIDE.python.replHistory[PythonIDE.python.replHistoryIndex]);
			PythonIDE.python.moveReplCaretToEnd();
		},
		replHistoryDown: function() {
			if(PythonIDE.python.replHistoryIndex < PythonIDE.python.replHistory.length - 1) {
				PythonIDE.python.replHistoryIndex++;
				$('#repl_input').val(PythonIDE.python.replHistory[PythonIDE.python.replHistoryIndex]);
			} else {
				PythonIDE.python.replHistoryIndex = PythonIDE.python.replHistory.length;
				$('#repl_input').val('');
			}
			PythonIDE.python.moveReplCaretToEnd();
		},
		moveReplCaretToEnd: function() {
			var el = $('#repl_input')[0];
			if(!el) {
				return;
			}
			el.selectionStart = el.selectionEnd = el.value.length;
			$(el).trigger('input');
		},
        // Виконує код у REPL-процесі CPython (тривалий підпроцес бекенду):
        // окремий вираз друкує repr (як у справжньому REPL), інші — як exec.
        repl: function(code) {
            if(code == undefined) {
                return;
            }
            if(!window.PyBridge || !PyBridge.available()) {
                PythonIDE.python.output('<div class="error">' + PythonIDE.escapeHtml(selectedLang !== 'uk' ? 'The interactive console works only in the desktop app' : 'Інтерактивна консоль працює лише в десктопному застосунку') + '</div>');
                return;
            }
            PyBridge.replEval(code, function(evt) {
                PythonIDE.python.routePyEvent(evt, false);
            }).catch(function(err) {
                PythonIDE.handleError(err && err.message ? err.message : String(err));
            });
        },
		outputListeners: [],
		outputSanitized: function(text, header) {
			PythonIDE.python.output(text, header, true);
		},
		output: function(text, header, sanitized) {
			if(PythonIDE.runningTests)
				return;
			var id = header == undefined?'consoleOut': 'headerOut';            
			var c = document.getElementById(id);
			if(!c) {
				console.error(text);
				return;
			}
			if(sanitized) {
				text = PythonIDE.sanitize(text);
			}
			// The REPL input row (#repl_container) is always the last child
			// of #consoleOut. Since c.innerHTML += text appends the new text
			// AFTER whatever is currently there (including #repl_container),
			// simply concatenating would leave the input row stuck above the
			// newly added output instead of below it. So remove it first;
			// replInit() (called below) will detect it's missing and
			// re-create it at the end again, after the new text.
			if(id === 'consoleOut') {
				var replContainer = document.getElementById('repl_container');
				if(replContainer) {
					replContainer.remove();
				}
			}
			c.innerHTML += text;
			var i = 0;
			while(i < PythonIDE.python.outputListeners.length) {
				var l = PythonIDE.python.outputListeners[i];
				try {
					l(text);
					i++;
				} catch(e) {
					PythonIDE.python.outputListeners.splice(i, 1);
				}
			}
			//var c = c.parentNode.parentNode;
			c.scrollTop = c.scrollHeight;
			// c.innerHTML += text destroys and recreates all of consoleOut's
			// children (including the REPL input line), so make sure it is
			// always put back afterwards. replInserting guards against the
			// recursive call this triggers when it's the REPL box itself
			// being inserted.
			if(id === 'consoleOut' && PythonIDE.python.replActive && !PythonIDE.python.replInserting) {
				PythonIDE.python.replInserting = true;
				PythonIDE.python.replInit();
				PythonIDE.python.replInserting = false;
			}
		},
        // Події CPython (run/repl) -> консоль IDE.
        routePyEvent: function(evt, isRun) {
            if(!evt) return;
            if(evt.t === 'out') {
                var text = evt.d || '';
                if(evt.s === 'stderr') {
                    PythonIDE.python.output('<span class="py-stderr">' + PythonIDE.escapeHtml(text) + '</span>');
                } else {
                    PythonIDE.python.output(PythonIDE.escapeHtml(text));
                }
            } else if(evt.t === 'stdin_wait') {
                PythonIDE.showProgramInput();
            } else if(evt.t === 'line') {
                PythonIDE.onLineEvent(evt);
            }
            // 'done' приходить результатом invoke; 'workdir' ігноруємо.
        },
		clear: function() {
			var c = document.getElementById('consoleOut');
			c.innerHTML = '';
			var c = c.parentNode.parentNode;
			c.scrollTop = c.scrollHeight;
		}
	},
	// used when displaying the contents of global variables that are too large to display on the screeen until clicked on to expand
	watchVariables: {
		expandHandlers:[]
	},
	// stores all code executed on this browser so the user can recover code from a previous session
	vault: localStorage.vault?JSON.parse(localStorage.vault):[],
	// recover code from a previous session in this browser. This is client side only. To save in the cloud, visit create.withcode.uk
	recover: function() {
		PythonIDE.saveSnapshot();
		// HTML-розмітка діалогу визначена статично в index.html (#recover).
		// Тут лише оновлюємо динамічні дані та відкриваємо діалог.
		$('#recover_vault_count').text(PythonIDE.vault.length);
		// Показати останню копію у превʼю одразу при відкритті
		if(PythonIDE.vault.length > 0) {
			var last = PythonIDE.vault[PythonIDE.vault.length - 1];
			var lastFiles = JSON.parse(last.files);
			$('#recover_code_preview').text(lastFiles['mycode.py'] || '');
		}
		$("#save").dialog("close");
		$('#recover').dialog("open").parent().css({'opacity':1.0});
		// Перестворити слайдер (щоб уникнути дублювання після повторного відкриття)
		if($('#slider_recover').hasClass('ui-slider')) {
			$('#slider_recover').slider('destroy');
		}
		$('#slider_recover').slider({
			min: 0,
			max: PythonIDE.vault.length - 1,
			value: PythonIDE.vault.length - 1,
			slide: function(event, ui) {
				var snapshot = PythonIDE.vault[ui.value];
				var d = new Date(snapshot.date);
				PythonIDE.files = JSON.parse(snapshot.files);
				PythonIDE.currentFile = "mycode.py";
				PythonIDE.editor.setValue(PythonIDE.files[PythonIDE.currentFile]);
				PythonIDE.updateFileTabs();
				PythonIDE.editor.setCursor(0);
				// Оновити превʼю коду
				$('#recover_code_preview').text(PythonIDE.files['mycode.py'] || '');
				var hours = d.getHours();
				if(hours == 0) { hours = 12; }
                var days = selectedLang !== 'uk' ? "Sun,Mon,Tue,Wed,Thu,Fri,Sat,Sun".split(",") : "Нд,Пн,Вт,Ср,Чт,Пт,Сб,Нд".split(",");
                var months = selectedLang !== 'uk' ? "Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec".split(",") : "Січ,Лют,Бер,Кві,Тра,Чер,Лип,Серп,Вер,Жовт,Лист,Гру".split(",");
                var dateText = days[d.getDay()] + ' ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
                if (selectedLang !== 'uk' && selectedLang !== 'en') {
                    // Інші мови: назви днів і місяців із локалі браузера
                    try { dateText = d.toLocaleDateString(selectedLang, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'}); } catch (e) {}
                }
				function pad2(s){s = s.toString();return s.length < 2?"0"+s:s;}
				// Оновити дату та час горизонтально
				$('#recover_date_val').text(dateText);
				$('#recover_time_hours').text(pad2(hours));
				$('#recover_time_mins').text(pad2(d.getMinutes()));
			}
		});
		$('#btn_recover_clear').off('click.recover').on('click.recover', function(){
			PythonIDE.vault = [];
			localStorage.vault = JSON.stringify(PythonIDE.vault);
			PythonIDE.recover();
		});
		$('#btn_recover').off('click.recover').on('click.recover', function() {
			$('#recover').dialog("close");
		});
	},
	// save code to the vault (store it in the browser's local storage so it can be recovered at a later date / session)
	saveSnapshot: function(submit) {
		if(submit === undefined) {
			submit = true;
		}
		var snapshot = {date: Date.now(), files: JSON.stringify(PythonIDE.files)};
		while(PythonIDE.vault.length > 50) {
			PythonIDE.vault = PythonIDE.vault.slice(1);
		}
		var match = false;
		for(i = 0; i < PythonIDE.vault.length; i++) {
			if(i == PythonIDE.vault.length - 1 && PythonIDE.vault[i].files == snapshot.files) {
				PythonIDE.vault[i].date = snapshot.date;
				match = true;
			}
		}
		if(!match) {
			PythonIDE.vault.push(snapshot);
		}
		localStorage.vault = JSON.stringify(PythonIDE.vault);
	},
	showGlobalVariables: true,
	hash: "/",
    // run the code in the editor
    // runMode: "anim" (рядок за рядком із затримкою), "step" (покроково),
    // "normal" (уся програма одразу) або "debugging" (зупинка на брейкпоінтах).
    // Виконує справжній CPython через бекенд Tauri (lib/python-bridge.js):
    // GUI-програми (tkinter/turtle/pygame/matplotlib) відкривають рідні вікна ОС.
    runCode: function(runMode) {
        if(runMode == "finished") {
            return;
        }
        // Покрокове виконання / зупинка на брейкпоінті: процес уже запущено,
        // треба лише надіслати сигнал continue.
        if(PythonIDE.running && PythonIDE.stepPaused &&
           (runMode === undefined || runMode === "step" || runMode === "normal" || runMode === "debugging")) {
            PythonIDE.stepPaused = false;
            PythonIDE.showHint(selectedLang !== 'uk' ? "Continuing..." : "Продовження...");
            if(window.PyBridge && PyBridge.available()) {
                PyBridge.sendContinue().catch(function() {});
            }
            return;
        }
        if(PythonIDE.running) {
            PythonIDE.showHint(selectedLang !== 'uk' ? "Program is already running (use Stop to terminate)" : "Програма вже виконується (щоб завершити — кнопка «Стоп»)");
            return;
        }
        if(!PythonIDE.files['mycode.py']) {
            PythonIDE.files['mycode.py'] = '# You need to have a file called mycode.py'
            PythonIDE.updateFileTabs();
        }
        if(!PythonIDE.files[PythonIDE.currentFile]) {
            PythonIDE.currentFile = "mycode.py";
        }
        PythonIDE.aT[PythonIDE.hash].r = Date.now();
        localStorage.aT = JSON.stringify(PythonIDE.aT);
        if(runMode === undefined)
            runMode = PythonIDE.runMode || "normal";
        if(runMode === "paused")
            runMode = "step";
        // Код довший за обмеження рядків (codelimit карти) не запускаємо.
        if(PythonIDE.codeLimitExceeded()) {
            return;
        }
        var mode = runMode;
        if(mode === "normal" && PythonIDE.hasBreakpoints()) {
            mode = "debugging";
        }
        PythonIDE.runMode = runMode;
        PythonIDE.python.outputListeners = [];
        // Закрити всі відкриті діалоги, окрім Консолі (#dlg)
        $(".ui-dialog-content").each(function() {
            if(this.id !== "dlg" && $(this).dialog("instance") && $(this).dialog("isOpen")) {
                $(this).dialog("close");
            }
        });
        PythonIDE.showHint(selectedLang !== 'uk' ? "Program is running..." : "Програма виконується...");
        $('#btn_stopRunning').removeClass('hiddenButton').addClass('visibleButton');
        PythonIDE.files[PythonIDE.currentFile] = PythonIDE.editor.getValue();
        var code = PythonIDE.files['mycode.py'];
        var codeName = "mycode.py";
        var fileParts = PythonIDE.currentFile.split(".");
        if(fileParts.length == 2 && fileParts[1] == "py") {
            code = PythonIDE.files[PythonIDE.currentFile];
            codeName = PythonIDE.currentFile;
        }
        $('#dlg').dialog('option', 'title', codeName);
        PythonIDE.saveSnapshot();
        PythonIDE.python.replActive = false;
        var html = '';
        html += '<div id="headerOut"></div>';
        html += '<pre id="consoleOut"><div id="watch"><h2>Variables:</h2></div></pre>';
        html += '</pre>';
        $('#output').html(html);
        $('#dlg').dialog('open');
        // REPL доступний одразу після відкриття консолі (власний процес CPython).
        PythonIDE.python.replInit();
        if(mode === "step" || mode === "anim" || mode === "debugging") {
            $('#watch').show();
        }
        if(!window.PyBridge || !PyBridge.available()) {
            PythonIDE.python.output('<div class="error">' + PythonIDE.escapeHtml(selectedLang !== 'uk' ? 'Desktop app required: programs are executed by CPython in the ЄPython desktop application.' : 'Потрібен десктопний застосунок: програми виконує CPython у застосунку ЄPython.') + '</div>');
            PythonIDE.running = false;
            PythonIDE.runMode = "finished";
            $('#btn_stopRunning').removeClass('visibleButton').addClass('hiddenButton');
            return;
        }
        var sentFiles = {};
        for(var f in PythonIDE.files) sentFiles[f] = PythonIDE.files[f];
        var sentAssets = {};
        for(var a in PythonIDE.projectAssets) sentAssets[a] = PythonIDE.projectAssets[a];
        var bp = {};
        for(var bf in PythonIDE.breakpoints) {
            var bv = PythonIDE.breakpoints[bf];
            var bnum = parseInt(bf, 10);
            if(bv === true && !isNaN(bnum) && String(bnum) === bf) {
                if(!bp[PythonIDE.currentFile]) bp[PythonIDE.currentFile] = [];
                bp[PythonIDE.currentFile].push(bnum);
            } else if(bv && typeof bv === 'object') {
                var blines = [];
                for(var bl in bv) {
                    var bn = parseInt(bl, 10);
                    if(!isNaN(bn)) blines.push(bn);
                }
                if(blines.length) bp[bf] = blines;
            }
        }
        var animDelay = parseInt(PythonIDE.getOption('stepAnimtime', 500), 10) || 500;
        PythonIDE.running = true;
        PythonIDE.stepPaused = false;
        PythonIDE._curLine = null;
        PyBridge.runPython({
            files: sentFiles,
            assets: sentAssets,
            entry: codeName,
            mode: mode,
            animDelayMs: animDelay,
            breakpoints: bp
        }, function(evt) {
            PythonIDE.python.routePyEvent(evt, true);
        }).then(function(result) {
            PythonIDE.finishRun(result, sentFiles, sentAssets);
        }).catch(function(err) {
            PythonIDE.finishRun(null, sentFiles, sentAssets, err);
        });
    },
    // Завершення запуску: синхронізація файлів, створених/змінених програмою
    // на реальному диску, назад у проєкт IDE.
    finishRun: function(result, sentFiles, sentAssets, err) {
        PythonIDE.running = false;
        PythonIDE.stepPaused = false;
        PythonIDE.runMode = "finished";
        $('#btn_stopRunning').removeClass('visibleButton').addClass('hiddenButton');
        if(PythonIDE._curLine !== null && PythonIDE._curLine !== undefined && PythonIDE.editor) {
            PythonIDE.editor.removeLineClass(PythonIDE._curLine, 'background', 'py-current-line');
            PythonIDE._curLine = null;
        }
        var changedCurrent = false;
        if(result) {
            var rf = result.files || {};
            for(var name in rf) {
                if(sentFiles[name] !== rf[name]) {
                    PythonIDE.files[name] = rf[name];
                    if(name === PythonIDE.currentFile) changedCurrent = true;
                }
            }
            var ra = result.assets || {};
            for(var aname in ra) {
                if((sentAssets || {})[aname] !== ra[aname]) {
                    PythonIDE.projectAssets[aname] = ra[aname];
                }
            }
            var deleted = result.deleted || [];
            for(var i = 0; i < deleted.length; i++) {
                delete PythonIDE.files[deleted[i]];
                delete PythonIDE.projectAssets[deleted[i]];
            }
            if(!PythonIDE.files['mycode.py']) PythonIDE.files['mycode.py'] = '';
            if(!PythonIDE.files[PythonIDE.currentFile]) PythonIDE.currentFile = 'mycode.py';
            if(changedCurrent && PythonIDE.editor) {
                PythonIDE.disableChangeEvent = true;
                PythonIDE.editor.setValue(PythonIDE.files[PythonIDE.currentFile] || '');
                PythonIDE.disableChangeEvent = false;
            }
            PythonIDE.updateFileTabs();
        }
        if(err) {
            PythonIDE.handleError(err && err.message ? err.message : String(err));
        } else if(result && result.code === 0) {
            PythonIDE.showHint(selectedLang !== 'uk' ? "The program has completed execution." : "Програма завершила виконання.");
        } else if(result && result.code === -1) {
            PythonIDE.showHint(selectedLang !== 'uk' ? "Program stopped by user." : "Виконання зупинено користувачем.");
        }
        PythonIDE.python.replInit();
        if($('#repl_input').length) $('#repl_input').focus();
        if(PythonIDE.whenFinished) {
            var wf = PythonIDE.whenFinished;
            PythonIDE.whenFinished = null;
            wf();
        }
    },
    // Зупинити поточний запуск (кнопка «Стоп» / PythonIDE.stop()).
    stopRunning: function() {
        if(window.PyBridge && PyBridge.available()) {
            PyBridge.stopRun().catch(function() {});
        }
        PythonIDE.stepPaused = false;
        PythonIDE.showHint(selectedLang !== 'uk' ? "Stopping program..." : "Зупинення програми...");
    },
    // Помилки рівня мосту/запуску. Трейсбеки самої програми CPython друкує
    // stderr-потоком у консоль (класичний формат CPython).
    handleError: function(err) {
        PythonIDE.running = false;
        PythonIDE.stepPaused = false;
        $('#btn_stopRunning').removeClass('visibleButton').addClass('hiddenButton');
        var text = (err && err.message) ? String(err.message) : String(err == null ? '' : err);
        if(!text) return;
        var html = '<div class="error error-traceback">' + PythonIDE.escapeHtml(text).replace(/File "([^"]+)", line (\d+)/g, function(m, file, num) {
            return 'File "<button class="btn_lineno" data-file="' + file + '" data-line="' + num + '">line ' + num + '</button>"';
        }) + '</div>';
        PythonIDE.python.output(html);
        $('.btn_lineno').off('click.lineno').on('click.lineno', function(e) {
            var b = $(this);
            PythonIDE.editFile(b.data('file'), parseInt(b.data('line'), 10));
        });
    },
	// not used in client side code
	showShare: function(){
		if(!PythonIDE.shareMode)
			PythonIDE.shareMode = "code";
		var r = /\/python\/([\d\w]+)/;
		$('#share').dialog("open");
	},
	downloadFile: function() {
		var file_name = PythonIDE.currentFile;
		if (file_name === 'mycode.py') {
			file_name = PythonIDE.projectName + ".py";
		}
		// Заповнити поле імені файлу та відкрити діалог підтвердження
		$('#save_confirm_name').val(file_name);
		$('#save_confirm').dialog({
			modal: true,
			width: 380,
			resizable: false,
			closeOnEscape: true,
			buttons: [
				{
					text: selectedLang !== 'uk' ? 'Save' : 'Зберегти',
					click: function() {
						var chosen_name = $('#save_confirm_name').val().trim() || file_name;
						if(window.PyBridge && PyBridge.available()) {
							PyBridge.saveTextFile(chosen_name, PythonIDE.files[PythonIDE.currentFile]).then(function(path) {
								if(path) {
									PythonIDE.showHint((selectedLang !== 'uk' ? 'Saved: ' : 'Збережено: ') + path);
									PythonIDE.dirty = false;
								}
							}).catch(function(err) { console.error(err); });
						} else {
							var blob = new Blob([PythonIDE.files[PythonIDE.currentFile]], {type: "text/plain", endings: "transparent"});
							saveAs(blob, chosen_name);
							PythonIDE.dirty = false;
						}
						$(this).dialog('close');
					}
				},
				{
					text: selectedLang !== 'uk' ? 'Cancel' : 'Скасувати',
					click: function() {
						$(this).dialog('close');
					}
				}
			]
		}).dialog('open');
		// Зберегти по Enter у полі імені
		$('#save_confirm_name').off('keydown.saveconfirm').on('keydown.saveconfirm', function(e) {
			if (e.key === 'Enter') {
				$('#save_confirm').dialog('widget').find('button:first').trigger('click');
			}
		});
	},
	saveChoice: function() {
		if ($("#save").dialog("isOpen")===false) { 
			$("#save").dialog("open"); }
		else {$("#save").dialog("close"); }	
	},
	// Формує посилання-"ланчер", яке відкриває середовище ЄPython одразу із
	// вбудованим кодом програми (параметр ?code=, значення — base64 від
	// тексту програми). Адреса середовища береться з поточної сторінки, тому
	// ланчер лишається коректним, навіть якщо середовище розміщене за іншою
	// адресою.
	generateLauncherUrl: function() {
		// синхронізуємо останні зміни редактора з мапою файлів
		if (PythonIDE.currentFile) {
			PythonIDE.files[PythonIDE.currentFile] = PythonIDE.editor.getValue();
		}
		var code = (PythonIDE.files && PythonIDE.files['mycode.py'] !== undefined)
			? PythonIDE.files['mycode.py']
			: PythonIDE.editor.getValue();
		var encoded = '';
		try {
			// unescape(encodeURIComponent(...)) — коректно кодує юнікод перед btoa;
			// це точний зворотний бік декодування коду з параметра ?code= вище у файлі.
			encoded = window.btoa(unescape(encodeURIComponent(code || '')));
		} catch (e) {
			console.error('Launcher encode error:', e);
		}
		var baseUrl = PythonIDE.getLauncherBaseUrl();
		return baseUrl + '?code=' + encoded;
	},
	// Базова адреса середовища для ланчерів — береться з поточної сторінки
	// (window.location), а не хардкодиться, щоб посилання лишались коректними,
	// навіть якщо середовище перенесуть на іншу адресу.
	getLauncherBaseUrl: function() {
		return window.location.origin + window.location.pathname;
	},
	// Створює сніпет із поточним кодом програми на dpaste.com і повертає (через
	// callback) ланчер у формі yepython.pp.ua?paste=<код>. Сам файл не кодується
	// у посиланні — лише короткий ідентифікатор сніпета на dpaste.com.
	// expiryDays — термін дії сніпета в днях (1, 7, 30 або 365); за замовчуванням
	// dpaste.com використовує один тиждень.
	createDpasteLauncher: function(expiryDays, callback) {
		// синхронізуємо останні зміни редактора з мапою файлів
		if (PythonIDE.currentFile) {
			PythonIDE.files[PythonIDE.currentFile] = PythonIDE.editor.getValue();
		}
		var code = (PythonIDE.files && PythonIDE.files['mycode.py'] !== undefined)
			? PythonIDE.files['mycode.py']
			: PythonIDE.editor.getValue();

		var formData = new FormData();
		formData.append('content', code || '');
		formData.append('syntax', 'python');
		if (expiryDays) {
			formData.append('expiry_days', String(expiryDays));
		}

		fetch('https://dpaste.com/api/v2/', {
			method: 'POST',
			body: formData
		}).then(function(response) {
			if (!response.ok) { throw new Error('dpaste.com HTTP ' + response.status); }
			return response.text();
		}).then(function(pasteUrl) {
			pasteUrl = (pasteUrl || '').trim();
			// Відповідь API — повна адреса сніпета, напр. "https://dpaste.com/ABCD23456".
			// Із неї беремо лише короткий ідентифікатор для параметра ?paste=.
			var m = /([A-Za-z0-9]+)\/?$/.exec(pasteUrl);
			var pasteId = m ? m[1] : pasteUrl;
			if (!pasteId) { throw new Error('dpaste.com: empty response'); }
			callback(null, PythonIDE.getLauncherBaseUrl() + '?paste=' + encodeURIComponent(pasteId));
		}).catch(function(err) {
			console.error('dpaste.com create error:', err);
			callback(err);
		});
	},
	// Показує модальне вікно з готовим ланчером та кнопкою копіювання у буфер обміну.
	// Користувач обирає спосіб передачі коду:
	//  - base64   — код вбудовується прямо в посилання (?code=...);
	//  - dpaste.com — код зберігається як сніпет на dpaste.com, посилання коротке
	//                 (yepython.pp.ua?paste=<ідентифікатор>).
	showLauncherDialog: function() {
		// Розмітка вікна вже присутня статично в index.html (#launcher_dialog);
		// тут лише підставляються динамічні значення (тексти, що залежать від
		// selectedLang для кнопки копіювання/повідомлень, та базова адреса
		// середовища у підказці) і навішуються обробники подій.
		var $dlg = $('#launcher_dialog');

		var copiedText = selectedLang !== 'uk' ? 'Copied!' : 'Скопійовано!';
		var loadingText = selectedLang !== 'uk' ? 'Creating a snippet on dpaste.com…' : 'Створення сніпета на dpaste.com…';
		var errorText = selectedLang !== 'uk'
			? 'Failed to create a snippet on dpaste.com. Check your internet connection and try again.'
			: 'Не вдалося створити сніпет на dpaste.com. Перевірте з’єднання з інтернетом і спробуйте ще раз.';

		// Підставляємо реальну базову адресу середовища у плейсхолдер підказки
		// (текст самої підказки перекладається через data-i18n).
		var $hint = $('#launcher_hint_text');
		$hint.html($hint.html().replace(/%LAUNCHER_BASE_URL%/g, PythonIDE.getLauncherBaseUrl()));

		// Скидаємо вікно до початкового стану (спосіб base64, приховані опції dpaste)
		$dlg.find('input[name="launcher_mode"][value="base64"]').prop('checked', true);
		$('#launcher_dpaste_options').hide();

		// url зберігається у замиканні й оновлюється при зміні способу/перегенерації,
		// щоб кнопка копіювання завжди копіювала актуальне посилання.
		var url = PythonIDE.generateLauncherUrl();

		function setUrl(newUrl) {
			url = newUrl;
			$('#launcher_url_text').val(url);
		}
		setUrl(url);

		function refreshForMode(mode) {
			if (mode === 'dpaste') {
				var expiryDays = $('#launcher_dpaste_expiry').val();
				$('#launcher_url_text').prop('disabled', true).val(loadingText);
				PythonIDE.createDpasteLauncher(expiryDays, function(err, dpasteUrl) {
					$('#launcher_url_text').prop('disabled', false);
					if (err) {
						setUrl('');
						$('#launcher_url_text').val(errorText);
					} else {
						setUrl(dpasteUrl);
					}
				});
			} else {
				setUrl(PythonIDE.generateLauncherUrl());
			}
		}

		$dlg.dialog({
			modal: true,
			width: Math.min(window.innerWidth * 0.9, 560),
			close: function() { $dlg.dialog('destroy'); $dlg.hide(); }
		});

		// Вікно статичне й лишається у DOM між відкриттями, тому знімаємо
		// попередньо навішені обробники (.off), щоб уникнути дублювання.
		$('#launcher_url_text').off('click.launcher focus.launcher').on('click.launcher focus.launcher', function() { this.select(); });

		$dlg.find('input[name="launcher_mode"]').off('change.launcher').on('change.launcher', function() {
			var mode = $(this).val();
			$('#launcher_dpaste_options').toggle(mode === 'dpaste');
			refreshForMode(mode);
		});

		$('#launcher_dpaste_expiry').off('change.launcher').on('change.launcher', function() {
			// Термін дії змінено — перестворюємо сніпет із новим значенням.
			refreshForMode('dpaste');
		});

		var $copyBtn = $('#btn_copy_launcher');
		// .button() перетворює елемент на jQuery UI кнопку лише один раз —
		// вікно тепер статичне й може відкриватись повторно без перестворення DOM.
		if (!$copyBtn.hasClass('ui-button')) { $copyBtn.button(); }
		$copyBtn.off('click.launcher').on('click.launcher', function() {
			function onCopied() { PythonIDE.showHint(copiedText); }
			if (!url) { return; }
			if (navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(url).then(onCopied).catch(function() {
					PythonIDE.legacyCopy(url);
					onCopied();
				});
			} else {
				PythonIDE.legacyCopy(url);
				onCopied();
			}
		});
	},
	// Резервний спосіб копіювання у буфер обміну для браузерів без Clipboard API.
	legacyCopy: function(text) {
		var $tmp = $('<textarea readonly></textarea>').val(text).css({
			position: 'fixed',
			top: '-1000px',
			left: '-1000px'
		}).appendTo('body');
		$tmp[0].select();
		try { document.execCommand('copy'); } catch (e) { console.error('Copy fallback failed:', e); }
		$tmp.remove();
	},
	breakpoints: {},
	addBreakpoint: function(file, line) {
		if(!PythonIDE.breakpoints[file])
			PythonIDE.breakpoints[file] = {};
		PythonIDE.breakpoints[file][line] = true;
		var b = document.createElement("div");
		b.style.color = "#822";
		b.innerHTML = "●";
		if(PythonIDE.currentFile == file)
			PythonIDE.editor.setGutterMarker(line - 1, "breakpoints", b);
	},
	hasBreakpoints: function(file) {
		return Object.keys(PythonIDE.breakpoints).length > 0;
	},
	clearBreakpoints: function(file) {
		if(PythonIDE.currentFile == file)
			PythonIDE.editor.clearGutter("breakpoints");
		PythonIDE.breakpoints[file] = {};
	},
	removeBreakpoint: function(file, line) {
		delete PythonIDE.breakpoints[file][line];
		if(PythonIDE.currentFile == file)
			PythonIDE.editor.setGutterMarker(line - 1, "breakpoints", null);
	},
	toggleBreakpoint: function(file, line) {
		if(PythonIDE.breakpoints[file] && PythonIDE.breakpoints[file][line]) {
			PythonIDE.removeBreakpoint(file, line);
		} else {
			PythonIDE.addBreakpoint(file, line);
		}
	},
	// event handler that responds when the browser resizes
	autoSize: function(e) {	
				wscale=0.5;		
				let check = false;
				(function(a){if(/(android|bb\d+|meego).+mobile|avantgo|bada\/|blackberry|blazer|compal|elaine|fennec|hiptop|iemobile|ip(hone|od)|iris|kindle|lge |maemo|midp|mmp|mobile.+firefox|netfront|opera m(ob|in)i|palm( os)?|phone|p(ixi|re)\/|plucker|pocket|psp|series(4|6)0|symbian|treo|up\.(browser|link)|vodafone|wap|windows ce|xda|xiino/i.test(a)||/1207|6310|6590|3gso|4thp|50[1-6]i|770s|802s|a wa|abac|ac(er|oo|s\-)|ai(ko|rn)|al(av|ca|co)|amoi|an(ex|ny|yw)|aptu|ar(ch|go)|as(te|us)|attw|au(di|\-m|r |s )|avan|be(ck|ll|nq)|bi(lb|rd)|bl(ac|az)|br(e|v)w|bumb|bw\-(n|u)|c55\/|capi|ccwa|cdm\-|cell|chtm|cldc|cmd\-|co(mp|nd)|craw|da(it|ll|ng)|dbte|dc\-s|devi|dica|dmob|do(c|p)o|ds(12|\-d)|el(49|ai)|em(l2|ul)|er(ic|k0)|esl8|ez([4-7]0|os|wa|ze)|fetc|fly(\-|_)|g1 u|g560|gene|gf\-5|g\-mo|go(\.w|od)|gr(ad|un)|haie|hcit|hd\-(m|p|t)|hei\-|hi(pt|ta)|hp( i|ip)|hs\-c|ht(c(\-| |_|a|g|p|s|t)|tp)|hu(aw|tc)|i\-(20|go|ma)|i230|iac( |\-|\/)|ibro|idea|ig01|ikom|im1k|inno|ipaq|iris|ja(t|v)a|jbro|jemu|jigs|kddi|keji|kgt( |\/)|klon|kpt |kwc\-|kyo(c|k)|le(no|xi)|lg( g|\/(k|l|u)|50|54|\-[a-w])|libw|lynx|m1\-w|m3ga|m50\/|ma(te|ui|xo)|mc(01|21|ca)|m\-cr|me(rc|ri)|mi(o8|oa|ts)|mmef|mo(01|02|bi|de|do|t(\-| |o|v)|zz)|mt(50|p1|v )|mwbp|mywa|n10[0-2]|n20[2-3]|n30(0|2)|n50(0|2|5)|n7(0(0|1)|10)|ne((c|m)\-|on|tf|wf|wg|wt)|nok(6|i)|nzph|o2im|op(ti|wv)|oran|owg1|p800|pan(a|d|t)|pdxg|pg(13|\-([1-8]|c))|phil|pire|pl(ay|uc)|pn\-2|po(ck|rt|se)|prox|psio|pt\-g|qa\-a|qc(07|12|21|32|60|\-[2-7]|i\-)|qtek|r380|r600|raks|rim9|ro(ve|zo)|s55\/|sa(ge|ma|mm|ms|ny|va)|sc(01|h\-|oo|p\-)|sdk\/|se(c(\-|0|1)|47|mc|nd|ri)|sgh\-|shar|sie(\-|m)|sk\-0|sl(45|id)|sm(al|ar|b3|it|t5)|so(ft|ny)|sp(01|h\-|v\-|v )|sy(01|mb)|t2(18|50)|t6(00|10|18)|ta(gt|lk)|tcl\-|tdg\-|tel(i|m)|tim\-|t\-mo|to(pl|sh)|ts(70|m\-|m3|m5)|tx\-9|up(\.b|g1|si)|utst|v400|v750|veri|vi(rg|te)|vk(40|5[0-3]|\-v)|vm40|voda|vulc|vx(52|53|60|61|70|80|81|83|85|98)|w3c(\-| )|webc|whit|wi(g |nc|nw)|wmlb|wonu|x700|yas\-|your|zeto|zte\-/i.test(a.substr(0,4))) check = true;})(navigator.userAgent||navigator.vendor||window.opera);
				if (check) {wscale=1;}
		if(e && e.target.localName == "div")
			return;
		// expand editor to fit height of the screen.
		$('.holder').css({height: window.innerHeight - 80});
		$('#dlg,#settings,#login,#share,#recover,#save,#tracker').dialog({
			width: window.innerWidth * wscale,
			height: window.innerHeight
		});
		$('#project_settings,#file_settings').dialog({
			width: window.innerWidth * wscale
		});
		$('#editor').css({top:$('#file_tabs').height() - 20});
		PythonIDE.editor.refresh();
	},
	aT: {},
	stop: function() {
		PythonIDE.stopRunning();
	},
	keyHandlers: [],
	savePreview: {
		start: 0,
		size: 9,
		order: "updated"
	},
	globals: ["abs","delattr","hash","memoryview","set","all","dict","help","min","setattr","any","dir","hex","next","slice","ascii","divmod","id","object","sorted","bin","enumerate","input","oct","staticmethod","bool","eval","int","open","str","breakpoint","exec","isinstance","ord","sum","bytearray","filter","issubclass","pow","super","bytes","float","iter","print","tuple","callable","format","len","property","type","chr","frozenset","list","range","vars","classmethod","getattr","locals","repr","zip","compile","globals","map","reversed","complex","hasattr","max","round"],
	autoComplete: function(cm, option) {
		return new Promise(function(accept) {
			var suggestions = [];
			var keys = {
			};
			var cursor = cm.getCursor(), line = cm.getLine(cursor.line)
	        var start = cursor.ch, end = cursor.ch
	        while (start && /\w/.test(line.charAt(start - 1))) --start;
	        while (end < line.length && /\w/.test(line.charAt(end))) ++end;
	        var preLine = line.slice(0, start).trim();
	        var context = preLine.split(/\b/);
	        var word = line.slice(start, end).toLowerCase();
	        function addSuggestion(text, className) {
				if(keys[text] || text.indexOf(word) !== 0)
					return;
				suggestions.push({
	        		text: text,
	        		className: className
	        	});
	        	keys[text] = true;
			}
	        var addMore = true;
	        var last = context[context.length - 1];
	        if(last == ".") {
	        	addMore = false;
	        }
	        if(addMore) {
	        	if(last == "import") {
	        		var builtins = ["tkinter", "turtle", "os", "sys", "math", "re", "random", "time", "json", "csv", "sqlite3", "numpy", "pandas", "matplotlib", "pygame", "PIL", "requests"];
	        		for(var i = 0; i < builtins.length; i++) {
	        			addSuggestion(builtins[i], 'autocomplete-mod');
	        		}
	        		addMore = false;
	        	}
	        }
	        if(addMore) {
		        for(var i = 0; i < PythonIDE.globals.length; i++) {
		        	addSuggestion(PythonIDE.globals[i], 'autocomplete-builtin');
		        }
		    }
		    var code = PythonIDE.editor.getValue();
	        if(addMore) {
	        	var r = /\b([A-Za-z_0-9]+)\b\s*=/g;
		        var v;
		        while(v = r.exec(code)) {
		        	addSuggestion(v[1], 'autocomplete-var');
		        }
		        r = /^\s*def\s+([A-Za-z0-9_]+)/gm;
		        while(v = r.exec(code)) {
		        	addSuggestion(v[1], 'autocomplete-def');
		        }	
	        }
	        suggestions.sort(function(a,b) {
	        	return (a.text > b.text)? 1:-1;
	        });
			return accept({
				list: suggestions,
				from: CodeMirror.Pos(cursor.line, start),
				to: CodeMirror.Pos(cursor.line, end)
			});
		});
	},
	init: function(style) {
        // Файли проєкту — у PythonIDE.files (реальний диск — під час запуску CPython).
		$('#hintBar').click(function() {
			clearTimeout(PythonIDE.hideHintTimeout);
			delete PythonIDE.hideHintTimeout;
			$('#hintBar').fadeOut();
		});	
		var $form = $('.box');
		function loadFile(file) {
			PythonIDE.saveSnapshot();
			if (file.name.match(/\.(txt|py|json)$/)) {
				var reader = new FileReader();
				var loadname = file.name.replace(/ \(\d+\)\./, ".");
				reader.onload = function (event) {
					PythonIDE.files[loadname] = event.target.result;
					PythonIDE.currentFile = loadname;
					PythonIDE.editor.setValue(PythonIDE.files[PythonIDE.currentFile]);
					PythonIDE.updateFileTabs();
					PythonIDE.editor.refresh();
					// Файл відкрито — скидаємо прапорець незбережених змін
					PythonIDE.dirty = false;
					// Якщо файл відкрито успішно — закриваємо діалог "Файли"
					if ($("#save").length && $("#save").dialog("isOpen")) {
						$("#save").dialog("close");
					}
				};
				reader.readAsText(file);
			} else {
				if(file.name.match(/\.sb3$/)) {
					PythonIDE.showHint("Спроба прочитати файл sb3");
				} else {
					PythonIDE.showHint("Непідтримуваний формат файлу");	
				}
			}
		}
		const fileBtn = document.getElementById('file-btn');
        fileBtn.addEventListener('change', function(){
				var file = this.files[0];			
			    loadFile(file);  
		});	
		const recoverBtn = document.getElementById('btn_show_recover');
        recoverBtn.addEventListener('click', function(){
				PythonIDE.recover();
		});
		// Кнопка Робота — перемкнути вікно robot-python (відкрити/закрити)
		const robotBtn = document.getElementById('btn_show_robot');
		if (robotBtn) {
			robotBtn.addEventListener('click', function(){
				if (window.PyBridge && PyBridge.available()) {
					// Відкриваємо консоль для відображення виводу Робота
					if ($('#dlg').dialog("isOpen")===false) {
						$('#dlg').dialog("open");
						$('#dlg').dialog('option', 'title', 'Robot');
					}
					PyBridge.showRobot(function(evt) {
						// Маршрутизуємо події виводу Робота до консолі
						if (evt && evt.t === 'out' && evt.d) {
							PythonIDE.python.output(PythonIDE.escapeHtml(evt.d));
						}
					}).then(function(isOpen) {
						// Оновлюємо title кнопки залежно від стану
						if (isOpen) {
							robotBtn.title = selectedLang !== 'uk' ? 'Close Robot window' : 'Закрити вікно Робота';
							robotBtn.setAttribute('data-i18n-title', 'robot_window_close_title');
						} else {
							robotBtn.title = selectedLang !== 'uk' ? 'Open Robot window' : 'Відкрити вікно Робота';
							robotBtn.setAttribute('data-i18n-title', 'robot_window_title');
						}
					}).catch(function(err) {
						console.error('Помилка перемикання Робота:', err);
						PythonIDE.showHint(selectedLang !== 'uk' ? 'Could not toggle Robot window' : 'Не вдалося перемкнути вікно Робота');
					});
				} else {
					PythonIDE.showHint(selectedLang !== 'uk' ? 'Desktop app required' : 'Потрібен десктопний застосунок');
				}
			});
		}
		var r = /\/(python|embed|run)\/(.*)(\?|#)?/;
		var m = r.exec(window.location.pathname);
		if(m && m.length > 2) {
			PythonIDE.hash = m[2];
		}
		if(localStorage.aT) PythonIDE.aT = JSON.parse(localStorage.aT);
		if(!PythonIDE.aT[PythonIDE.hash]) PythonIDE.aT[PythonIDE.hash] = {r:false, v:Date.now(), t:false, s:0, m:0};
		localStorage.aT = JSON.stringify(PythonIDE.aT); 
		$('#btnDownload').button().click(function(e) {
			PythonIDE.downloadFile();
		});		
		// Клік по логотипу — відкрити вікно "Про програму" (About)
		$('#logo').off('click.about').on('click.about', function(e) {
			e.stopPropagation();
			if ($('#about_dialog').length) {
				$('#about_dialog').dialog('open');
			}
		});
		// Подвійний клац по назві поточного файлу — вікно перейменування/видалення
		$('#current_file_name').off('dblclick.currentfile').on('dblclick.currentfile', function(e) {
			e.stopPropagation();
			var fileName = PythonIDE.currentFile;
			if(fileName === 'mycode.py') {
				$('#txt_project_name').val(PythonIDE.projectName);
				$('#project_settings').dialog('open');
			} else {
				$('#txt_file_name').val(fileName);
				$('#file_settings').dialog('open');
			}
		});
		// Кнопка "▸/◂" — показати/сховати бічну панель з переліком файлів
		$('#btn_toggle_file_sidebar').off('click.filesidebar').on('click.filesidebar', function(e) {
			e.stopPropagation();
			var $sidebar = $('#file_sidebar');
			if ($sidebar.is(':visible')) {
				$sidebar.hide();
				$('#holder').removeClass('sidebar_open');
				$(this).text('📁');
			} else {
				$sidebar.show();
				$('#holder').addClass('sidebar_open');
				$(this).text('📂');
			}
			// редактору потрібно перерахувати розміри/скрол після зміни ширини;
			// невелика затримка чекає завершення CSS-переходу
			setTimeout(function() {
				PythonIDE.editor.refresh();
			}, 210);
		});
		// Кнопка "✚" — створити новий файл
		$('#btn_new_file').off('click.newfile').on('click.newfile', function(e) {
			e.stopPropagation();
			var base = 'newfile', ext = '.txt', i = 2;
			var newFile = base + ext;
			while (PythonIDE.files[newFile] !== undefined) {
				newFile = base + i + ext;
				i++;
			}
			PythonIDE.files[newFile] = '';
			PythonIDE.editFile(newFile);
		});
		// Кнопка "📤" — додати файл(и) до проєкту (у внутрішню файлову систему)
		$('#btn_add_file').off('click.addfileproject').on('click.addfileproject', function(e) {
			e.stopPropagation();
			document.getElementById('project_add_input').click();
		});
		document.getElementById('project_add_input').addEventListener('change', function() {
			var files = this.files;
			for(var i = 0; i < files.length; i++) {
				PythonIDE.addFileToProject(files[i]);
			}
			this.value = '';
		});
		// Кнопка "💾" — зберегти проєкт як архів .yepp
		$('#btn_save_project').off('click.saveproject').on('click.saveproject', function(e) {
			e.stopPropagation();
			PythonIDE.saveProjectZip();
		});
		// Кнопка "📂" — відкрити проєкт з архіву .yepp
		$('#btn_open_project').off('click.openproject').on('click.openproject', function(e) {
			e.stopPropagation();
			document.getElementById('project_open_input').click();
		});
		document.getElementById('project_open_input').addEventListener('change', function() {
			var file = this.files[0];
			if(file) PythonIDE.openProjectZip(file);
			this.value = '';
		});
		PythonIDE.showHint(PythonIDE.welcomeMessage);
		window.onresize = PythonIDE.autoSize;
		PythonIDE.updateFileTabs();
		$('#share_tabs').tabs();		
		PythonIDE.editor = CodeMirror(document.getElementById('editor'), {
			value: PythonIDE.files['mycode.py'],
			extraKeys: {"Ctrl-Space": "autocomplete"},
			mode: 'python',
			lineNumbers: true,
			gutters: ["CodeMirror-linenumbers", "breakpoints"],
			styleActiveLine: true,
			inputStyle: "textarea",
			lineWrapping: true,
			searchbox: true,
			hintOptions: {
				hint: PythonIDE.autoComplete
			}
		});
		// Обмеження кількості рядків коду з карти (секція codelimit:).
		// Дозволяємо видалення навіть тоді, коли поточний код довший за ліміт,
		// і не заважаємо програмному setValue (відкриття файлів/проєктів).
		PythonIDE.editor.on("beforeChange", function(cm, change) {
			if(!PythonIDE.codeLimit || change.origin === "setValue") return;
			// Скільки рядків додає зміна: нові переноси мінус видалені.
			var delta = (change.text.length - 1) - (change.to.line - change.from.line);
			if(delta <= 0) return;
			if(cm.lineCount() + delta <= PythonIDE.codeLimit) return;
			change.cancel();
			PythonIDE.showHint(selectedLang !== 'uk'
				? "Code limit: no more than " + PythonIDE.codeLimit + " lines"
				: "Обмеження коду: не більше " + PythonIDE.codeLimit + " рядків");
		});
		// Службовий рядок "** кінець коду **" переставляється після кожної зміни
		// тексту (у т.ч. setValue при перемиканні файлів/відкритті проєкту).
		PythonIDE.editor.on("change", function() {
			PythonIDE.updateCodeLimitMarker();
		});
		PythonIDE.editor.on("gutterClick", function(cm, n) {
		  PythonIDE.toggleBreakpoint(PythonIDE.currentFile, n + 1);
		});
		PythonIDE.editor.addKeyMap({
		"Tab": function (cm) {
			if (cm.somethingSelected()) {
				var sel = PythonIDE.editor.getSelection("\n");
				// Indent only if there are multiple lines selected, or if the selection spans a full line
				if (sel.length > 0 && (sel.indexOf("\n") > -1 || sel.length === cm.getLine(cm.getCursor().line).length)) {
					cm.indentSelection("add");
					return;
				}
			}
			if (cm.options.indentWithTabs)
				cm.execCommand("insertTab");
			else
				cm.execCommand("insertSoftTab");
		},
		"Shift-Tab": function (cm) {
			cm.indentSelection("subtract");
		}
		});
		setTimeout(function() {
			PythonIDE.editor.refresh();
		}, 100);
		if(style != "embed" && style != "run") {
			PythonIDE.editor.focus();
		}
		PythonIDE.editor.on("change", function(e) {
			if(PythonIDE.disableChangeEvent){
				return 0;
			}
			// update breakpoints
			PythonIDE.breakpoints = {};
			for(var n = 0; n < PythonIDE.editor.lineCount(); n++) {
				var info = PythonIDE.editor.lineInfo(n);
				if(info && info.gutterMarkers && info.gutterMarkers.breakpoints) {
					PythonIDE.breakpoints[n+1] = true;
				}
			}
			PythonIDE.files[PythonIDE.currentFile] = PythonIDE.editor.getValue();
			// Позначаємо, що є незбережені зміни
			PythonIDE.dirty = true;
		});
		// Перевірка незбережених змін при закритті вікна
		window.addEventListener('beforeunload', function(e) {
			if (PythonIDE.dirty) {
				// Пропонуємо зберегти код
				var msg = selectedLang !== 'uk'
					? 'You have unsaved changes. Save the code before closing?'
					: 'Є незбережені зміни. Зберегти код перед закриттям?';
				e.preventDefault();
				e.returnValue = msg;
				return msg;
			}
		});
		// Ініціалізація діалогів project_settings і file_settings має відбутися
		// ДО будь-яких викликів dialog('option', ...) — інакше jQuery UI кидає виняток.
		$('#project_settings,#file_settings').dialog({
			autoOpen: false,
			width: window.innerWidth * wscale,
			height: 'auto',
			position: {my: "center top", at: "center top+60", of: window},
			open: function() {
				var $dlg = $(this);
				setTimeout(function() {
					var $input = $dlg.find('input[type="text"]').first();
					$input.trigger('focus').select();
				}, 0);
			},
			close: function() {
				if(this.id === 'file_settings') PythonIDE.renamingAssetName = null;
			}
		}).parent().css({position: "fixed"});
		$('#project_settings').dialog('option', 'buttons', [
			{
				text: selectedLang !== 'uk' ? 'OK' : 'OK',
				click: function() {
					var newProjectName = $('#txt_project_name').val();
					PythonIDE.projectName = newProjectName;
					PythonIDE.updateFileTabs();
					$(this).dialog('close');
				}
			},
			{
				text: selectedLang !== 'uk' ? 'Delete' : 'Видалити',
				icons: { primary: 'ui-icon-trash' },
				click: function() {
					PythonIDE.deleteMainFile();
					$(this).dialog('close');
				}
			},
			{
				text: selectedLang !== 'uk' ? 'Cancel' : 'Скасувати',
				click: function() {
					$(this).dialog('close');
				}
			}
		]);
		$('#txt_project_name').off('keydown.projectsettings').on('keydown.projectsettings', function(e) {
			if (e.key === 'Enter') { $('#btn_project_ok').trigger('click'); }
		});
		$('#file_settings').dialog('option', 'buttons', [
			{
				text: selectedLang !== 'uk' ? 'Rename' : 'Перейменувати',
				click: function() {
					var newFileName = $('#txt_file_name').val();
					if(!newFileName.match(/^[A-Za-z0-9_.]+$/)){
						PythonIDE.showHint(selectedLang !== 'uk' ? "Invalid file name" : "Некоректне ім'я файлу");
						return;
					}
					if(PythonIDE.files[newFileName] || PythonIDE.projectAssets[newFileName] || (PythonIDE.projectName + ".py" == newFileName)) {
						PythonIDE.showHint(selectedLang !== 'uk' ? "A file with that name already exists" : "Файл із такою назвою вже існує");
						return;
					}
					if(PythonIDE.renamingAssetName) {
						// перейменування файлу-ресурсу (наприклад, .png)
						var oldAssetName = PythonIDE.renamingAssetName;
						if(!/\.png$/i.test(newFileName)) {
							PythonIDE.showHint(selectedLang !== 'uk' ? "File name must keep the .png extension" : "Назва файлу має зберігати розширення .png");
							return;
						}
						var assetContent = PythonIDE.projectAssets[oldAssetName];
						delete PythonIDE.projectAssets[oldAssetName];
						PythonIDE.projectAssets[newFileName] = assetContent;
						PythonIDE.fsRenameFile(oldAssetName, newFileName, assetContent);
						PythonIDE.renamingAssetName = null;
						PythonIDE.updateFileTabs();
						$(this).dialog('close');
						return;
					}
					var fileContents = PythonIDE.files[PythonIDE.currentFile];
					var oldFileName = PythonIDE.currentFile;
					delete PythonIDE.files[PythonIDE.currentFile];
					PythonIDE.currentFile = newFileName;
					PythonIDE.files[PythonIDE.currentFile] = fileContents;
					PythonIDE.fsRenameFile(oldFileName, newFileName, fileContents);
					PythonIDE.updateFileTabs();
					$(this).dialog('close');
					PythonIDE.editFile(newFileName);
				}
			},
			{
				text: selectedLang !== 'uk' ? 'Delete' : 'Видалити',
				icons: { primary: 'ui-icon-trash' },
				click: function() {
					if(PythonIDE.renamingAssetName) {
						var assetToDelete = PythonIDE.renamingAssetName;
						delete PythonIDE.projectAssets[assetToDelete];
						PythonIDE.fsDeleteFile(assetToDelete);
						PythonIDE.renamingAssetName = null;
						PythonIDE.updateFileTabs();
						$(this).dialog('close');
						return;
					}
					delete PythonIDE.files[PythonIDE.currentFile];
					PythonIDE.fsDeleteFile(PythonIDE.currentFile);
					PythonIDE.editFile("mycode.py");
					$(this).dialog('close');
				}
			},
			{
				text: selectedLang !== 'uk' ? 'Cancel' : 'Скасувати',
				click: function() {
					PythonIDE.renamingAssetName = null;
					$(this).dialog('close');
				}
			}
		]);
		if(localStorage && !localStorage.options) {
			localStorage.options = {
				codeSize:12,
				outputSize: 12,
				outputTransparency: 0,
				stepAnimtime: 1000
			}
		}
		$('#slider_code_size').slider({
			value: PythonIDE.getOption('codeSize', 12),
			min: 6,
			max: 40,
			slide: function(e, ui) {
				$('#txt_code_size').val(ui.value + "pt");
				$('#editor').css({'font-size':ui.value + 'pt'});
				PythonIDE.setOption('codeSize', ui.value);
			}
		});
		$('#txt_code_size').val(PythonIDE.getOption('codeSize', 12) + "pt");
		$('#editor').css({'font-size':PythonIDE.getOption('codeSize', 12) + 'pt'});
		$('#slider_output_size').slider({
			value: PythonIDE.getOption('outputSize', 12),
			min: 6,
			max: 40,
			slide: function(e, ui) {
				$('#txt_output_size').val(ui.value + "pt");
				$('#output').css({'font-size':ui.value + 'pt'});
				PythonIDE.setOption('outputSize', ui.value)
			}
		});
		$('#txt_output_size').val(PythonIDE.getOption('outputSize', 12) + "pt");
		$('#output').css({'font-size':PythonIDE.getOption('outputSize', 12) + 'pt'});
		$('#slider_output_transparency').slider({
			value: PythonIDE.getOption('outputTransparency', 0),
			min: 0,
			max: 100,
			slide: function(e, ui) {
				$('#txt_output_transparency').val(ui.value + "%");
				$('#dlg').parent().css({'opacity':1 - (ui.value / 100)});
				PythonIDE.setOption('outputTransparency', ui.value);
			}
		});
		$('#txt_output_transparency').val(PythonIDE.getOption('outputTransparency', 0) + "%");
		$('#slider_step_anim_time').slider({
			value: PythonIDE.getOption('stepAnimTime', 500),
			min: 500,
			max: 5000,
			step: 500,
			slide: function(e, ui) {
				$('#txt_step_anim_time').val(ui.value / 1000 + "s");
				PythonIDE.setOption('stepAnimtime', ui.value)
			}
		});
		$('#txt_step_anim_time').val(PythonIDE.getOption('stepAnimTime', 500) + "ms");
		window.onerror=function(err) {
			if(err && err.__proto__ && err.__proto__.tp$name == "SystemExit") {
				PythonIDE.stop();
			} else {
				var msg = err.toString().replace("Uncaught ", "");
				var html = '<div class="error">' + msg + '</div>';
				html += '<fieldset><legend>Stack trace:</legend>';
				if(err.traceback) {
					for(var i = 0; i < err.traceback.length; i++) {
						var t = err.traceback[i];
						if(t.filename == "mycode.py") {
							t.filename = PythonIDE.projectName + ".py";
						}
						html += '<div class="error">' + t.filename + ' <button class="btn_lineno" data-file="' + t.filename + '" data-line="' + t.lineno + '">line ' + t.lineno + '</button></div>';
					}
				} else {
					var t = {
						filename: PythonIDE.currentFile,
						lineno: 1
					}
					var m = msg.match(/line\s+(\d+)/);
					if(m && m.length > 1) {
						t.lineno = m[1];
					}
					if(t.filename == "mycode.py") {
						t.filename = PythonIDE.projectName + ".py";
					}
					html += '<div class="error">' + t.filename + ' <button class="btn_lineno" data-file="' + t.filename + '" data-line="' + t.lineno + '">line ' + t.lineno + '</button></div>';
				}
				html += '</fieldset>';
				PythonIDE.python.output(html);
				$('.btn_lineno').button().click(function(e) {
					var b = $(this);
					var line = b.data('line');
					PythonIDE.editFile(b.data('file'), line);
					$('.CodeMirror-activeline')[0].scrollIntoView({behaviour:"smooth"});
				});
				return true;				
			}
		}
		// Стрілки/пробіл під час виконання коду призначені для ігрових keyHandlers
		// (turtle/pygame тощо), але їх не можна блокувати, якщо фокус зараз у
		// текстовому полі (tkinter Text — <textarea>, Entry — <input>, звичайний
		// <input> тощо) — інакше користувач не може курсором переміщатись/виділяти
		// текст усередині такого віджета.
		function _isEditableTarget(e) {
			var tgt = e.target;
			if (!tgt) return false;
			var tag = tgt.tagName ? tgt.tagName.toLowerCase() : '';
			return tag === 'textarea' || tag === 'input' || tgt.isContentEditable === true;
		}
		$(window).keyup(function(e) {
			if(!PythonIDE.running) {
				PythonIDE.keyHandlers = [];
			} else {
				// space and arrow keys
			    if(!_isEditableTarget(e) && [37, 38, 39, 40].indexOf(e.keyCode) > -1) {
			        e.preventDefault();
			    }
				for(var i = 0; i < PythonIDE.keyHandlers.length; i++) {
					PythonIDE.keyHandlers[i](e);
				}	
			}
		});
		// setup keyboard shortcutts
		$(window).keydown(function(e) {
			if(!PythonIDE.running) {
				PythonIDE.keyHandlers = [];
			} else {
				// space and arrow keys
			    if([37, 38, 39, 40].indexOf(e.keyCode) > -1) {
			        if (!_isEditableTarget(e)) e.preventDefault();
			    } else if (e.keyCode === 116) {
			        e.preventDefault();
			    }
				for(var i = 0; i < PythonIDE.keyHandlers.length; i++) {
					PythonIDE.keyHandlers[i](e);
				}	
			}
			if ((e.which || e.keyCode) == 116) {
					if(e.shiftKey) {
								PythonIDE.runCode("step");
								e.preventDefault();
							} 
					else {
								PythonIDE.runCode("normal");
								e.preventDefault(); }
					};
			if(PythonIDE.resetCode) {
				delete PythonIDE.resetCode;
			}
			if(e.altKey && e.shiftKey && e.keyCode == 83) {
				PythonIDE.showShare();
			}
			if(e.ctrlKey) {
				switch(e.keyCode) {
					case 13: // CTRL + ENTER = run / stop
						PythonIDE.runCode("normal");
						e.preventDefault();
					break;
					case 83: // CTRL + S = save
							if(e.altKey) {
								PythonIDE.downloadFile();
							}			
						e.preventDefault();
						break;
					case 79: // CTRL + O settings
						$('#settings').dialog("open");
						e.preventDefault();
						break;
					case 65: // Ctrl + A Select all
						PythonIDE.editor.execCommand("selectAll");
						PythonIDE.editor.focus();
						e.preventDefault();
						break;
					case 32: // Ctrl + Space show code hint
						//PythonIDE.showCodeHint();
					break;
					default:
					break;
				}
			}
		});
		$('#dlg,#settings,#share,#recover,#save').dialog({
			autoOpen:false,
			width: window.innerWidth * wscale,
			height: window.innerHeight,
			position: {my: "left top", at: "center top", of: window}
		}).parent().css({position: "fixed"});
		// Вікно "Про програму" — фіксований розмір 610×450, по центру
		$('#about_dialog').dialog({
			autoOpen: false,
			width: 610,
			height: 450,
			modal: true,
			position: { my: "center", at: "center", of: window }
		});
		$('#btnShare').button().click(function() {
			PythonIDE.showShare();
		});
		$('#radio_share_mode').buttonset().change(function(e) {
			var id = $('#radio_share_mode :radio:checked').attr('id');
			switch(id) {
				case 'radio_share_mode_code':
					PythonIDE.shareMode = 'code';
				break;
				case 'radio_share_mode_run':
					PythonIDE.shareMode = 'run';
				break;
			}
			PythonIDE.showShare();
		});
		$('#radio_run_mode').buttonset().change(function(e) {
			var id = $('#radio_run_mode :radio:checked').attr('id');
			switch(id) {
				case 'radio_run_mode_all':
					PythonIDE.runMode = "normal";
					$("#btn_run").attr("src", "./media/play.png");
				break;
				case 'radio_run_mode_single':
					PythonIDE.runMode = "step";
					$("#btn_run").attr("src", "./media/step.png");
				break;
				case 'radio_run_mode_anim':
					PythonIDE.runMode = "anim";
				break;
			}
		});
		$('#radio_code_style').buttonset().change(function(e) {
			var id = $('#radio_code_style :radio:checked').attr('id');
			switch(id) {
				case 'radio_code_style_light':
					PythonIDE.editor.setOption("theme", "default");
					$('body').css({'background-color': '#FFF'});
					$('body').removeClass('theme-dark theme-dusk').addClass('theme-light');
					PythonIDE.setOption('code_style', 'light')
				break;
				case 'radio_code_style_dark':
					PythonIDE.editor.setOption("theme", "blackboard");
					$('body').css({'background-color': '#000'});
					$('body').removeClass('theme-light theme-dusk').addClass('theme-dark');
					PythonIDE.setOption('code_style', 'dark')
				break;
				case 'radio_code_style_dusk':
					PythonIDE.editor.setOption("theme", "cobalt");
					$('body').css({'background-color': '#002240'});
					$('body').removeClass('theme-light theme-dark').addClass('theme-dusk');
					PythonIDE.setOption('code_style', 'dusk')
				break;
			}
		});
		$('#radio_code_style_' + PythonIDE.getOption('code_style', 'light')).prop('checked', true).change();
		$('#radio_output_style').buttonset().change(function(e) {
			var id = $('#radio_output_style :radio:checked').attr('id');
			switch(id) {
				case 'radio_output_style_light':
					$('#dlg').css({'background-color': '#FFF','color':'#000'});
					PythonIDE.setOption('output_style', 'light')
				break;
				case 'radio_output_style_dark':
					$('#dlg').css({'background-color': '#222','color':'#CCC'});
					PythonIDE.setOption('output_style', 'dark')
				break;
				case 'radio_output_style_dusk':
					$('#dlg').css({'background-color': '#002240','color':'#CCC'});
					PythonIDE.setOption('output_style', 'dusk')
				break;
			}
		});
		$('#radio_output_style_' + PythonIDE.getOption('output_style', 'dark')).prop('checked', true).change();
		if(localStorage.loadAction) {
			switch(localStorage.loadAction) {
				case 'showShare':
					PythonIDE.showShare();
				break;
				case 'restoreCode':
					var snapshot = PythonIDE.vault.pop()
					if(snapshot) {
						PythonIDE.files = JSON.parse(snapshot.files);
						PythonIDE.currentFile = "mycode.py";
						PythonIDE.editor.setValue(PythonIDE.files[PythonIDE.currentFile]);
						PythonIDE.updateFileTabs();	
					}
				break;
			}
			delete localStorage.loadAction;
			PythonIDE.editor.setCursor(0);
			PythonIDE.editor.focus();
		}
        if(!window.PyBridge || !PyBridge.available()) {
            setTimeout(function() {
                PythonIDE.showHint(selectedLang !== 'uk'
                    ? 'Desktop app required: programs are executed by CPython (Tauri build).'
                    : 'Потрібен десктопний застосунок: програми виконує CPython (збірка Tauri).');
            }, 500);
        }
		// expand editor to fit height of the screen.
		$('.holder').css({height: window.innerHeight - 80});
		$('#footer').css({bottom: 0});
		$('#chk-advanced').checkboxradio();
		if(localStorage.debug) {
			$('#chk-advanced').prop('checked', true).change();
		}
		$('#chk-advanced').change(function(e){
			$('#chk-advanced').checkboxradio('refresh');
			if($('#chk-advanced').prop('checked')){
				localStorage.debug=true;
			} else{
				delete localStorage.debug;
			}
			PythonIDE.updateFileTabs();
			});
		if(style == "run") {
			$('#editor').hide();
			var output = $('#output').detach();
			$('#holder').append(output);
			$('#dlg').remove();
			PythonIDE.whenFinished = function() {
				var link = window.location.href.replace('run/', 'python/');
				var html = '<div><p>This python app was written using create.withcode</p></div>';
				PythonIDE.python.output(html+'<button id="btn_run_again">Run again</button>');
				$('#btn_run_again').button().click(function() {PythonIDE.runCode()});
			}
			PythonIDE.runCode();
		}
		function timeSince(date) {
		  var seconds = Math.floor((new Date() - date) / 1000);
		  var interval = Math.floor(seconds / 31536000);
		  if (interval > 1) {
		    return interval + " years";
		  }
		  interval = Math.floor(seconds / 2592000);
		  if (interval > 1) {
		    return interval + " months";
		  }
		  interval = Math.floor(seconds / 86400);
		  if (interval > 1) {
		    return interval + " days";
		  }
		  interval = Math.floor(seconds / 3600);
		  if (interval > 1) {
		    return interval + " hours";
		  }
		  interval = Math.floor(seconds / 60);
		  if (interval > 1) {
		    return interval + " minutes";
		  }
		  return Math.floor(seconds) + (seconds==1?" second" : " seconds");
		}
		if(PythonIDE.hash && !PythonIDE.forceReset && PythonIDE.aT && PythonIDE.aT[PythonIDE.hash] && PythonIDE.aT[PythonIDE.hash].c) {
			PythonIDE.defaultSavedCode = JSON.stringify(PythonIDE.files);
			if(JSON.stringify(PythonIDE.aT[PythonIDE.hash].c) != PythonIDE.defaultSavedCode) {
				PythonIDE.restored = true;
				PythonIDE.files = PythonIDE.aT[PythonIDE.hash].c;
				PythonIDE.editor.setValue(PythonIDE.files[PythonIDE.currentFile]);
				PythonIDE.updateFileTabs();
                PythonIDE.showHint(selectedLang !== 'uk' ? "Showing the code you last edited " + timeSince(PythonIDE.aT[PythonIDE.hash].t) + " ago" : "Відображається код, який ви редагували востаннє " + timeSince(PythonIDE.aT[PythonIDE.hash].t) + " тому");
				var html = '<img id="btn_reset_code" data-i18n-title="reset_code_title" data-i18n-alt="reset_code_alt" alt="Скинути код до збереженої версії" title="Скинути код" class="toolButton hiddenButton visibleButton" src="./media/reset.png">';
				$("#btn_stopRunning").after(html);
			}
			if(PythonIDE.files['tests.json'] !== undefined) {
				if(typeof PythonIDE.runTests === "function") PythonIDE.runTests();
			}
		}
		$('.toolButton').hover(function(e) {
			// mouse over tool button
			PythonIDE.showHint($('#' + e.currentTarget.id).attr('alt'));
		}, function(e) {
			// mouse out tool button
		}).click(function(e) {
			// tool button click
			switch(e.currentTarget.id) {
				case 'btn_reset_code':
					PythonIDE.resetFiles();
				break;
				case 'btn_edit':
					window.open(window.location.href.replace('embed', 'python').replace('run', 'python'));
				break;
				case 'btn_stopRunning':
					PythonIDE.stopRunning();
				break;
				case 'btn_tools':
					toolsVisible = !toolsVisible;
					if(toolsVisible) {
						$('.toolButton').addClass('visibleButton');
					} else {
						$('.toolButton').removeClass('visibleButton');
					}
				break;
				case 'btn_show_output':
					//$('#btn_group_console').toggleClass('hiddenButtonPanel');					
					if ($('#dlg').dialog("isOpen")===false) { 
									$('#dlg').dialog("open");
									$('#dlg').dialog('option', 'title', 'REPL');
									PythonIDE.python.replInit();
					}
						else {$('#dlg').dialog("close"); }	
				break;
				case 'btn_show_settings':
						if ($('#settings').dialog("isOpen")===false) { 
									$('#settings').dialog("open"); }
						else {$('#settings').dialog("close");$(".ui-dialog-content").dialog("close");}	
				break;
				case 'btn_show_share':
					PythonIDE.saveChoice();
				break;
				case 'btn_run':
						var bimg=$("#btn_run").attr("src");
						if (bimg==="./media/play.png"){PythonIDE.runCode();}
						if (bimg==="./media/step.png"){PythonIDE.runCode("step");}
				break;
			}
		});
		PythonIDE.autoSize();
	},
	resetFiles: function(all) {
		if(PythonIDE.aT && PythonIDE.hash && PythonIDE.aT[PythonIDE.hash] && PythonIDE.defaultSavedCode) {
			PythonIDE.saveSnapshot();
			delete PythonIDE.aT[PythonIDE.hash];
			PythonIDE.aT[PythonIDE.hash] = {r:false, v:Date.now(), t:false, s:0, m:0};
			localStorage.aT = JSON.stringify(PythonIDE.aT);
			PythonIDE.files = JSON.parse(PythonIDE.defaultSavedCode);
			PythonIDE.editor.setValue(PythonIDE.files[PythonIDE.currentFile]);
			PythonIDE.updateFileTabs();
            PythonIDE.showHint(selectedLang !== 'uk' ? "Restore the saved default code. To cancel, use the restore code button." : "Відновити збережений код за замовчуванням. Для скасування скористайтеся кнопкою відновлення коду.");
		}
	},
	// ---- Режим іспиту (?mode=exam) ----
	// Заготовка для кнопок Task / Test / Submit, які показуються вгорі по центру.
	// Поки що кнопки лише відображаються (без підписів, тільки підказки). Щоб
	// додати поведінку, перевизначте ці функції (наприклад, у власному скрипті
	// після завантаження lib.js): PythonIDE.exam.onTask = function () { ... };
	exam: {
		onTask: function() {},
		onTest: function() {},
		onSubmit: function() {}
	}
}
