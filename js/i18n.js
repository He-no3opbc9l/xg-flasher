// UI strings. Elements carry data-i18n="key" (text) or data-i18n-html="key" (markup); code uses t(key, params).
const STR = {
  ru: {
    subtitle: 'Xiegu G106 / G90: прошивка через загрузчик по USB-UART',
    noSerial: 'Нет Web Serial. Нужен Chrome, Edge или Opera на компьютере.',
    insecure: 'Web Serial работает только на https:// или http://localhost.',
    step1: 'Устройство',
    step2: 'Прошивка',
    step3: 'Порт',
    step4: 'Прошить',
    q1: 'Что прошиваем?',
    q2: 'Какую прошивку ставим?',
    q3: 'Выберите порт USB-UART',
    q4: 'Прошивка',
    desc_g106: 'Включение с зажатой ручкой громкости',
    desc_g90main: 'Основной блок. Кнопки не нужны',
    desc_g90disp: 'Передняя панель. Включение с зажатой кнопкой громкости',
    srcReleasesDesc: 'Открытая прошивка из релизов',
    srcFileDesc: '.xgf, .zip или .bin, в том числе заводская',
    g90file: 'Заводские прошивки Xiegu здесь не раздаются: выберите скачанный файл .xgf, .zip или .bin.',
    portHint: 'Адаптер подключён к компьютеру и к блоку. Порт откроется на 115200 8N1.',
    back: '← Назад',
    next: 'Далее →',
    again: 'Прошить ещё',
    target_g106: 'G106',
    target_g90main: 'G90 тело (MainUnit)',
    target_g90disp: 'G90 голова (DispUnit)',
    srcReleases: 'g106-open',
    srcFile: 'Свой файл',
    loadingReleases: 'Загрузка списка релизов…',
    noReleases: 'Список релизов недоступен.',
    latest: 'последний',
    prerelease: 'пре-релиз',
    releaseNotes: 'Описание релиза',
    commit: 'Коммит',
    groupReleases: 'Релизы',
    groupNightly: 'Ночные сборки',
    nightlyNote: 'Ночная сборка — может быть нестабильной.',
    drop: 'Файл .xgf, .zip или .bin',
    choosePort: 'Выбрать порт USB-UART',
    closePort: 'Закрыть порт',
    noPort: 'Порт не выбран.',
    portInfo: 'Порт открыт: {dev}, 115200 8N1',
    flash: 'Прошить',
    cancel: 'Отмена',
    howto_g106: `<ol>
<li>Нажмите <b>Прошить</b> и включите трансивер, удерживая ручку громкости.</li>
<li>После <code>Complete!</code> выключите и включите трансивер.</li>
</ol>`,
    howto_g90main: `<ol>
<li>Трансивер выключен, кабель — на теле.</li>
<li>Нажмите <b>Прошить</b> и затем просто включите трансивер: кнопки не нужны, программа сама прерывает загрузку (можно включить и через минуту).</li>
<li>После <code>Complete!</code> (загрузчик напишет <code>Reboot in…</code>) выключите и включите трансивер.</li>
</ol>`,
    howto_g90disp: `<ol>
<li>Трансивер выключен, кабель — на голове.</li>
<li>Нажмите <b>Прошить</b> и включите трансивер, удерживая кнопку громкости.</li>
<li>После <code>Complete!</code> голова сразу запускает новую прошивку. Выключите и включите трансивер.</li>
</ol>`,
    g90warn: `<b>G90: обновление прошивки стирает память каналов.</b>
<ul>
<li>Версии прошивки головы и тела должны совпадать.</li>
<li>Прошивайте один блок за раз, затем выключите и включите трансивер.</li>
<li>Блок с неверным или повреждённым приложением можно восстановить через загрузчик: он не перезаписывается.</li>
</ul>`,
    bootOut: 'Вывод загрузчика',
    log: 'Журнал',
    notesTitle: 'Примечания',
    notes: `<ul>
<li class="only-g106">Пишется только приложение с <code>0x08020000</code>, загрузчик не трогается. Настройки сохраняются.</li>
<li class="only-g90">Пишется только приложение с <code>0x08004000</code> (первые 16 КБ — загрузчик, он не перезаписывается). Тело и голова — разные МК с разными файлами; прошивайте по одному блоку.</li>
<li>Заводская прошивка: выберите её .xgf или архив .zip.</li>
<li>После обновления загрузчик заново включает защиту чтения (RDP уровня 1, в выводе <code>Apply readout protection</code>) — так и должно быть.</li>
<li class="only-main">Тело: у загрузчика нет кнопочного жеста. После включения он пишет <code>Hit a key to abort booting… 5</code> (5 с), и любой принятый байт открывает меню; программа шлёт байт каждые 150 мс с момента нажатия «Прошить». Пока меню не появилось, штатная программа может печатать свои сообщения (например, <code>G90 … Running</code>) — это не ошибка.</li>
<li class="only-disp">Голова: без кнопки громкости загрузчик пишет <code>Normal boot…</code> и запускает программу. Кабель USB-UART — тот же разъём и выводы, что и у тела: переставляйте его между блоками, по одному.</li>
<li class="only-disp">На части старых голов (серийный номер X04) вход в загрузчик может отличаться от описанного.</li>
</ul>`,
    // dynamic
    fileLoaded: '{name}: {size} байт, SHA-256 {sha}',
    downloading: 'Загрузка {name}…',
    kind_open: 'g106-open',
    kind_stock: 'Заводская прошивка {label}',
    kind_other: 'Неизвестная прошивка {name} (таблица векторов корректна)',
    built: 'собрана {date}',
    warn_looksOther: 'Внимание: образ похож на прошивку для {like}, а выбрано «{name}». Убедитесь, что файл именно для этого блока.',
    rawEncrypted: 'Сырой образ — зашифрован в .xgf здесь же.',
    fromZip: 'Из архива: {name}',
    zipMany: 'В архиве несколько .xgf, взят {name}.',
    err_empty: 'файл пустой',
    err_tooBig: 'файл больше области приложения {name} ({kb} КБ)',
    err_notXgf: 'это не прошивка для «{name}»: после расшифровки нет подходящей таблицы векторов (повреждён или чужой файл)',
    err_looksLike: 'файл не для «{name}»: он похож на прошивку для {like}. Выберите нужное устройство вверху',
    err_wrongUnit: 'это заводская прошивка другого блока ({like}); для «{name}» нужен другой файл',
    err_noXgfInZip: 'в архиве нет файлов .xgf',
    err_sha: 'контрольная сумма не совпала — файл повреждён при загрузке',
    badFile: 'Файл не подходит: {why}',
    st_wait_g106: 'Ожидание загрузчика: включите трансивер, удерживая ручку громкости…',
    st_wait_g90main: 'Ожидание загрузчика: включите трансивер сейчас (без кнопок), программа шлёт байты, чтобы прервать загрузку…',
    st_wait_g90disp: 'Ожидание меню загрузчика: включите трансивер, удерживая кнопку громкости…',
    st_normalBoot: 'Голова загрузилась обычным образом: выключите и включите трансивер, удерживая кнопку громкости, пока не появится меню…',
    st_erasing: 'Загрузчик стирает область приложения…',
    st_sending: 'Отправка прошивки…',
    st_finishing: 'Завершение…',
    done_g106: 'Готово! Выключите трансивер и включите обычным образом.',
    done_g90main: 'Готово! Выключите трансивер и включите обычным образом.',
    done_g90disp: 'Готово! Голова уже запустила новую прошивку; выключите трансивер и включите обычным образом.',
    doneNoComplete: 'Передача прошла, но загрузчик не написал «Complete!». Посмотрите на экран трансивера; при сомнениях прошейте ещё раз.',
    aborted: 'Отменено. Прошивка не завершена — запустите её заново (меню загрузчика доступно всегда).',
    err_timeoutMenu: 'меню загрузчика не появилось за 5 минут, прошивка не отправлялась',
    err_wrongTarget: 'прошивка проверена для другого устройства, чем выбрано',
    err_canceled: 'загрузчик отменил передачу',
    err_noEotAck: 'загрузчик не подтвердил конец передачи',
    err_block: 'блок {n} не принят после 10 попыток',
    portBusy: 'Не удалось открыть порт: он занят другой программой или нет прав доступа ({msg})',
    portLost: 'Порт пропал (адаптер отключён?)',
    error: 'Ошибка: {msg}',
  },
  en: {
    subtitle: 'Xiegu G106 / G90: flashing via the bootloader over USB-UART',
    noSerial: 'No Web Serial. Use Chrome, Edge or Opera on a computer.',
    insecure: 'Web Serial only works on https:// or http://localhost.',
    step1: 'Device',
    step2: 'Firmware',
    step3: 'Port',
    step4: 'Flash',
    q1: 'What are you flashing?',
    q2: 'Which firmware?',
    q3: 'Select the USB-UART port',
    q4: 'Flash',
    desc_g106: 'Power on holding the volume knob',
    desc_g90main: 'Main unit. No buttons needed',
    desc_g90disp: 'Front panel. Power on holding the volume button',
    srcReleasesDesc: 'Open firmware from the releases',
    srcFileDesc: '.xgf, .zip or .bin, stock included',
    g90file: 'Xiegu stock firmware is not hosted here: choose the downloaded .xgf, .zip or .bin file.',
    portHint: 'The adapter is connected to the computer and to the unit. The port opens at 115200 8N1.',
    back: '← Back',
    next: 'Next →',
    again: 'Flash another',
    target_g106: 'G106',
    target_g90main: 'G90 body (MainUnit)',
    target_g90disp: 'G90 head (DispUnit)',
    srcReleases: 'g106-open',
    srcFile: 'Own file',
    loadingReleases: 'Loading the release list…',
    noReleases: 'Release list unavailable.',
    latest: 'latest',
    prerelease: 'pre-release',
    releaseNotes: 'Release notes',
    commit: 'Commit',
    groupReleases: 'Releases',
    groupNightly: 'Nightly builds',
    nightlyNote: 'Nightly build — may be unstable.',
    drop: '.xgf, .zip or .bin file',
    choosePort: 'Select USB-UART port',
    closePort: 'Close port',
    noPort: 'No port selected.',
    portInfo: 'Port open: {dev}, 115200 8N1',
    flash: 'Flash',
    cancel: 'Cancel',
    howto_g106: `<ol>
<li>Press <b>Flash</b> and switch the radio on holding the volume knob.</li>
<li>After <code>Complete!</code> switch the radio off and on.</li>
</ol>`,
    howto_g90main: `<ol>
<li>The radio is switched off, the cable is on the body.</li>
<li>Press <b>Flash</b>, then just switch the radio on: no buttons needed, the flasher interrupts the boot itself (you may switch on a minute later).</li>
<li>After <code>Complete!</code> (the bootloader then prints <code>Reboot in…</code>) switch the radio off and on.</li>
</ol>`,
    howto_g90disp: `<ol>
<li>The radio is switched off, the cable is on the head.</li>
<li>Press <b>Flash</b> and switch the radio on holding the volume button.</li>
<li>After <code>Complete!</code> the head starts the new firmware at once. Switch the radio off and on.</li>
</ol>`,
    g90warn: `<b>G90: a firmware update clears the channel memories.</b>
<ul>
<li>Head and body firmware versions must match.</li>
<li>Flash one unit at a time, then switch the radio off and on.</li>
<li>A unit left with a wrong or bad app can still be recovered through the bootloader: it is never overwritten.</li>
</ul>`,
    bootOut: 'Bootloader output',
    log: 'Log',
    notesTitle: 'Notes',
    notes: `<ul>
<li class="only-g106">Only the application from <code>0x08020000</code> is written, the bootloader is kept. Settings are kept.</li>
<li class="only-g90">Only the application from <code>0x08004000</code> is written (the first 16 KB are the bootloader, it is never overwritten). Body and head are different MCUs with different files; flash one unit at a time.</li>
<li>Stock firmware: choose its .xgf or .zip archive.</li>
<li>After an update the bootloader re-applies readout protection (RDP level 1, <code>Apply readout protection</code> in its output) — that is normal.</li>
<li class="only-main">Body: the bootloader has no button gesture. After power-up it prints <code>Hit a key to abort booting… 5</code> (5 s) and any received byte opens the menu; the flasher sends a byte every 150 ms from the moment you press Flash. Until the menu appears the stock app may print its own status text (e.g. <code>G90 … Running</code>) — not an error.</li>
<li class="only-disp">Head: without the volume button the bootloader prints <code>Normal boot…</code> and starts the app. The USB-UART cable uses the same connector pins as on the body: move it between the units, one at a time.</li>
<li class="only-disp">Some older heads (serial number X04) may enter the bootloader differently from what is described here.</li>
</ul>`,
    fileLoaded: '{name}: {size} bytes, SHA-256 {sha}',
    downloading: 'Downloading {name}…',
    kind_open: 'g106-open',
    kind_stock: 'Stock firmware {label}',
    kind_other: 'Unknown {name} firmware (vector table is valid)',
    built: 'built {date}',
    warn_looksOther: 'Warning: the image looks like firmware for {like}, but "{name}" is selected. Make sure the file is for this unit.',
    rawEncrypted: 'Raw image — encrypted to .xgf right here.',
    fromZip: 'From the archive: {name}',
    zipMany: 'Several .xgf in the archive, using {name}.',
    err_empty: 'the file is empty',
    err_tooBig: 'the file is larger than the {name} application area ({kb} KB)',
    err_notXgf: 'not firmware for "{name}": no matching vector table after decryption (damaged or foreign file)',
    err_looksLike: 'the file is not for "{name}": it looks like firmware for {like}. Pick the right target at the top',
    err_wrongUnit: 'this is the official firmware of the other unit ({like}); "{name}" needs a different file',
    err_noXgfInZip: 'no .xgf files in the archive',
    err_sha: 'checksum mismatch — the download is damaged',
    badFile: 'Unusable file: {why}',
    st_wait_g106: 'Waiting for the bootloader menu: switch the radio on holding the volume knob…',
    st_wait_g90main: 'Waiting for the bootloader: switch the radio on now (no buttons), the flasher is sending bytes to interrupt the boot…',
    st_wait_g90disp: 'Waiting for the bootloader menu: switch the radio on holding the volume button…',
    st_normalBoot: 'The head booted normally: switch the radio off and on again holding the volume button until the menu appears…',
    st_erasing: 'The bootloader is erasing the application area…',
    st_sending: 'Sending the firmware…',
    st_finishing: 'Finishing…',
    done_g106: 'Done! Switch the radio off and on normally.',
    done_g90main: 'Done! Switch the radio off and on normally.',
    done_g90disp: 'Done! The head has already started the new firmware; switch the radio off and on normally.',
    doneNoComplete: 'Transfer finished but the bootloader did not print "Complete!". Look at the radio\'s screen; if in doubt, flash again.',
    aborted: 'Cancelled. Flashing is incomplete — start it again (the bootloader menu is always available).',
    err_timeoutMenu: 'no bootloader menu within 5 minutes, no firmware was sent',
    err_wrongTarget: 'the firmware was checked for a different target than the selected one',
    err_canceled: 'the bootloader cancelled the transfer',
    err_noEotAck: 'the bootloader did not acknowledge the end of transfer',
    err_block: 'block {n} not accepted after 10 attempts',
    portBusy: 'Cannot open the port: another program holds it or no access rights ({msg})',
    portLost: 'The port is gone (adapter unplugged?)',
    error: 'Error: {msg}',
  },
};

export const STRINGS = STR;                    // for the RU/EN sync test

let lang = localStorage.getItem('g106flash.lang') || (navigator.language.startsWith('ru') ? 'ru' : 'en');

export function t(key, p = {}) {
  const s = STR[lang][key] ?? STR.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
}

export const has = key => key in STR.en;
export const targetName = id => t('target_' + id);
export const getLang = () => lang;

export function setLang(l) {
  lang = l;
  localStorage.setItem('g106flash.lang', l);
  document.documentElement.lang = l;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
  for (const b of document.querySelectorAll('#lang button')) b.classList.toggle('on', b.dataset.lang === l);
}
