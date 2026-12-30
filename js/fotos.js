/* Fotos – mobile photo app for Nextcloud Memories. Vanilla JS, no build step. */
(() => {
'use strict';

// ---------------------------------------------------------------- setup
const H = document.documentElement;
const UID = H.dataset.uid, UNAME = H.dataset.name || UID, WEB = H.dataset.webroot || '';
let TOKEN = H.dataset.token;
const API = WEB + '/index.php/apps/memories/api';
const OWN = WEB + '/index.php/apps/fotopwa/api';
const DAV = WEB + '/remote.php/dav';
const DPR = Math.min(window.devicePixelRatio || 1, 3);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

try { // test hook: simulate iPhone safe areas in a desktop browser: localStorage.fpTest = "59,34"
  const t = localStorage.getItem('fpTest');
  if (t) { const [a, b] = t.split(','); H.classList.add('fp-test'); H.style.setProperty('--t-sat', (+a || 0) + 'px'); H.style.setProperty('--t-sab', (+b || 0) + 'px'); }
} catch (e) {}

// block page zoom (iOS ignores user-scalable=no); our own pinch handlers use these events
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

const $ = (s, el = document) => el.querySelector(s);
// the server is small: retry thumbnails/previews that failed under load (twice, with back-off)
document.addEventListener('error', e => {
  const t = e.target;
  if (t.tagName !== 'IMG' || !/\/apps\/memories\/api\/(image|clusters)\//.test(t.src)) return;
  const n = (t._retry || 0) + 1; if (n > 2) return; t._retry = n;
  setTimeout(() => { t.src = t.src.replace(/&r=\d+$/, '') + '&r=' + n; }, 900 * n);
}, true);
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** plain-language reason instead of "HTTP 500" / "Load failed" */
function errText(e) {
  if (e?.text) return e.text;
  const m = String(e?.message || e || ''), code = +(m.match(/HTTP (\d+)/) || [])[1];
  if (!navigator.onLine || /load failed|failed to fetch|networkerror/i.test(m)) return T('Keine Verbindung zum Server');
  if (code === 403) return T('Keine Berechtigung');
  if (code === 404) return T('Nicht mehr vorhanden');
  if (code === 507) return T('Kein Speicherplatz mehr frei');
  if (code >= 500) return T('Der Server ist gerade ausgelastet, bitte gleich nochmal versuchen');
  return T('Etwas ist schiefgelaufen');
}
/** something changed that albums/people lists show: re-read them next time */
function markDirty() { if (typeof App !== "undefined") { App.collectionsDirty = true; if (App.search) App.search.data = null; } }
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}

// Feather-style icons (MIT), drawn as stroke SVG
const ICONS = {
  photos: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  collections: '<rect x="3" y="7" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>',
  share: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  vol: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
  mute: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M23 9l-6 6"/><path d="M17 9l6 6"/>',
  album: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 8v8"/><path d="M8 12h8"/>',
  video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/>',
  updown: '<path d="M7 9l5-5 5 5"/><path d="M7 15l5 5 5-5"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  similar: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/><path d="M15 3h4a2 2 0 0 1 2 2v4M9 21H5a2 2 0 0 1-2-2v-4"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  archive: '<rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  rotl: '<path d="M2.5 2v6h6"/><path d="M2.66 15.57a10 10 0 1 0 .57-8.38L2.5 8"/>',
  flip: '<path d="M12 3v18"/><path d="M8 7l-5 5 5 5V7z"/><path d="M16 7l5 5-5 5V7z"/>',
  crop: '<path d="M6.13 1L6 16a2 2 0 0 0 2 2h15"/><path d="M1 6.13L16 6a2 2 0 0 1 2 2v15"/>',
  filter: '<circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 0 0 20z" fill="currentColor"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  ext: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.8 1.17V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 7.18 19.4l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0-1.17-2.8H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 7.18l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 2.8-1.17V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.8 1.17l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0 1.17 2.8H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  slides: '<rect x="2" y="4" width="20" height="16" rx="3"/><polygon points="10 9 15 12 10 15 10 9"/>',
  pano: '<path d="M2 6c6 2.6 14 2.6 20 0v12c-6-2.6-14-2.6-20 0z"/><path d="M2 16l5-4 4 3 4-5 7 6"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  compare: '<rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  userx: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M18 8l5 5M23 8l-5 5"/>',
  rotr: '<path d="M21.5 2v6h-6"/><path d="M21.34 15.57a10 10 0 1 1-.57-8.38L21.5 8"/>',
  quality: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M7 9v6M7 12h3M10 9v6M14 9v6h1a3 3 0 0 0 0-6z"/>',
  blank: '',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
};
const icon = (n, cls = '') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + cls); s.innerHTML = ICONS[n]; return s; };

// ---------------------------------------------------------------- i18n: German source strings, English translations (user's Nextcloud language, overridable)
const LANG = (() => { const o = localStorage.getItem('fpLang'); if (o) return o; const l = (H.dataset.lang || navigator.language || 'en').toLowerCase(); return l.startsWith('de') ? 'de' : 'en'; })();
H.lang = LANG;
const EN = {"Videos, GIFs und Android-Bewegungsfotos können hier nicht gedreht werden": "Videos, GIFs and Android motion photos cannot be rotated here", "{n} gedreht, {m} ausgelassen": "{n} rotated, {m} skipped", "Diese Datei lässt sich nicht drehen": "This file cannot be rotated", "Die Datei wird gerade geändert, bitte gleich nochmal versuchen": "The file is being changed, please try again in a moment", "Das Foto und sein Live-Video sind jetzt verschieden gedreht": "The photo and its live video are now rotated differently", "1 Element konnte nicht geändert werden": "1 item could not be changed", "Die RAW-Datei {name} wird auch gelöscht.": "The RAW file {name} is deleted too.", "Eine gleiche Kopie bleibt erhalten und erscheint danach.": "An identical copy stays and appears afterwards.", "{n} gleiche Kopien bleiben erhalten und erscheinen danach.": "{n} identical copies stay and appear afterwards.", "Das Album ist mit einer deiner Gruppen geteilt und bleibt deshalb sichtbar. Deine eigenen Fotos sind entfernt.": "The album is shared with one of your groups, so it stays visible. Your own photos are removed.", "Das Datum in dieser Datei lässt sich nicht ändern": "The date in this file cannot be changed", "Gespeichert, aber das Foto ist vielleicht verdreht. Drehe es über „Angaben ändern“.": "Saved, but the photo may be turned the wrong way. Turn it with \"Change details\".", "Alben sortieren": "Sort albums", "Album herunterladen": "Download album", "Album verlassen": "Leave album", "Album „{name}“ verlassen?": "Leave the album “{name}”?", "Alle Fotos haben einen Ort": "All photos have a location", "Alle Gesichter sind zugeordnet": "All faces are assigned", "Angaben bearbeiten": "Edit details", "Angaben ändern": "Change details", "Anpassen": "Adjust", "Aus: alle bekommen dasselbe Datum": "Off: all get the same date", "Automatisch": "Automatic", "Automatisch füllen": "Fill automatically", "Beim Vergrößern": "When zooming in", "Bis": "To", "Das Album ist leer": "The album is empty", "Das Album zeigt zusätzlich alle Fotos, die zu diesen Angaben passen, auch neue.": "The album also shows all photos that match these details, including new ones.", "Das neue Datum gilt für das erste der {n} ausgewählten Elemente.": "The new date applies to the first of the {n} selected items.", "Dateiname enthält": "File name contains", "Dateinamen zeigen": "Show file names", "Datum und Ort zeigen": "Show date and place", "Datum und Uhrzeit": "Date and time", "Der Ort gilt für alle {n} ausgewählten Elemente.": "The location applies to all {n} selected items.", "Der Server kann Videos nicht umwandeln": "The server cannot convert videos", "Diashow": "Slideshow", "Die Fotos bleiben erhalten. Die Gesichter sind danach niemandem mehr zugeordnet.": "The photos are kept. The faces no longer belong to a person afterwards.", "Die Ortssuche ist nicht erreichbar. Tippe auf die Karte.": "The place search is not available. Tap on the map.", "Die zugehörige RAW-Datei wird auch gelöscht.": "The RAW file that belongs to it is deleted too.", "Diese Einstellungen gelten auch für Memories im Browser. „Volle Auflösung laden“ gilt nur auf diesem Gerät.": "These settings also apply to Memories in the browser. “Load full resolution” only applies to this device.", "Diesen Ordner hinzufügen": "Add this folder", "Dieses Schlagwort gibt es schon": "This tag already exists", "Drehen und spiegeln": "Rotate and mirror", "Du kannst nur deine eigenen Fotos entfernen": "You can only remove your own photos", "Du siehst das Album danach nicht mehr. Deine eigenen Fotos werden aus dem Album entfernt, bleiben aber in deiner Zeitleiste.": "You will no longer see the album. Your own photos are removed from the album, but stay in your timeline.", "Ein Name darf nicht nur aus Ziffern bestehen": "A name cannot consist of digits only", "Einstellungen": "Settings", "Filter entfernen": "Remove filter", "Filter entfernt": "Filter removed", "Fotos pro Jahr": "Photos per year", "Fotos und Videos": "Photos and videos", "Gedreht": "Rotated", "Gerade ausrichten": "Straighten", "Geteilt von {name}": "Shared by {name}", "Gleiche Fotos nur einmal zeigen": "Show identical photos only once", "Häufigste Orte": "Top places", "Häufigste Personen": "Top people", "Ihr Name beginnt mit einem Punkt": "Their name starts with a dot", "Immer": "Always", "Jahr in Zahlen": "Year in numbers", "Kartenstil": "Map style", "Keine Panoramen": "No panoramas", "Kleinere Größen sparen Daten. Die Auswahl gilt auch für andere Videos.": "Smaller sizes save data. The choice also applies to other videos.", "Leere Felder bleiben bei allen {n} Elementen, wie sie sind.": "Empty fields stay as they are for all {n} items.", "Live-Fotos automatisch abspielen": "Play live photos automatically", "Live-Fotos wiederholen": "Repeat live photos", "Mehr Punkte auf der Karte": "More markers on the map", "Metadaten neu eingelesen": "Metadata read again", "Metadaten neu einlesen": "Read metadata again", "Nach links drehen": "Rotate left", "Nach rechts drehen": "Rotate right", "Name A–Z": "Name A–Z", "Name Z–A": "Name Z–A", "Namen bei geteilten Fotos zeigen": "Show names on shared photos", "Neue Ordner erscheinen, sobald Memories sie eingelesen hat": "New folders appear as soon as Memories has read them", "Neue Person „{name}“": "New person “{name}”", "Neueste zuerst": "Newest first", "Nextcloud Photos sucht zurzeit nicht in {f}. Ohne diesen Ordner bleibt das Album dort leer. Die Einstellung gilt auch für die Photos-App.": "Nextcloud Photos does not search in {f} at the moment. Without this folder the album misses the photos there. The setting also applies to the Photos app.", "Nicht zugeordnet": "Unassigned", "Nicht zugeordnete Gesichter": "Unassigned faces", "Nichts gefunden": "Nothing found", "Nie": "Never", "Nur dieses behalten": "Keep only this one", "Ohne Ort": "No location", "Ordner für die Suche hinzufügen?": "Add folder to the search?", "Ordner hinzufügen": "Add folder", "Ordner in der Zeitleiste": "Folders in the timeline", "Ordner wählen": "Choose a folder", "Ort geändert": "Location changed", "Ort hinzufügen": "Add location", "Ort oder Adresse suchen": "Search for a place or address", "Ort ändern": "Change location", "Panorama kann nicht angezeigt werden": "The panorama cannot be shown", "Panoramen": "Panoramas", "Papierkorb leeren": "Empty trash", "Papierkorb leeren?": "Empty the trash?", "Person gelöscht": "Person deleted", "Person löschen": "Delete person", "Person suchen oder neuer Name": "Search for a person or enter a new name", "Person zuordnen": "Assign to a person", "RAW-Dateien stapeln": "Stack RAW files", "Rückblicke": "Memories", "Rückblicke zeigen": "Show memories", "Schlagwort suchen oder neu": "Search for a tag or add a new one", "Schlagwörter": "Tags", "Schlagwörter gespeichert": "Tags saved", "Schlagwörter hinzufügen": "Add tags", "Schließen": "Close", "Sekunden pro Foto": "Seconds per photo", "Stärkster Monat": "Busiest month", "Stärkster Tag": "Busiest day", "Suche einen Ort oder tippe auf die Karte.": "Search for a place or tap on the map.", "Tage davor und danach": "Days before and after", "Fototage": "Photo days", "Titel hinzufügen": "Add a title", "Titel und Beschreibung beim Foto zeigen": "Show title and description with the photo", "Titel, Beschreibung, Kamera …": "Title, description, camera …", "Um 180° drehen": "Rotate by 180°", "Unverändert": "Unchanged", "Vergleichen": "Compare", "Verlassen": "Leave", "Versteckte Alben zeigen": "Show hidden albums", "Video kann nicht abgespielt werden": "The video cannot be played", "Videoqualität": "Video quality", "Videos automatisch abspielen": "Play videos automatically", "Videos und Live-Fotos können nicht gedreht werden": "Videos and live photos cannot be rotated", "Videos und Live-Fotos wurden ausgelassen": "Videos and live photos were left out", "Videos wiederholen": "Repeat videos", "Volle Auflösung laden": "Load full resolution", "Von": "From", "Wer ist das?": "Who is this?", "Wird gesucht …": "Searching …", "Wird gezählt …": "Counting …", "Zeigt RAW und JPEG als ein Foto": "Shows RAW and JPEG as one photo", "Zeitabstände behalten": "Keep the time differences", "Zeitleiste": "Timeline", "Zeitraum": "Period", "Zu anderer Person verschieben": "Move to another person", "Zuletzt geändert": "Last changed", "Zur Zeitleiste": "To the timeline", "Zurück": "Back", "z. B. IMG_ oder Urlaub": "e.g. IMG_ or holiday", "{n} geändert": "{n} changed", "{n} im Album": "{n} in the album", "{n} kommen aus dem automatischen Filter": "{n} come from the automatic filter", "{n} werden endgültig gelöscht. Das kann nicht rückgängig gemacht werden. Andere Dateien im Nextcloud-Papierkorb bleiben erhalten.": "{n} will be deleted for good. This cannot be undone. Other files in the Nextcloud trash are kept.", "{n} zu „{name}“ verschoben": "{n} moved to “{name}”", "{n} zugehörige RAW-Dateien werden auch gelöscht.": "{n} RAW files that belong to them are deleted too.", "{y} in Zahlen": "{y} in numbers", "Älteste Fotos zuerst": "Oldest photos first", "Älteste zuerst": "Oldest first", "„Von“ liegt nach „Bis“": "“From” is after “To”", "„{name}“ löschen?": "Delete “{name}”?", "Titel": "Title", "Beschreibung": "Description", "Label": "Label", "Kamerahersteller": "Camera make", "Kameramodell": "Camera model", "Objektiv": "Lens", "Copyright": "Copyright", "Belichtung": "Exposure", "Helligkeit": "Brightness", "Kontrast": "Contrast", "Schatten": "Shadows", "Lichter": "Highlights", "Sättigung": "Saturation", "Farbton": "Hue", "Wärme": "Warmth", "Dynamik": "Vibrance", "Schärfe": "Sharpness", "Weichzeichnen": "Blur", "Vignette": "Vignette", "Personen hinzufügen": "Add people", "Name oder Gruppe suchen": "Search for a name or group", "Gruppe": "Group", "Im Album": "In this album", "Treffer": "Results", "Vorschläge": "Suggestions", "Niemand gefunden. Gib den vollständigen Benutzernamen ein.": "Nobody found. Enter the full username.", "{name} hinzugefügt": "{name} added", "{name} entfernt": "{name} removed", "{name} entfernen?": "Remove {name}?", "Der Zugriff auf dieses Album endet.": "They will lose access to this album.", "Personen in „{name}“": "People in “{name}”", "Sie können das Album ansehen und eigene Fotos hinzufügen.": "They can view the album and add their own photos.", "Link entfernen": "Remove link", "Link entfernen?": "Remove the link?", "Wer den Link hat, kann die Fotos danach nicht mehr öffnen.": "People with the link will no longer be able to open the photos.", "Entfernen": "Remove", "Link entfernt": "Link removed","Keine Verbindung zum Server": "No connection to the server", "Keine Berechtigung": "No permission", "Nicht mehr vorhanden": "No longer exists", "Kein Speicherplatz mehr frei": "No storage space left", "Der Server ist gerade ausgelastet, bitte gleich nochmal versuchen": "The server is busy, please try again in a moment", "Etwas ist schiefgelaufen": "Something went wrong", "Favorit konnte nicht geändert werden": "Could not change favorite", "{n} konnten nicht geändert werden": "{n} could not be changed", "{n} konnten nicht gelöscht werden": "{n} could not be deleted", "{n} schon im Album": "{n} already in the album", "{n} fehlgeschlagen": "{n} failed", "Fotos konnten nicht geladen werden": "Could not load photos", "Laden fehlgeschlagen": "Loading failed", "Änderungen verwerfen?": "Discard changes?", "Verwerfen": "Discard", "Wird gespeichert …": "Saving …", "„{q}“": "“{q}”","Fotos, Personen, Orte …": "Photos, people, places …","Dieses Foto ist noch nicht analysiert": "This photo hasn't been analysed yet", "Die Bildsuche ist gerade nicht verfügbar": "Picture search is not available right now", "Suche fehlgeschlagen": "Search failed", "Keine ähnlichen Fotos gefunden": "No similar photos found", "Ähnliche Fotos": "Similar photos", "Dieses Bild kann nicht gelesen werden": "This picture can't be read", "Ähnlich wie dein Bild": "Like your picture", "Mit einem Foto suchen": "Search with a photo","Link erstellt": "Link created", "Jeder mit diesem Link kann die Fotos ansehen.": "Anyone with this link can view the photos.", "Link senden": "Send link", "Link kopieren": "Copy link", "Link kopiert": "Link copied", "Geteilt am {d}": "Shared {d}", "Album „{name}“ erstellt": "Album “{name}” created", "Link konnte nicht erstellt werden": "Could not create the link", "Download wird vorbereitet …": "Preparing download …", "Download fehlgeschlagen": "Download failed", "{n} archiviert": "{n} archived", "{n} aus dem Archiv geholt": "{n} restored from the archive", "Albumcover festgelegt": "Album cover set", "{n} aus „{name}“ entfernt": "{n} removed from “{name}”", "Datum und Uhrzeit ändern": "Change date and time", "Datum geändert": "Date changed", "Datum konnte nicht geändert werden": "Could not change the date", "Herunterladen": "Download", "Link erstellen": "Create link", "Bearbeiten": "Edit", "Datum ändern": "Change date", "Als Albumcover festlegen": "Set as album cover", "Aus „{name}“ entfernen": "Remove from “{name}”", "Aus dem Archiv holen": "Unarchive", "Archivieren": "Archive", "Hinzufügen": "Add", "Fotos auswählen": "Select photos", "Original": "Original", "Lebendig": "Vivid", "Warm": "Warm", "Kühl": "Cool", "Dramatisch": "Dramatic", "Schwarzweiß": "Black & white", "Sepia": "Sepia", "Frei": "Free", "Drehen": "Rotate", "Spiegeln": "Flip", "Zurücksetzen": "Reset", "Zuschneiden": "Crop", "Filter": "Filters", "Als Kopie gespeichert": "Saved as a copy", "Gespeichert": "Saved", "Speichern fehlgeschlagen": "Saving failed", "Änderungen speichern": "Save changes", "Als Kopie speichern": "Save as copy", "Original ersetzen": "Replace original", "Original ersetzen?": "Replace the original?", "Das Originalfoto wird überschrieben.": "The original photo will be overwritten.", "Ersetzen": "Replace", "Fotos in diesem Bereich": "Photos in this area", "Karte konnte nicht geladen werden": "Could not load the map", "Fotos hier": "Photos here", "{n} in diesem Bereich": "{n} in this area", "Keine Fotos in diesem Bereich": "No photos in this area", "Fotos auf der Karte": "Photos on the map", "Mehr": "More", "Fotos hinzufügen": "Add photos", "Link teilen": "Share link", "Karte": "Map", "Archiv": "Archive", "Mit mir geteilt": "Shared with me", "Alle {n}": "All {n}","Unbenannte Person": "Unnamed person", "Namen hinzufügen": "Add name", "Mit anderer Person zusammenführen": "Merge with another person", "Name": "Name", "„{name}“ gibt es schon": "“{name}” already exists", "Sollen die beiden Personen zusammengeführt werden?": "Merge the two people?", "Zusammenführen": "Merge", "Person umbenannt": "Person renamed", "Person umbenennen": "Rename person", "Person suchen": "Search people", "Personen zusammenführen?": "Merge people?", "Alle Fotos von „{a}“ werden „{b}“ zugeordnet.": "All photos of “{a}” will be assigned to “{b}”.", "Zusammenführen mit …": "Merge with …", "Zusammenführen fehlgeschlagen": "Merging failed", "{done} zusammengeführt, {failed} fehlgeschlagen": "{done} merged, {failed} failed", "Personen zusammengeführt": "People merged","Abbrechen": "Cancel", "Teilen wird hier nicht unterstützt": "Sharing is not supported here", "Teilen fehlgeschlagen": "Sharing failed", "Foto": "photo", "Fotos": "Photos", "Teilen": "Share", "Wird vorbereitet …": "Preparing …", "Datei konnte nicht geladen werden": "Could not load the file", "Zu Album hinzufügen": "Add to album", "Neues Album": "New album", "Albumname": "Album name", "Album konnte nicht erstellt werden": "Could not create the album", "Erstellen": "Create", "Umbenennen": "Rename", "Album umbenannt": "Album renamed", "Umbenennen fehlgeschlagen": "Renaming failed", "Album umbenennen": "Rename album", "Speichern": "Save", "Album löschen": "Delete album", "Nur das Album wird gelöscht. Die Fotos bleiben in deiner Zeitleiste.": "Only the album is deleted. The photos stay in your timeline.", "Album gelöscht": "Album deleted", "Löschen fehlgeschlagen": "Deleting failed", "Wird geladen …": "Loading …", "Alle": "All", "Keine": "None", "Papierkorb": "Trash", "Tippe Fotos an, um sie auszuwählen. Gedrückt halten und ziehen wählt mehrere aus.": "Tap photos to select them. Press and hold, then drag to select several.", "Element": "item", "Elemente": "items", "Der Papierkorb ist leer": "Trash is empty", "Wiederherstellen": "Restore", "Das kann nicht rückgängig gemacht werden.": "This cannot be undone.", "Endgültig löschen": "Delete permanently", "Konnte nicht geladen werden": "Could not be loaded", "Keine Fotos": "No photos", "Favorit": "Favorite", "Info": "Info", "Löschen": "Delete", "Zu Favoriten hinzugefügt": "Added to favorites", "Aus Favoriten entfernt": "Removed from favorites", "Fehler: ": "Error: ", "In den Papierkorb verschieben?": "Move to trash?", "Du kannst das Foto in Nextcloud aus dem Papierkorb wiederherstellen.": "You can restore the photo from the trash.", "In den Papierkorb verschoben": "Moved to trash", "Original herunterladen": "Download original", "In Nextcloud Dateien zeigen": "Show in Nextcloud Files", "Details": "Details", " Uhr": "", "Ort": "Place", "Hochladen": "Upload", "Album": "Album", "Entfernen": "Remove", "Sie werden in den Nextcloud-Papierkorb verschoben.": "They will be moved to the Nextcloud trash.", "Sammlungen": "Collections", "Suche": "Search", "Fotos konnten nicht geladen werden: ": "Could not load photos: ", "Auswählen": "Select", "Laden fehlgeschlagen: ": "Loading failed: ", "Fotos hochladen": "Upload photos", "Nextcloud-App öffnen": "Open Nextcloud app", "Neu laden": "Reload", "Abmelden": "Log out", "Favoriten": "Favorites", "Videos": "Videos", "Person": "Person", "Personen": "People", "Orte": "Places", "Alben": "Albums", "+ Neu": "+ New", "Noch keine Alben": "No albums yet", "Dinge": "Things", "Personen, Orte, Alben, Dinge, Datum …": "People, places, albums, things, dates …", "Jahre": "Years", "Zur Zeitleiste springen": "Jump to timeline", "Ding": "Thing", "Datei": "file", "Dateien": "files", "Nicht angemeldet": "Not logged in", "Sprache: Deutsch": "Language: English", "{n} zu „{name}“ hinzugefügt": "{n} added to “{name}”", "{done} hochgeladen, {failed} fehlgeschlagen": "{done} uploaded, {failed} failed", "{n} hochgeladen": "{n} uploaded", "Album „{name}“ löschen?": "Delete album “{name}”?", "{n} aus dem Album entfernt": "{n} removed from the album", "{n} ausgewählt": "{n} selected", "{n} wiederhergestellt": "{n} restored", "{n} endgültig löschen?": "Delete {n} permanently?", "{n} endgültig gelöscht": "{n} permanently deleted", "Vor 1 Jahr": "1 year ago", "Vor {n} Jahren": "{n} years ago", "{n} löschen?": "Delete {n}?", "Wird gelöscht …": "Deleting …", "Wird gelöscht … {done}/{n}": "Deleting … {done}/{n}", "Keine Treffer für „{q}“": "No results for “{q}”", "{n} teilen": "Share {n}"};
const T = (s, v) => { let r = LANG === 'de' ? s : (EN[s] ?? s); if (v) for (const k in v) r = r.split('{' + k + '}').join(v[k]); return r; };

// ---------------------------------------------------------------- formatting (Memories stores local time as UTC epoch)
const fmt = (o) => new Intl.DateTimeFormat(LANG === 'de' ? 'de-DE' : (navigator.language.startsWith('en') ? navigator.language : 'en-GB'), { timeZone: 'UTC', ...o });
const F = {
  dayH: fmt({ weekday: 'short', day: 'numeric', month: 'short' }), dayHY: fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  month: fmt({ month: 'long', year: 'numeric' }), monthS: fmt({ month: 'short', year: 'numeric' }),
  full: fmt({ day: 'numeric', month: 'long', year: 'numeric' }), time: fmt({ hour: '2-digit', minute: '2-digit' }),
  wday: fmt({ weekday: 'long' }), long: fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
};
const dayDate = id => new Date(id * 864e5);
const nowYear = new Date().getFullYear();
const todayId = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
const monthKey = id => { const d = dayDate(id); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const dur = s => { s = Math.round(s || 0); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
const size = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB';
const plural = (n, one, many) => n + ' ' + (n === 1 ? T(one) : (LANG === 'de' ? many : (many === 'Fotos' ? 'photos' : T(many))));

// ---------------------------------------------------------------- network
async function refreshToken() {
  const r = await fetch(WEB + '/index.php/csrftoken', { credentials: 'same-origin' });
  if (r.ok) TOKEN = (await r.json()).token;
}
async function api(url, opts = {}, retry = true) {
  const r = await fetch(url, { credentials: 'same-origin', ...opts, headers: { requesttoken: TOKEN, 'OCS-APIRequest': 'true', ...(opts.headers || {}) } });
  if (r.status === 401 && !opts.noReload) { location.reload(); throw new Error(T('Nicht angemeldet')); }
  // 412 is also used by apps for "not enabled" (e.g. Memories places): only a CSRF failure needs a new token
  if (r.status === 412 && retry && /CSRF/i.test(await r.clone().text().catch(() => ''))) { await refreshToken(); return api(url, opts, false); }
  if (!r.ok && !opts.allow?.includes(r.status)) throw new Error('HTTP ' + r.status);
  return r;
}
const getJSON = async (url) => (await api(url)).json();
const JSON_HDR = { 'Content-Type': 'application/json' };
const preview = (p, s, square = true) => `${API}/image/preview/${p.fileid}?c=${p.etag}&x=${s}&y=${s}&a=${square ? 0 : 1}`;
const thumbSize = () => 256; // 256px squares are pre-generated on the server for every photo; other sizes are rendered on demand (slow)
const streamUrl = p => `${API}/stream/${p.fileid}`;
const davPath = f => DAV + '/files/' + encodeURIComponent(UID) + f.split('/').map(encodeURIComponent).join('/');

const infoCache = new Map();
async function info(p) {
  if (!infoCache.has(p.fileid)) infoCache.set(p.fileid, getJSON(`${API}/image/info/${p.fileid}?tags=1`).catch(e => { infoCache.delete(p.fileid); throw e; }));
  return infoCache.get(p.fileid);
}

// the user's Memories settings: the last known ones apply at once, the current ones are read in the background
const CONFIG_KEY = 'fpConfig:' + UID;
let CONFIG = (() => { try { return JSON.parse(localStorage.getItem(CONFIG_KEY)) || {}; } catch (e) { return {}; } })();
// lists kept on the device belong to one account: drop those of others
const forgetData = own => { try { for (const k of Object.keys(localStorage)) if (/^fp(Days|Cats|Config)/.test(k) && !(own && k.endsWith(':' + UID))) localStorage.removeItem(k); } catch (e) {} };
forgetData(true);
const saveConfig = () => { try { localStorage.setItem(CONFIG_KEY, JSON.stringify(CONFIG)); } catch (e) {} };
const cfg = (k, d) => CONFIG[k] ?? d;
let configP = null;
const configReady = () => configP ??= getJSON(API + '/config').then(c => { CONFIG = c; saveConfig(); return c; }).catch(() => { configP = null; return CONFIG; });
/** Memories reads settings in snake_case and writes them in camelCase, always as strings */
async function setConfig(key, value) {
  const name = key === 'album_list_sort' ? key : key.replace(/_(\w)/g, (m, c) => c.toUpperCase());
  await api(`${API}/config/${name}`, { method: 'PUT', headers: JSON_HDR, body: JSON.stringify({ value: String(value) }) });
  CONFIG[key] = value; saveConfig();
}
/** '_empty_' is what Memories reports before the user has chosen a folder */
const timelineFolders = () => cfg('timeline_path', '/Photos').split(';').map(x => x.trim()).filter(x => x && !/_(empty|unknown)_/.test(x));
/** settings that only live on this device */
const local = { get: (k, d) => localStorage.getItem('fp' + k) ?? d, set: (k, v) => { try { localStorage.setItem('fp' + k, v); } catch (e) {} } };
const hiRes = () => local.get('HiRes', cfg('high_res_cond_default', 'zoom')); // zoom | always | never

// ---------------------------------------------------------------- UI helpers
let toastTimer;
function toast(msg, ms = 2600) {
  let t = $('.toast'); if (!t) { t = h('div', { class: 'toast' }); document.body.append(t); }
  t.textContent = msg; requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
/** bottom sheet; actions: [{label, icon, danger, primary, onClick, keep}] ; returns {close, el} */
function sheet({ title, text, actions = [], content, onClose }) {
  const bg = h('div', { class: 'sheet-bg' }), el = h('div', { class: 'sheet' }, h('div', { class: 'grab' }));
  if (title) el.append(h('h3', null, title));
  if (text) el.append(h('p', null, text));
  if (content) el.append(content);
  let closed = false;
  const close = () => { if (closed) return; closed = true; onClose?.(); el.classList.remove('show'); bg.classList.remove('show'); setTimeout(() => { el.remove(); bg.remove(); }, 300); };
  for (const a of actions) {
    const b = h('button', { class: 'act' + (a.danger ? ' danger' : '') + (a.primary ? ' primary' : ''), onclick: async () => { if (!a.keep) close(); await a.onClick?.(b); } }, a.icon ? icon(a.icon) : null, a.label);
    a.el = b; el.append(b);
  }
  bg.onclick = close;
  // swipe down to close
  let sy = null; el.addEventListener('touchstart', e => { sy = el.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  el.addEventListener('touchmove', e => { if (sy == null) return; const dy = e.touches[0].clientY - sy; if (dy > 0) { el.style.transition = 'none'; el.style.transform = `translateY(${dy}px)`; } }, { passive: true });
  el.addEventListener('touchend', e => { if (sy == null) return; const dy = e.changedTouches[0].clientY - sy; el.style.transition = ''; el.style.transform = ''; if (dy > 90) close(); sy = null; });
  document.body.append(bg, el);
  requestAnimationFrame(() => { bg.classList.add('show'); el.classList.add('show'); });
  return { close, el };
}
const confirmSheet = (title, text, label, danger = true) => new Promise(res => {
  // the confirm button sets the result before closing (sheet() closes before onClick otherwise, which resolved false)
  let v = false;
  const s = sheet({ title, text, onClose: () => res(v), actions: [{ label, danger, primary: !danger, icon: danger ? 'trash' : 'check', keep: true, onClick: () => { v = true; s.close(); } }, { label: T('Abbrechen') }] });
});

// ---------------------------------------------------------------- actions on photos
/** returns the number of photos that could not be changed */
async function setFavorite(photos, on) {
  photos = uniq(photos);
  const ok = [];
  for (const p of photos) {
    try {
      const i = await info(p);
      const body = `<?xml version="1.0"?><d:propertyupdate xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:set><d:prop><oc:favorite>${on ? 1 : 0}</oc:favorite></d:prop></d:set></d:propertyupdate>`;
      await api(davPath(i.filename), { method: 'PROPPATCH', body, headers: { 'Content-Type': 'application/xml' } });
      if (on) p.isfavorite = 1; else delete p.isfavorite;
      ok.push(p);
    } catch (e) {}
  }
  App.photosChanged(ok);
  return photos.length - ok.length;
}
/** the same file can be in a selection twice (two faces on one photo) */
const uniq = ps => [...new Map(ps.map(p => [p.fileid, p])).values()];
const kOf = p => p.faceid ? 'f' + p.faceid : p.fileid;
/** what Memories' own timeline does in the browser: leave out hidden files, fold identical copies, stack RAW files behind their picture */
function groupPhotos(list) {
  let out = list.filter(p => !p.ishidden && !(p.basename || '').startsWith('.'));
  for (const p of out) { delete p.dups; delete p.stackraw; }
  if (cfg('dedup_identical', false)) {
    const seen = new Map();
    out = out.filter(p => {
      const k = p.auid || (p.epoch && p.size ? p.epoch + ':' + p.size : null), first = k && seen.get(k);
      if (first && first.fileid !== p.fileid) { (first.dups ??= []).push(p); return false; }
      if (k && !first) seen.set(k, p);
      return true;
    });
  }
  if (cfg('stack_raw_files', true)) {
    const RAW = 'image/x-dcraw', raws = new Map(), stem = p => (p.basename || '').replace(/\.[^.]*$/, '');
    for (const p of out) if (p.mimetype === RAW) { let b = stem(p); if (b.includes('.ORIGINAL')) b = b.split('.')[0]; if (b) raws.set(b, [...(raws.get(b) || []), p]); }
    if (raws.size) {
      const stacked = new Set();
      for (const p of out) {
        if (p.mimetype === RAW) continue;
        const b = stem(p), f = [...(raws.get(b) || []), ...(b.includes('.') ? raws.get(b.split('.')[0]) || [] : [])].filter(x => !stacked.has(x));
        if (f.length) { p.stackraw = f; f.forEach(x => stacked.add(x)); }
      }
      out = out.filter(p => !stacked.has(p));
    }
  }
  return out;
}
/** re-read every open timeline (after dates or places changed) */
const reloadAll = () => { App.main.reload().catch(() => {}); for (const st of App.stack) st.tl.reload?.()?.catch?.(() => {}); };
/** a photo together with the files hidden behind it: its RAW file and, for metadata, identical copies */
const withRaw = ps => ps.flatMap(p => [p, ...(p.stackraw || [])]);
const withHidden = ps => ps.flatMap(p => [p, ...(p.dups || []), ...(p.stackraw || [])]);
const rawNote = ps => { const n = withRaw(ps).length - ps.length; const c = ps.reduce((a, p) => a + (p.dups?.length || 0), 0); return (n ? ' ' + (n === 1 ? T('Die RAW-Datei {name} wird auch gelöscht.', { name: ps.find(p => p.stackraw).stackraw[0].basename }) : T('{n} zugehörige RAW-Dateien werden auch gelöscht.', { n })) : '') + (c ? ' ' + (c === 1 ? T('Eine gleiche Kopie bleibt erhalten und erscheint danach.') : T('{n} gleiche Kopien bleiben erhalten und erscheinen danach.', { n: c })) : ''); };
/** runs fn for every photo, a few at a time with a progress bar */
async function eachPhoto(ps, fn, conc = 4) {
  const ok = [], queue = [...ps], n = ps.length; let err = null, done = 0;
  const bar = App.progress(true); bar(0.04);
  const worker = async () => {
    for (let p; (p = queue.shift());) { try { await fn(p); ok.push(p); } catch (e) { err = e; } bar(Math.max(0.04, ++done / n)); }
  };
  try { await Promise.all(Array.from({ length: Math.min(conc, n) }, worker)); } finally { App.progress(false); }
  return { ok, failed: n - ok.length, err };
}
/** one message for a finished batch: the success text, or how many failed and why */
const report = (r, msg) => toast(r.failed ? (r.failed === 1 ? T('1 Element konnte nicht geändert werden') : T('{n} konnten nicht geändert werden', { n: plural(r.failed, 'Element', 'Elemente') })) + ' – ' + errText(r.err) : msg, r.failed ? 4000 : 2600);
/** moves to the trash (4 at a time, with a progress bar and a running count); removes the photos that worked
 *  from the views as they go; throws if none worked */
async function deletePhotos(photos) {
  photos = uniq(photos);
  const n = photos.length, ok = [], queue = [...photos]; let err = null, done = 0, pending = [];
  const bar = App.progress(true); bar(0.04);
  const label = () => n > 1 ? T('Wird gelöscht … {done}/{n}', { done, n }) : T('Wird gelöscht …');
  toast(label(), 120000);
  const flush = () => { if (pending.length) { App.photosRemoved(pending); pending = []; } };
  const tick = setInterval(flush, 400);
  const worker = async () => {
    for (let p; (p = queue.shift());) {
      try { for (const f of [...(p.stackraw || []), p]) await api(`${API}/image/delete/${f.fileid}`, { method: 'DELETE', allow: f === p ? [] : [404] }); ok.push(p); pending.push(p); } catch (e) { err = e; }
      done++; bar(Math.max(0.04, done / n)); toast(label(), 120000);
    }
  };
  try { await Promise.all(Array.from({ length: Math.min(4, n) }, worker)); }
  finally { clearInterval(tick); flush(); App.progress(false); }
  if (!ok.length && err) throw err;
  if (ok.some(p => p.dups)) reloadAll(); // show the copies that were folded behind them
  return n - ok.length;
}
async function fetchFile(p) {
  const r = await api(streamUrl(p));
  const blob = await r.blob();
  const i = await info(p).catch(() => ({}));
  return new File([blob], i.basename || p.basename || ('foto-' + p.fileid), { type: blob.type || i.mimetype || 'application/octet-stream' });
}
/** Share via the iOS share sheet (save to camera roll, messengers, …). The files must be fetched first;
 *  if that takes too long iOS rejects share() without a fresh tap, so we then offer a "Teilen" button. */
async function sharePhotos(photos) {
  photos = uniq(photos);
  if (!photos.length) return;
  if (!navigator.canShare) { toast(T('Teilen wird hier nicht unterstützt')); return; }
  let files = null, s = null;
  const doShare = async () => { try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') toast(T('Teilen fehlgeschlagen')); } };
  const offerButton = (label) => {
    const act = { label, icon: 'share', primary: true, onClick: doShare };
    s = sheet({ title: photos.length > 1 ? T('{n} teilen', { n: plural(photos.length, 'Foto', 'Fotos') }) : T('Teilen'), actions: [act, { label: T('Abbrechen') }] });
    act.el.disabled = !files; return act;
  };
  let act = null;
  const slow = setTimeout(() => { act = offerButton(T('Wird vorbereitet …')); }, 900);
  try { files = await Promise.all(photos.map(fetchFile)); } catch (e) { clearTimeout(slow); s?.close(); toast(T('Datei konnte nicht geladen werden')); return; }
  clearTimeout(slow);
  if (act) { act.el.disabled = false; act.el.lastChild.textContent = T('Teilen'); return; }
  try { await navigator.share({ files }); } catch (e) {
    if (e.name === 'NotAllowedError') offerButton(T('Teilen')); // iOS needs a fresh tap
    else if (e.name !== 'AbortError') toast(T('Teilen fehlgeschlagen'));
  }
}
let albumsCache = null;
async function loadAlbums(force) {
  if (!albumsCache || force) albumsCache = getJSON(API + '/clusters/albums').catch(() => []);
  const all = await albumsCache;
  return cfg('show_hidden_albums', false) ? all : all.filter(a => !a.name.startsWith('.'));
}
// Memories' sort setting is a set of bits, shared with its web page
const SORT = { DESC: 1, UPDATED: 2, CREATED: 4, NAME: 8 };
function sortAlbums(al) {
  const s = cfg('album_list_sort', SORT.DESC | SORT.UPDATED);
  al.sort(s & SORT.NAME ? (a, b) => a.name.localeCompare(b.name, LANG, { numeric: true })
    : s & SORT.UPDATED ? (a, b) => (a.update_id ?? Infinity) - (b.update_id ?? Infinity) || a.created - b.created
    : (a, b) => a.created - b.created);
  return s & SORT.DESC ? al.reverse() : al;
}
function albumSortSheet() {
  const cur = cfg('album_list_sort', SORT.DESC | SORT.UPDATED);
  optionSheet(T('Alben sortieren'), [
    [SORT.UPDATED | SORT.DESC, T('Zuletzt geändert')], [SORT.CREATED | SORT.DESC, T('Neueste zuerst')], [SORT.CREATED, T('Älteste zuerst')],
    [SORT.NAME, T('Name A–Z')], [SORT.NAME | SORT.DESC, T('Name Z–A')],
  ], cur, async v => {
    try { await setConfig('album_list_sort', v); markDirty(); App.collections?.render(); } catch (e) { toast(errText(e)); }
  });
}
/** a list of choices with a check mark at the current one */
function optionSheet(title, options, cur, onPick, text) {
  return sheet({ title, text, actions: options.map(([v, label]) => ({ label, icon: v === cur ? 'check' : 'blank', primary: v === cur, onClick: () => { if (v !== cur) onPick(v); } })) });
}
const isOwn = a => !a.user || a.user === UID;
/** WebDAV folder of an album: mine, or one that someone shares with me */
const albumPath = a => isOwn(a) ? albumUrl(a.name) : `${DAV}/photos/${encodeURIComponent(UID)}/sharedalbums/${encodeURIComponent(`${a.name} (${a.user})`)}`;
const openAlbum = a => App.openCluster(a.name, `albums=${encodeURIComponent(a.cluster_id)}`, '', { album: a, reverse: cfg('sort_album_month', true), loader: isOwn(a) ? () => albumDays(a) : null });
async function createAlbum(name) {
  await api(`${DAV}/photos/${encodeURIComponent(UID)}/albums/${encodeURIComponent(name)}`, { method: 'MKCOL' });
  await loadAlbums(true);
}
async function addToAlbum(photos) {
  photos = uniq(photos);
  // own albums first, then albums others share with me (collaborators may add their own photos, like in Google Photos)
  const all = await loadAlbums(), albums = [...all.filter(a => a.user === UID), ...all.filter(a => a.user !== UID)];
  const pick = async (album) => {
    const a = typeof album === 'string' ? { name: album, user: UID } : album, name = a.name;
    let n = 0, skipped = 0, failed = 0;
    for (const p of photos) {
      try {
        const i = await info(p);
        const r = await api(davPath(i.filename), { method: 'COPY', headers: { Destination: location.origin + `${albumPath(a)}/${encodeURIComponent(i.basename)}` }, allow: [409, 412] });
        if (r.ok) n++; else skipped++; // already in the album (or a file with the same name is)
      } catch (e) { failed++; }
    }
    let msg = T('{n} zu „{name}“ hinzugefügt', { n: plural(n, 'Foto', 'Fotos'), name });
    if (skipped) msg += ' · ' + T('{n} schon im Album', { n: skipped });
    if (failed) msg += ' · ' + T('{n} fehlgeschlagen', { n: failed });
    toast(msg, 3500);
    for (const tl of [App.main, ...App.stack.map(e => e.tl)]) if (tl.selecting) tl.setSelecting(false);
    loadAlbums(true); markDirty();
  };
  const content = h('div');
  const s = sheet({ title: T('Zu Album hinzufügen'), content });
  content.append(h('button', { class: 'act primary', onclick: () => { s.close(); newAlbumSheet(pick); } }, icon('plus'), T('Neues Album')));
  for (const a of albums) content.append(h('button', { class: 'act', onclick: () => { s.close(); pick(a); } }, icon('album'), a.user !== UID ? `${a.name} · ${a.user_display || a.user}` : a.name));
}
function newAlbumSheet(after) {
  const inp = h('input', { class: 'txt', placeholder: T('Albumname'), enterkeyhint: 'done' });
  const go = async () => { const n = inp.value.trim(); if (!n) return; s.close(); try { await createAlbum(n); await after?.(n); markDirty(); App.collections?.render(); } catch (e) { toast(T('Album konnte nicht erstellt werden')); } };
  const s = sheet({ title: T('Neues Album'), content: inp, actions: [{ label: T('Erstellen'), icon: 'check', primary: true, onClick: go, keep: true }, { label: T('Abbrechen') }] });
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => inp.focus(), 300);
}

// upload from the phone's photo library into the Memories timeline folder
async function upload(files) {
  await configReady();
  const dir = (timelineFolders()[0] || '/Photos').replace(/\/$/, '');
  const bar = App.progress(true);
  let done = 0, failed = 0;
  for (const f of files) {
    let name = f.name || ('IMG_' + Date.now() + '.jpg');
    for (let n = 1; n < 50; n++) {
      const url = davPath(dir + '/' + name);
      const st = await new Promise(res => {
        const x = new XMLHttpRequest();
        x.open('PUT', url); x.setRequestHeader('requesttoken', TOKEN); x.setRequestHeader('If-None-Match', '*');
        if (f.lastModified) x.setRequestHeader('X-OC-Mtime', String(Math.floor(f.lastModified / 1000)));
        x.upload.onprogress = e => bar((done + e.loaded / e.total) / files.length);
        x.onload = () => res(x.status); x.onerror = () => res(0);
        x.send(f);
      });
      if (st === 412) { name = f.name.replace(/(\.[^.]*)?$/, ` (${n})$1`); continue; }
      if (st >= 200 && st < 300) done++; else failed++;
      break;
    }
    bar(done / files.length);
  }
  App.progress(false);
  toast(failed ? T('{done} hochgeladen, {failed} fehlgeschlagen', { done, failed }) : T('{n} hochgeladen', { n: plural(done, 'Datei', 'Dateien') }));
  App.main.reload();
}
function pickUpload() {
  const i = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true, style: 'display:none' });
  i.onchange = () => { if (i.files.length) upload([...i.files]); i.remove(); };
  document.body.append(i); i.click();
}


const albumUrl = (name) => `${DAV}/photos/${encodeURIComponent(UID)}/albums/${encodeURIComponent(name)}`;
const downloadAlbum = async (a, entry) => {
  // the server only packs photos that were added by hand, not those a filter finds
  if (a.filters) { const ps = withHidden(entry.tl.days.flatMap(d => d.photos || [])); if (ps.length) downloadPhotos(ps); else toast(T('Das Album ist leer')); return; }
  if (!entry.tl.total) { toast(T('Das Album ist leer')); return; }
  try {
    const r = await (await api(`${API}/clusters/albums/download?name=${encodeURIComponent(a.cluster_id)}`, { method: 'POST' })).json();
    h('a', { href: `${API}/download/${r.handle}`, download: '' }).click();
    toast(T('Download wird vorbereitet …'));
  } catch (e) { toast(T('Download fehlgeschlagen')); }
};
function sharedAlbumMenu(a, entry) {
  sheet({ title: a.name, text: T('Geteilt von {name}', { name: a.user_display || a.user }), actions: [
    { label: T('Fotos hinzufügen'), icon: 'plus', onClick: () => addPhotosToAlbum(a, entry) },
    { label: T('Album herunterladen'), icon: 'download', onClick: () => downloadAlbum(a, entry) },
    { label: T('Album verlassen'), icon: 'logout', danger: true, onClick: async () => {
      if (!await confirmSheet(T('Album „{name}“ verlassen?', { name: a.name }), T('Du siehst das Album danach nicht mehr. Deine eigenen Fotos werden aus dem Album entfernt, bleiben aber in deiner Zeitleiste.'), T('Verlassen'))) return;
      try { await api(albumPath(a), { method: 'DELETE' }); App.pop(); const l = await loadAlbums(true).catch(() => []); markDirty(); App.collections?.render(); if (l?.some(x => x.cluster_id === a.cluster_id)) toast(T('Das Album ist mit einer deiner Gruppen geteilt und bleibt deshalb sichtbar. Deine eigenen Fotos sind entfernt.'), 6000); else toast(T('Album verlassen')); }
      catch (e) { toast(errText(e)); }
    } },
  ] });
}
function albumMenu(a, titleEl) {
  const entry = App.stack.find(e => e.album === a);
  if (!isOwn(a)) { sharedAlbumMenu(a, entry); return; }
  sheet({ title: a.name, actions: [
    { label: T('Album herunterladen'), icon: 'download', onClick: () => downloadAlbum(a, entry) },
    { label: T('Automatisch füllen'), icon: 'filter', onClick: () => editAlbumFilters(a, entry) },
    { label: T('Fotos hinzufügen'), icon: 'plus', onClick: () => addPhotosToAlbum(a, entry) },
    { label: T('Personen hinzufügen'), icon: 'user', onClick: () => albumPeople(a) },
    { label: T('Link teilen'), icon: 'link', onClick: async () => { try { offerLink(await albumLink(a), a.name, () => removeAlbumLink(a)); } catch (e) { toast(T('Link konnte nicht erstellt werden')); } } },
    { label: T('Umbenennen'), icon: 'file', onClick: () => {
      const inp = h('input', { class: 'txt', value: a.name, enterkeyhint: 'done' });
      const go = async () => {
        const n = inp.value.trim(); if (!n || n === a.name) { s.close(); return; }
        s.close();
        try {
          await api(albumUrl(a.name), { method: 'MOVE', headers: { Destination: location.origin + albumUrl(n) } });
          a.name = n; a.cluster_id = UID + '/' + n; titleEl.textContent = n;
          const top = App.stack[App.stack.length - 1]; if (top && top.album === a) top.tl.query = `albums=${encodeURIComponent(a.cluster_id)}`;
          loadAlbums(true); markDirty(); App.collections?.render(); toast(T('Album umbenannt'));
        } catch (e) { toast(T('Umbenennen fehlgeschlagen')); }
      };
      const s = sheet({ title: T('Album umbenennen'), content: inp, actions: [{ label: T('Speichern'), icon: 'check', primary: true, keep: true, onClick: go }, { label: T('Abbrechen') }] });
      inp.onkeydown = e => { if (e.key === 'Enter') go(); };
      setTimeout(() => { inp.focus(); inp.select(); }, 300);
    } },
    { label: T('Album löschen'), icon: 'trash', danger: true, onClick: async () => {
      if (!await confirmSheet(T('Album „{name}“ löschen?', { name: a.name }), T('Nur das Album wird gelöscht. Die Fotos bleiben in deiner Zeitleiste.'), T('Album löschen'))) return;
      try { await api(albumUrl(a.name), { method: 'DELETE' }); App.pop(); loadAlbums(true); markDirty(); App.collections?.render(); toast(T('Album gelöscht')); }
      catch (e) { toast(T('Löschen fehlgeschlagen')); }
    } },
  ] });
}
async function removeFromAlbum(entry) {
  if (!entry || !entry.album) return;
  const a = entry.album, own = isOwn(a);
  let ps = entry.tl.selected(), kept = 0;
  const byFilter = ps.filter(p => p._filter).length;
  ps = ps.filter(p => !p._filter);
  const { ok, failed } = await eachPhoto(ps, async p => {
    const i = await info(p);
    // the server would also remove other people's photos: in a shared album only touch my own
    if (!own && i.owneruid !== UID) { kept++; throw new Error('not mine'); }
    for (const f of withHidden([p]).reverse()) {
      const x = f === p ? i : await info(f); if (!own && x.owneruid !== UID) continue;
      await api(`${albumPath(a)}/${encodeURIComponent(`${f.fileid}-${x.basename}`)}`, { method: 'DELETE', allow: f === p ? [] : [404] });
    }
  });
  entry.tl.setSelecting(false);
  entry.tl.removePhotos(ok);
  loadAlbums(true); markDirty();
  const msg = [];
  if (ok.length) msg.push(T('{n} aus dem Album entfernt', { n: plural(ok.length, 'Foto', 'Fotos') }));
  if (kept) msg.push(T('Du kannst nur deine eigenen Fotos entfernen'));
  if (byFilter) msg.push(T('{n} kommen aus dem automatischen Filter', { n: plural(byFilter, 'Foto', 'Fotos') }));
  if (failed - kept > 0) msg.push(T('{n} fehlgeschlagen', { n: failed - kept }));
  toast(msg.join(' · '), msg.length > 1 || kept ? 4000 : 2600);
}

// ---------------------------------------------------------------- albums that fill themselves (Nextcloud Photos' album filters)
const NC = 'http://nextcloud.org/ns', OC = 'http://owncloud.org/ns';
/** PROPFIND; returns [{href, get(ns, name)}] */
async function propfind(url, props, depth = 0) {
  const body = `<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:nc="${NC}" xmlns:oc="${OC}"><d:prop>${props.map(p => `<${p}/>`).join('')}</d:prop></d:propfind>`;
  const r = await api(url, { method: 'PROPFIND', headers: { Depth: String(depth), 'Content-Type': 'application/xml' }, body });
  const xml = new DOMParser().parseFromString(await r.text(), 'application/xml');
  return [...xml.getElementsByTagNameNS('DAV:', 'response')].map(e => ({ href: decodeURIComponent(e.getElementsByTagNameNS('DAV:', 'href')[0].textContent.replace(/\/$/, '')), dir: !!e.getElementsByTagNameNS('DAV:', 'collection').length, get: (ns, n) => e.getElementsByTagNameNS(ns, n)[0]?.textContent ?? '' }));
}
/** the filters that are really set, or null */
function parseFilters(txt) {
  let f; try { f = JSON.parse(txt || 'null'); } catch (e) { return null; }
  if (!f || typeof f !== 'object') return null;
  const set = Object.entries(f).filter(([, v]) => Array.isArray(v) && v.length);
  return set.length ? Object.fromEntries(set) : null;
}
/** days of an own album: Memories only lists photos added by hand, so photos found by the album's filters are merged in here */
async function albumDays(a) {
  const q = `albums=${encodeURIComponent(a.cluster_id)}`;
  const [days, props] = await Promise.all([getJSON(`${API}/days?${q}`), propfind(albumUrl(a.name), ['nc:filters']).catch(() => [])]);
  a.filters = parseFilters(props[0]?.get(NC, 'filters'));
  if (!a.filters) return days;
  const byHand = await photosOfDays(days.map(d => d.dayid), q);
  const have = new Set(byHand.map(p => p.fileid));
  const found = (await propfind(albumUrl(a.name), ['oc:fileid', 'nc:photos-album-file-origin', 'nc:metadata-photos-original_date_time'], 1)).slice(1)
    .filter(x => x.get(NC, 'photos-album-file-origin') === 'filters')
    .map(x => ({ fileid: +x.get(OC, 'fileid'), t: +x.get(NC, 'metadata-photos-original_date_time') })).filter(x => x.fileid && !have.has(x.fileid));
  // look the photos up around the day Photos knows; ask for the rest one by one
  const want = new Set(found.map(x => x.fileid)), ids = new Set();
  for (const x of found) if (x.t) { const d = Math.floor(x.t / 86400); ids.add(d - 1).add(d).add(d + 1); }
  const known = new Set(App.main.days.map(d => d.dayid));
  const extra = (await photosOfDays([...ids].filter(d => !known.size || known.has(d)))).filter(p => want.delete(p.fileid));
  const rest = [...want], worker = async () => {
    for (let id; (id = rest.pop());) try {
      const i = await info({ fileid: id });
      extra.push({ fileid: id, etag: i.etag, dayid: i.dayid, w: i.w, h: i.h, epoch: i.datetaken, basename: i.basename, mimetype: i.mimetype, size: i.size, ...(i.mimetype.startsWith('video/') ? { isvideo: 1 } : {}) });
    } catch (e) {} // not in Memories' index
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  for (const p of extra) p._filter = true;
  return toDays([...byHand, ...extra]);
}
async function photosOfDays(ids, q = '') {
  const out = [];
  for (let i = 0; i < ids.length; i += 40) out.push(...await getJSON(`${API}/days/${ids.slice(i, i + 40).join(',')}${q ? '?' + q : ''}`));
  return out;
}
const toDays = ps => {
  const m = new Map();
  for (const p of ps) { if (!m.has(p.dayid)) m.set(p.dayid, []); m.get(p.dayid).push(p); }
  return [...m].sort((a, b) => b[0] - a[0]).map(([dayid, detail]) => ({ dayid, count: detail.length, detail: detail.sort((a, b) => (b.epoch || 0) - (a.epoch || 0)) }));
};
const uniqText = a => [...new Set(a)];
/** Photos searches only in its own source folders: offer to add the Memories folders that it does not cover */
async function coverPhotoFolders() {
  let have; try { have = (await getJSON(`${OWN}/photos-folders`)).folders; } catch (e) { return; }
  // Photos searches in "files<folder>/…": the whole account is '', and neither "/" nor a slash at the end finds anything
  // Photos does not accept '' as a setting either: name the folders of the account instead
  const inside = (f, d) => !d.endsWith('/') && (f === d || f.startsWith(d + '/'));
  let want = uniqText(timelineFolders().map(f => f.replace(/\/+$/, '')));
  if (want.includes('')) want = (await propfind(davPath('/'), ['d:resourcetype'], 1)).slice(1).filter(x => x.dir).map(x => '/' + x.href.split('/').pop()).filter(x => !x.startsWith('/.'));
  const missing = want.filter(f => !have.some(d => d === '' || inside(f, d)));
  if (!missing.length) return;
  if (!await confirmSheet(T('Ordner für die Suche hinzufügen?'), T('Nextcloud Photos sucht zurzeit nicht in {f}. Ohne diesen Ordner bleibt das Album dort leer. Die Einstellung gilt auch für die Photos-App.', { f: missing.join(', ') }), T('Hinzufügen'), false)) return;
  await api(`${WEB}/index.php/apps/photos/api/v1/config/photosSourceFolders`, { method: 'PUT', headers: JSON_HDR, body: JSON.stringify({ value: JSON.stringify([...have, ...missing]) }) });
}
async function editAlbumFilters(a, entry) {
  let cur, tags = [], places = [];
  try {
    const [p, t, pl] = await Promise.all([propfind(albumUrl(a.name), ['nc:filters']), +H.dataset.nc >= 36 ? allTags().catch(() => []) : [] /* Photos can filter by tag since version 36 */, propfind(`${DAV}/photos/${encodeURIComponent(UID)}/places/`, ['nc:place-name'], 1).catch(() => [])]);
    cur = parseFilters(p[0].get(NC, 'filters')) || {}; tags = t;
    places = pl.slice(1).map(x => { const id = x.href.split('/places/').slice(1).join('/places/'); return { id, name: x.get(NC, 'place-name') || id }; });
  } catch (e) { toast(errText(e)); return; }
  const iso = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const range = cur['date-range']?.[0] || {}, sel = { tags: new Set((cur.tags || []).map(String)), places: new Set((cur.places || []).map(String)) };
  const from = h('input', { class: 'txt', type: 'date', 'aria-label': T('Von'), value: Number.isFinite(range.start) ? iso(range.start) : '' }), to = h('input', { class: 'txt', type: 'date', 'aria-label': T('Bis'), value: Number.isFinite(range.end) ? iso(range.end) : '' });
  const name = h('input', { class: 'txt', placeholder: T('z. B. IMG_ oder Urlaub'), value: (cur.name || []).join(' '), autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  const chips = (list, set) => h('div', { class: 'chips' }, list.map(x => h('button', { class: 'chip' + (set.has(String(x.id)) ? ' on' : ''), 'aria-pressed': String(set.has(String(x.id))), onclick: e => { const k = String(x.id), on = !set.has(k); if (on) set.add(k); else set.delete(k); e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-pressed', String(on)); } }, x.name)));
  const content = h('div', null, h('h4', null, T('Zeitraum')), h('div', { class: 'two' }, from, to),
    places.length ? [h('h4', null, T('Orte')), chips(places, sel.places)] : null, tags.length ? [h('h4', null, T('Schlagwörter')), chips(tags, sel.tags)] : null,
    h('h4', null, T('Dateiname enthält')), name);
  const store = async f => {
    await api(albumUrl(a.name), { method: 'PROPPATCH', headers: { 'Content-Type': 'application/xml' }, body: `<?xml version="1.0"?><d:propertyupdate xmlns:d="DAV:" xmlns:nc="${NC}"><d:set><d:prop><nc:filters>${xmlEsc(JSON.stringify(f))}</nc:filters></d:prop></d:set></d:propertyupdate>` });
    a.filters = parseFilters(JSON.stringify(f)); markDirty();
    await entry?.tl.reload();
  };
  const s = sheet({ title: T('Automatisch füllen'), text: T('Das Album zeigt zusätzlich alle Fotos, die zu diesen Angaben passen, auch neue.'), content, actions: [
    { label: T('Speichern'), icon: 'check', primary: true, keep: true, onClick: async btn => {
      const day = (v, end) => v ? new Date(v + 'T00:00:00').getTime() : null, f = { ...cur };
      for (const k of ['date-range', 'places', 'tags', 'name']) delete f[k];
      if (from.value && to.value && from.value > to.value) { toast(T('„Von“ liegt nach „Bis“')); return; }
      if (from.value || to.value) f['date-range'] = [{ start: day(from.value), end: day(to.value) }, ...(cur['date-range'] || []).slice(1)];
      if (sel.places.size) f.places = [...sel.places]; if (sel.tags.size) f.tags = [...sel.tags];
      const words = name.value.trim().split(/\s+/).filter(Boolean); if (words.length) f.name = words;
      btn.disabled = true;
      try { if (Object.keys(f).length) await coverPhotoFolders().catch(e => console.warn(e)); await store(f); // the filter itself does not depend on it
        s.close(); toast(Object.keys(f).length ? T('{n} im Album', { n: plural(entry?.tl.total ?? 0, 'Foto', 'Fotos') }) : T('Filter entfernt')); }
      catch (e) { btn.disabled = false; toast(errText(e)); }
    } },
    ...(Object.keys(cur).length ? [{ label: T('Filter entfernen'), icon: 'x', danger: true, onClick: async () => { try { await store({}); toast(T('Filter entfernt')); } catch (e) { toast(errText(e)); } } }] : []),
    { label: T('Abbrechen') }] });
  s.el.classList.add('tall');
}
const xmlEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- People (Recognize): rename, merge
const faceDav = (name) => `${DAV}/recognize/${encodeURIComponent(UID)}/faces/${encodeURIComponent(name)}`;
const personKey = p => String(p.name || p.cluster_id);
// Recognize's DAV endpoint needs a short-lived API key, which Memories hands out
let recKey = null;
async function recApi(url, opts = {}, retry = true) {
  if (!recKey || Date.now() - recKey.t > 5 * 60e3) recKey = { k: (await getJSON(`${API}/recognize/api-key`)).apiKey, t: Date.now() };
  const r = await api(url, { ...opts, headers: { ...(opts.headers || {}), 'X-Recognize-Api-Key': recKey.k }, allow: [...(opts.allow || []), 401], noReload: true });
  if (r.status === 401) { recKey = null; if (retry) return recApi(url, opts, false); throw new Error('HTTP 401'); } // expired key: get a new one once
  return r;
}
const personLabel = p => p.name || T('Unbenannte Person');
// with cover + cover_etag Memories answers cacheably (a week) instead of cropping the face again on every request
const personImg = p => `${API}/clusters/recognize/preview?name=${encodeURIComponent(p.cluster_id)}` + (p.cover ? `&cover=${p.cover}&cover_etag=${p.cover_etag || ''}` : '');
/** album/place cover: the pre-generated 256 px preview of the cover photo (cached by the service worker) */
const clusterImg = (b, x) => {
  const id = x.cover || x.last_added_photo, etag = x.cover_etag || x.last_added_photo_etag;
  return id && etag ? preview({ fileid: id, etag }, 256) : `${API}/clusters/${b}/preview?name=${encodeURIComponent(x.cluster_id)}`;
};
const peopleChanged = () => { markDirty(); if (App.search && App.cur === 'search') App.search.show(); };
async function davList(url) {
  const r = await recApi(url, { method: 'PROPFIND', headers: { Depth: '1', 'Content-Type': 'application/xml' }, body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>' });
  const xml = new DOMParser().parseFromString(await r.text(), 'application/xml');
  const hrefs = [...xml.getElementsByTagNameNS('DAV:', 'href')].map(e => e.textContent.replace(/\/$/, ''));
  return hrefs.slice(1).map(x => decodeURIComponent(x.split('/').pop()));
}
const openPerson = p => App.openCluster(personLabel(p), `recognize=${encodeURIComponent(UID + '/' + p.cluster_id)}`, '', { person: p });
const openUnassigned = () => App.openCluster(T('Nicht zugeordnete Gesichter'), `recognize=${encodeURIComponent(UID + '/NULL')}&facerect=1`, '', { unassigned: true, emptyText: T('Alle Gesichter sind zugeordnet') });
function personMenu(p, entry) {
  sheet({ title: personLabel(p), actions: [
    { label: p.name ? T('Umbenennen') : T('Namen hinzufügen'), icon: 'user', onClick: () => renamePerson(p, entry) },
    { label: T('Mit anderer Person zusammenführen'), icon: 'merge', onClick: () => mergePerson(p, entry) },
    { label: T('Person löschen'), icon: 'trash', danger: true, onClick: async () => {
      if (!await confirmSheet(T('„{name}“ löschen?', { name: personLabel(p) }), T('Die Fotos bleiben erhalten. Die Gesichter sind danach niemandem mehr zugeordnet.'), T('Löschen'))) return;
      try { await recApi(faceDav(personKey(p)), { method: 'DELETE' }); if (entry) App.pop(); peopleChanged(); toast(T('Person gelöscht')); }
      catch (e) { toast(errText(e)); }
    } },
  ] });
}
/** choose a person from the grid; with allowNew a typed name that does not exist yet can be picked too */
async function pickPerson({ title, exclude, allowNew, onPick }) {
  const list = (await getJSON(`${API}/clusters/recognize`).catch(() => [])).filter(x => x.cluster_id !== exclude).sort((a, b) => (!!b.name - !!a.name) || b.count - a.count);
  const inp = h('input', { class: 'txt', type: 'search', placeholder: allowNew ? T('Person suchen oder neuer Name') : T('Person suchen'), autocomplete: 'off', autocapitalize: 'words' });
  const grid = h('div', { class: 'pgrid' }), fresh = h('div');
  const pick = x => { s.close(); onPick(x); };
  const render = () => {
    const name = inp.value.trim(), q = name.toLocaleLowerCase(); grid.textContent = ''; fresh.textContent = '';
    if (allowNew && name && !list.some(x => (x.name || '').trim().toLocaleLowerCase() === q)) fresh.append(h('button', { class: 'act primary', onclick: () => /^\d+$/.test(name) ? toast(T('Ein Name darf nicht nur aus Ziffern bestehen')) : pick({ name, isNew: true }) }, icon('plus'), T('Neue Person „{name}“', { name })));
    for (const x of list.filter(x => !q || (x.name || '').toLocaleLowerCase().includes(q)).slice(0, 60))
      grid.append(h('button', { class: 'person', onclick: () => pick(x) }, h('img', { src: personImg(x), loading: 'lazy', alt: '' }), h('div', null, x.name || h('small', null, plural(x.count, 'Foto', 'Fotos')))));
  };
  inp.oninput = render; render();
  const s = sheet({ title, content: h('div', null, inp, fresh, grid), actions: [{ label: T('Abbrechen') }] });
}
/** give faces to a person; from: the person they belong to now, or null for faces without a person */
async function moveFaces(ps, from, to) {
  const src = from ? faceDav(personKey(from)) : `${DAV}/recognize/${encodeURIComponent(UID)}/unassigned-faces`, dst = faceDav(personKey(to));
  try { if (to.isNew) await recApi(dst, { method: 'MKCOL' }); } catch (e) { toast(errText(e)); return; }
  const r = await eachPhoto(ps.filter(p => p.faceid), p => { const f = '/' + encodeURIComponent(`${p.faceid}-${p.basename}`); return recApi(src + f, { method: 'MOVE', headers: { Destination: location.origin + dst + f } }); });
  for (const st of App.stack) if (from ? st.person === from : st.unassigned) st.tl.removeFaces(r.ok);
  peopleChanged();
  report(r, T('{n} zu „{name}“ verschoben', { n: plural(r.ok.length, 'Foto', 'Fotos'), name: personLabel(to) }));
}
function renamePerson(p, entry) {
  const inp = h('input', { class: 'txt', value: p.name || '', placeholder: T('Name'), enterkeyhint: 'done', autocapitalize: 'words' });
  const go = async () => {
    const n = inp.value.trim(); if (!n || n === p.name) { s.close(); return; }
    s.close();
    // Recognize compares names like the database does: upper/lower case and trailing spaces don't count
    const same = x => (x.name || '').trim().toLocaleLowerCase() === n.toLocaleLowerCase();
    const other = (await getJSON(`${API}/clusters/recognize`).catch(() => [])).find(x => same(x) && x.cluster_id !== p.cluster_id);
    if (other) { // a person with this name exists already: that is a merge
      if (await confirmSheet(T('„{name}“ gibt es schon', { name: n }), T('Sollen die beiden Personen zusammengeführt werden?'), T('Zusammenführen'), false)) doMerge(p, other, entry);
      return;
    }
    try {
      await recApi(faceDav(personKey(p)), { method: 'MOVE', headers: { Destination: location.origin + faceDav(n) } });
      p.name = n; if (entry) entry.titleEl.textContent = n;
      peopleChanged(); toast(T('Person umbenannt'));
    } catch (e) { toast(e.message === 'HTTP 403' ? T('„{name}“ gibt es schon', { name: n }) : T('Umbenennen fehlgeschlagen')); }
  };
  const s = sheet({ title: p.name ? T('Person umbenennen') : T('Namen hinzufügen'), content: inp, actions: [{ label: T('Speichern'), icon: 'check', primary: true, keep: true, onClick: go }, { label: T('Abbrechen') }] });
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => { inp.focus(); inp.select(); }, 300);
}
const mergePerson = (p, entry) => pickPerson({ title: T('Zusammenführen mit …'), exclude: p.cluster_id, onPick: async x => {
  if (await confirmSheet(T('Personen zusammenführen?'), T('Alle Fotos von „{a}“ werden „{b}“ zugeordnet.', { a: personLabel(p), b: personLabel(x) }), T('Zusammenführen'), false)) doMerge(p, x, entry);
} });
async function doMerge(src, dst, entry) {
  let files;
  try { files = await davList(faceDav(personKey(src))); } catch (e) { toast(T('Zusammenführen fehlgeschlagen')); return; }
  const bar = App.progress(true); let done = 0, failed = 0, i = 0;
  const worker = async () => {
    while (i < files.length) {
      const f = files[i++];
      try { await recApi(faceDav(personKey(src)) + '/' + encodeURIComponent(f), { method: 'MOVE', headers: { Destination: location.origin + faceDav(personKey(dst)) + '/' + encodeURIComponent(f) } }); done++; }
      catch (e) { failed++; }
      bar((done + failed) / files.length);
    }
  };
  await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
  App.progress(false); peopleChanged();
  toast(failed ? T('{done} zusammengeführt, {failed} fehlgeschlagen', { done, failed }) : T('Personen zusammengeführt'));
  if (entry) { App.pop(); setTimeout(() => openPerson(dst), 340); }
}

// ---------------------------------------------------------------- Papierkorb (restore or delete for good)
async function openTrash() {
  const view = h('div', { class: 'view push enter' });
  const sc = h('div', { class: 'scroller' });
  const sub = h('div', { class: 'sub' }, T('Wird geladen …'));
  const allBtn = h('button', { class: 'iconbtn', style: 'width:auto;padding:0 12px;font-weight:600;color:var(--accent)' }, T('Alle'));
  const emptyBtn = h('button', { class: 'iconbtn', style: 'color:var(--danger)', 'aria-label': T('Papierkorb leeren'), onclick: async () => {
    // only the photos and videos listed here, never other files from the Nextcloud trash
    if (!items.length || !await confirmSheet(T('Papierkorb leeren?'), T('{n} werden endgültig gelöscht. Das kann nicht rückgängig gemacht werden. Andere Dateien im Nextcloud-Papierkorb bleiben erhalten.', { n: plural(items.length, 'Element', 'Elemente') }), T('Papierkorb leeren'))) return;
    sel.clear(); items.forEach(i => sel.add(i)); purge();
  } }, icon('trash'));
  const topbar = h('div', { class: 'topbar', style: 'padding-left:calc(4px + var(--sal))' }, h('button', { class: 'iconbtn', onclick: () => App.pop() }, icon('back')), h('div', { class: 'ttl' }, h('h1', null, T('Papierkorb')), sub), allBtn, emptyBtn);
  const grid = h('div', { class: 'tl-grid', style: 'grid-template-columns:repeat(4,1fr);grid-auto-rows:calc((100vw - 6px) / 4)' });
  const bar = h('div', { class: 'selbar' });
  sc.append(h('div', { class: 'pad-top', style: 'height:calc(var(--topbar-h) + var(--sat) + 6px)' }), h('p', { style: 'margin:0 16px 12px;color:var(--text2);font-size:14px' }, T('Tippe Fotos an, um sie auszuwählen. Gedrückt halten und ziehen wählt mehrere aus.')), grid, h('div', { style: 'height:calc(var(--tabbar-h) + var(--sab) + 20px)' }));
  view.append(sc, topbar, bar);
  $('#app').insertBefore(view, App.tabbar);
  App.tabbar.classList.add('hide');
  requestAnimationFrame(() => requestAnimationFrame(() => view.classList.remove('enter')));
  let items = [];
  const sel = new Set();
  const upd = () => { bar.classList.toggle('show', sel.size > 0); allBtn.textContent = sel.size && sel.size === items.length ? T('Keine') : T('Alle'); sub.textContent = sel.size ? T('{n} ausgewählt', { n: sel.size }) : plural(items.length, 'Element', 'Elemente'); };
  const tl = { setSelecting() { sel.clear(); for (const c of grid.children) c.classList.remove('on'); upd(); }, selected: () => [], photosChanged() {}, removePhotos() {} };
  App.stack.push({ view, tl, topbar });
  App.edgeSwipe(view, () => App.pop());
  const render = () => {
    grid.textContent = '';
    for (const it of items) {
      const img = h('img', { alt: '', decoding: 'async', loading: 'lazy' }); img.onload = () => img.classList.add('ld');
      img.src = `${WEB}/index.php/apps/files_trashbin/preview?fileId=${it.fileid}&x=256&y=256&a=0`;
      const c = h('div', { class: 'cell' }, img, it.mimetype.startsWith('video/') ? h('div', { class: 'badge' }, icon('play', 'fill')) : null, h('div', { class: 'sel', style: 'display:block' }));
      c.onclick = () => { if (suppress) { suppress = false; return; } setSel(c, !sel.has(it)); upd(); };
      c._it = it; grid.append(c);
    }
    emptyBtn.style.display = allBtn.style.display = items.length ? '' : 'none';
    if (!items.length) grid.replaceWith(h('div', { class: 'empty' }, icon('trash'), h('div', null, T('Der Papierkorb ist leer'))));
    upd();
  };
  // press and hold, then drag across cells to select (or deselect) several, like in the timeline
  let suppress = false, lp = null;
  const setSel = (c, on) => { if (on) sel.add(c._it); else sel.delete(c._it); c.classList.toggle('on', on); };
  const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('.cell'); };
  sc.addEventListener('pointerdown', e => {
    const c = e.target.closest('.cell'); if (!c || !c._it) return;
    lp = { x: e.clientX, y: e.clientY, fired: false, t: setTimeout(() => { lp.fired = true; suppress = true; lp.mode = !sel.has(c._it); setSel(c, lp.mode); lp.last = c; upd(); navigator.vibrate?.(10); }, 380) };
  });
  const lpCancel = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  const dragTo = (x, y) => { const c = cellAt(x, y); if (c && c._it && c !== lp.last) { setSel(c, lp.mode); lp.last = c; upd(); } };
  sc.addEventListener('pointermove', e => { if (!lp) return; if (!lp.fired) { if (Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) lpCancel(); return; } if (e.pointerType === 'mouse') dragTo(e.clientX, e.clientY); });
  sc.addEventListener('pointerup', () => { if (lp && lp.fired) setTimeout(() => { suppress = false; }, 400); lpCancel(); });
  sc.addEventListener('pointercancel', () => { if (lp && !lp.fired) lpCancel(); });
  sc.addEventListener('touchmove', e => {
    if (!lp || !lp.fired) return; e.preventDefault();
    const t = e.touches[0]; dragTo(t.clientX, t.clientY);
    const r = sc.getBoundingClientRect(); if (t.clientY < r.top + 120) sc.scrollTop -= 12; else if (t.clientY > r.bottom - 120) sc.scrollTop += 12;
  }, { passive: false });
  sc.addEventListener('touchend', () => { if (lp && lp.fired) { setTimeout(() => { suppress = false; }, 400); clearTimeout(lp.t); lp = null; } });
  sc.addEventListener('contextmenu', e => e.preventDefault());
  allBtn.onclick = () => { const all = sel.size !== items.length; sel.clear(); if (all) items.forEach(i => sel.add(i)); for (const c of grid.children) c.classList.toggle('on', sel.has(c._it)); upd(); };
  const run = async (fn, okMsg) => {
    const list = [...sel], { ok, failed } = await eachPhoto(list, fn), gone = new Set(ok);
    items = items.filter(x => !gone.has(x)); sel.clear(); render();
    toast(okMsg(ok.length) + (failed ? ' · ' + T('{n} fehlgeschlagen', { n: failed }) : ''), failed ? 4000 : 2600);
  };
  const seg = p => p.split('/').map(encodeURIComponent).join('/');
  const purge = () => run(it => api(DAV + seg(it.trash_path), { method: 'DELETE' }), n => T('{n} endgültig gelöscht', { n: plural(n, 'Element', 'Elemente') }));
  bar.append(
    h('button', { onclick: () => run(it => api(DAV + seg(it.trash_path), { method: 'MOVE', headers: { Destination: location.origin + `${DAV}/trashbin/${encodeURIComponent(UID)}/restore/${encodeURIComponent(it.trash_path.split('/').pop())}` } }),
      n => { App.main.reload().catch(() => {}); return T('{n} wiederhergestellt', { n: plural(n, 'Element', 'Elemente') }); }) }, icon('refresh'), T('Wiederherstellen')),
    h('button', { class: 'danger', onclick: async () => {
      if (!await confirmSheet(T('{n} endgültig löschen?', { n: plural(sel.size, 'Element', 'Elemente') }), T('Das kann nicht rückgängig gemacht werden.'), T('Endgültig löschen'))) return;
      purge();
    } }, icon('trash'), T('Endgültig löschen')));
  try { items = (await getJSON(API + '/trash/list')).sort((a, b) => b.deletion_time - a.deletion_time); render(); }
  catch (e) { sub.textContent = T('Konnte nicht geladen werden'); }
}

// ================================================================ Timeline (virtualized photo grid)
const COLS = [3, 4, 5, 7];
class Timeline {
  /** query: extra /api/days params ("albums=…"), opts: {memories, title} */
  constructor(scroller, query = '', opts = {}) {
    this.sc = scroller; this.query = query; this.opts = opts;
    this.colsIdx = +(localStorage.getItem('fpCols') ?? 1); if (!COLS[this.colsIdx]) this.colsIdx = 1;
    this.days = []; this.byId = new Map(); this.rendered = new Map(); this.pending = new Set(); this.loading = new Map();
    this.sel = new Set(); this.selecting = false;
    this.inner = h('div', { class: 'tl' });
    this.top = h('div'); // header area (padding + memories)
    sc_append(scroller, this.top, this.inner);
    this.fs = new FastScroller(this);
    scroller.addEventListener('scroll', () => this.onScroll(), { passive: true });
    new ResizeObserver(() => { if (this.sc.clientWidth && this.sc.clientWidth !== this.w) this.layout(true); }).observe(scroller);
    this.bindGestures();
  }
  get cols() { return COLS[this.colsIdx]; }
  async load() {
    const cacheKey = 'fpDays:' + UID;
    if (!this.days.length && this.query === '') {
      try { const c = JSON.parse(localStorage.getItem(cacheKey) || 'null'); if (c) this.setDays(c, true); } catch (e) {}
    }
    const q = this.query ? '?' + this.query : '';
    const list = this.opts.loader ? await this.opts.loader() : await getJSON(API + '/days' + q);
    if (this.query === '') try { localStorage.setItem(cacheKey, JSON.stringify(list.map(d => d.detail ? { dayid: d.dayid, count: d.count, detail: d.detail } : { dayid: d.dayid, count: d.count }))); } catch (e) {}
    this.loaded = true;
    if (this.force) { this.force = false; for (const d of this.days) d.stale = !!d.photos; } // read again, but usable until then
    this.setDays(list);
    if (this.opts.memories) this.buildMemories();
    return this;
  }
  reload() { this.force = true; return this.load(); }
  /** cheap refresh: re-read the day list, keep loaded days whose photo count did not change */
  refresh() { return this.load(); }
  setDays(list, fromCache) {
    const old = this.byId, view = l => this.opts.reverse ? groupPhotos(l).reverse() : groupPhotos(l); // photos as shown
    const fresh = list.filter(d => d.count > 0);
    if (this.opts.reverse) fresh.sort((a, b) => a.dayid - b.dayid);
    // "raw" is the server's count; "count" can be lower (stacked RAW files, folded copies)
    if (!fromCache && this.days.length && fresh.length === this.days.length && fresh.every((d, i) => d.dayid === this.days[i].dayid && d.count === this.days[i].raw)) {
      // nothing moved (the usual case when coming back to the app): keep layout and thumbnails, only take new details
      let moved = false;
      for (const d of fresh) if (d.detail) {
        const day = this.byId.get(d.dayid); day.photos = view(d.detail); day.stale = false; for (const p of day.photos) p._day = day;
        if (day.photos.length !== day.count) { day.count = day.photos.length; moved = true; continue; }
        const el = this.rendered.get(day); if (el) this.fillDay(day, el);
      }
      if (moved) this.recount(); else this.render(); // days without details are read again
      this.opts.onCount?.(this.total);
      return;
    }
    this.days = fresh.map(d => {
      const o = old.get(d.dayid);
      const day = { dayid: d.dayid, count: d.count, raw: d.count, photos: null };
      if (d.detail) day.photos = view(d.detail); else if (o && o.photos && o.raw === d.count && !fromCache) { day.photos = o.photos; day.stale = o.stale; }
      if (day.photos) { day.count = day.photos.length; for (const p of day.photos) p._day = day; }
      return day;
    }).filter(d => d.count > 0);
    this.byId = new Map(this.days.map(d => [d.dayid, d]));
    this.total = this.days.reduce((a, d) => a + d.count, 0);
    for (const [, el] of this.rendered) el.remove();
    this.rendered.clear();
    this.layout();
    this.opts.onCount?.(this.total);
  }
  /** after days changed their number of photos */
  recount() {
    this.days = this.days.filter(d => d.count > 0); this.byId = new Map(this.days.map(d => [d.dayid, d]));
    this.total = this.days.reduce((a, d) => a + d.count, 0);
    this.layout(true); this.opts.onCount?.(this.total);
  }
  layout(keepAnchor) {
    const anchor = keepAnchor ? this.anchor() : null;
    const W0 = this.sc.clientWidth || innerWidth; this.w = W0;
    const W = W0 - cssPx('var(--sal)') - cssPx('var(--sar)'); // the grid is padded by the notch insets in landscape
    const gap = 2, cols = this.cols;
    this.cell = (W - gap * (cols - 1)) / cols; this.gap = gap;
    let y = 0, lastMonth = null, cum = 0;
    for (const d of this.days) {
      const mk = monthKey(d.dayid);
      d.month = mk !== lastMonth; lastMonth = mk;
      d.y = y; d.start = cum; cum += d.count;
      d.rows = Math.ceil(d.count / cols);
      d.h = (d.month ? 52 : 0) + 40 + d.rows * this.cell + (d.rows - 1) * gap + 6;
      y += d.h;
    }
    this.height = y;
    this.inner.style.height = y + 'px';
    for (const [, el] of this.rendered) el.remove();
    this.rendered.clear();
    if (!this.days.length && this.loaded && !this.emptyEl) {
      this.emptyEl = h('div', { class: 'empty' }, icon('photos'), h('div', null, this.opts.emptyText || T('Keine Fotos')));
      this.inner.append(this.emptyEl);
    } else if (this.days.length && this.emptyEl) { this.emptyEl.remove(); this.emptyEl = null; }
    if (anchor) this.sc.scrollTop = anchor.day.y + this.inner.offsetTop + anchor.off * (anchor.day.h);
    this.render(); this.fs.update(true);
  }
  anchor() {
    const st = this.sc.scrollTop - this.inner.offsetTop + this.sc.clientHeight / 3;
    const d = this.dayAt(st); if (!d) return null;
    return { day: d, off: (st - d.y) / d.h - (this.sc.clientHeight / 3) / d.h };
  }
  dayAt(y) { // binary search
    const a = this.days; let lo = 0, hi = a.length - 1;
    if (!a.length) return null;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m].y <= y) lo = m; else hi = m - 1; }
    return a[lo];
  }
  dayIndexAt(y) { const d = this.dayAt(y); return d ? this.days.indexOf(d) : -1; }
  onScroll() {
    const now = performance.now(), st = this.sc.scrollTop;
    if (this.lastT) this.speed = Math.abs(st - this.lastY) / Math.max(1, now - this.lastT) * 1000 / (this.sc.clientHeight || innerHeight); // screens per second
    this.lastT = now; this.lastY = st;
    clearTimeout(this.settleT); this.settleT = setTimeout(() => { this.speed = 0; this.render(); }, 120);
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = null; this.render(); this.fs.update(); this.opts.onScroll?.(this.sc.scrollTop); });
  }
  render() {
    if (!this.days.length) return;
    const off = this.inner.offsetTop, vh = this.sc.clientHeight || innerHeight;
    const top = this.sc.scrollTop - off - vh * 0.75, bot = this.sc.scrollTop - off + vh * 1.75;
    let i = Math.max(0, this.dayIndexAt(top));
    const want = new Set();
    for (; i < this.days.length && this.days[i].y < bot; i++) want.add(this.days[i]);
    for (const [d, el] of this.rendered) if (!want.has(d)) { for (const img of el.getElementsByTagName('img')) img.removeAttribute('src'); el.remove(); this.rendered.delete(d); }
    for (const d of want) if (!this.rendered.has(d)) { const el = this.renderDay(d); this.rendered.set(d, el); this.inner.append(el); }
    // while flinging or dragging the fast scroller, only lay out placeholders; load once the list slows down
    if (this.fs.dragging || this.speed > 3) return;
    const need = [...want].filter(d => !d.photos || d.stale);
    if (need.length) this.fetchDays(need);
    this.loadImages(this.sc.scrollTop - off - vh * 0.5, this.sc.scrollTop - off + vh * 1.5);
  }
  /** set the thumbnail URL only for rows near the screen (a day with 400 photos must not load 400 at once) */
  loadImages(top, bot) {
    const pitch = this.cell + this.gap;
    for (const [d, el] of this.rendered) {
      if (!d.photos || d.y > bot || d.y + d.h < top) continue;
      const gy = d.y + (d.month ? 52 : 0) + 40;
      const r0 = Math.max(0, Math.floor((top - gy) / pitch)), r1 = Math.min(d.rows - 1, Math.floor((bot - gy) / pitch));
      const cells = el._grid.children;
      for (let k = r0 * this.cols; k <= Math.min(d.count - 1, (r1 + 1) * this.cols - 1); k++) {
        const img = cells[k]?._img;
        if (img && !img.src) img.src = img._src;
      }
    }
  }
  renderDay(d) {
    const el = h('div', { class: 'tl-day', style: `top:${d.y}px;height:${d.h}px` });
    const dt = dayDate(d.dayid);
    if (d.month) el.append(h('div', { class: 'tl-month' }, F.month.format(dt)));
    const chk = h('button', { class: 'chk', onclick: (e) => { e.stopPropagation(); this.toggleDay(d); } });
    el.append(h('div', { class: 'tl-head' }, h('span', null, (dt.getUTCFullYear() === nowYear ? F.dayH : F.dayHY).format(dt)), chk));
    const grid = h('div', { class: 'tl-grid', style: `grid-template-columns:repeat(${this.cols},1fr);grid-auto-rows:${this.cell}px` });
    el.append(grid); el._grid = grid; el._chk = chk;
    this.fillDay(d, el);
    return el;
  }
  fillDay(d, el) {
    const grid = el._grid; grid.textContent = '';
    const ts = thumbSize(this.cell);
    for (let k = 0; k < d.count; k++) {
      const p = d.photos?.[k];
      const c = h('div', { class: 'cell' });
      if (p) {
        c._p = p; p._day = d;
        const img = h('img', { decoding: 'async', alt: '' });
        img.onload = () => img.classList.add('ld');
        img._src = p.facerect ? this.faceCrop(p, img) : preview(p, ts); c._img = img; // the URL is set by loadImages() when the row comes near the screen
        c.append(img);
        const name = p.shared_by && (this.query !== '' || cfg('show_owner_name_timeline', false)) ? p.shared_by : cfg('show_photo_basename', false) ? p.basename : '';
        if (name) c.append(h('div', { class: 'cap' }, name));
        if (p.pano && !p.isvideo) c.append(h('div', { class: 'badge' }, icon('pano')));
        else if (p.stackraw) c.append(h('div', { class: 'badge' }, 'RAW'));
        if (p.isvideo) c.append(h('div', { class: 'badge' }, p.video_duration ? dur(p.video_duration) : '', icon('play', 'fill')));
        if (p.isfavorite) c.append(h('div', { class: 'fav' }, icon('star', 'fill')));
        c.append(h('div', { class: 'sel' }));
        if (this.sel.has(kOf(p))) c.classList.add('on');
      }
      grid.append(c);
    }
    this.updateDayChk(d, el);
    if (!this.loadQueued) { this.loadQueued = true; requestAnimationFrame(() => { this.loadQueued = false; if (!(this.fs.dragging || this.speed > 3)) { const off = this.inner.offsetTop, vh = this.sc.clientHeight || innerHeight; this.loadImages(this.sc.scrollTop - off - vh * 0.5, this.sc.scrollTop - off + vh * 1.5); } }); }
  }
  /** for faces without a person: zoom the picture to the face, otherwise nobody knows who is meant */
  faceCrop(p, img) {
    const r = p.facerect, W = p.w || 1, Hh = p.h || 1, side = Math.min(W, Hh, Math.max(r.w * W, r.h * Hh) * 1.6);
    const x = Math.min(Math.max(0, (r.x + r.w / 2) * W - side / 2), W - side), y = Math.min(Math.max(0, (r.y + r.h / 2) * Hh - side / 2), Hh - side);
    img.style.cssText = `width:${W / side * 100}%;height:${Hh / side * 100}%;left:${-x / side * 100}%;top:${-y / side * 100}%;max-width:none`;
    return preview(p, 1024, false);
  }
  async fetchDays(days) {
    for (const d of days) if (!this.loading.has(d.dayid)) this.pending.add(d.dayid);
    if (this.fetchTimer) return;
    this.fetchTimer = setTimeout(() => { this.fetchTimer = null; this.pumpFetch(); }, 30);
  }
  /** at most 2 detail requests at a time, days nearest to the screen first; days that scrolled away are dropped */
  pumpFetch() {
    const mid = this.sc.scrollTop - this.inner.offsetTop + (this.sc.clientHeight || innerHeight) / 2;
    for (const id of this.pending) { const d = this.byId.get(id); if (!d || (d.photos && !d.stale) || !this.rendered.has(d)) this.pending.delete(id); }
    while ((this.inflight || 0) < 2 && this.pending.size) {
      const ids = [...this.pending].sort((a, b) => Math.abs(this.byId.get(a).y - mid) - Math.abs(this.byId.get(b).y - mid)).slice(0, 12);
      ids.forEach(i => this.pending.delete(i));
      this.inflight = (this.inflight || 0) + 1;
      this.fetchBatch(ids).finally(() => { this.inflight--; this.pumpFetch(); });
    }
  }
  fetchBatch(ids) {
    const q = this.query ? '?' + this.query : '';
    const pr = getJSON(`${API}/days/${ids.join(',')}${q}`).then(list => {
      const g = new Map(ids.map(i => [i, []]));
      for (const p of list) g.get(p.dayid)?.push(p);
      let relayout = false;
      for (const [id, photos] of g) {
        const d = this.byId.get(id); if (!d) continue;
        d.stale = false; d.photos = groupPhotos(photos); if (this.opts.reverse) d.photos.reverse();
        for (const p of d.photos) p._day = d;
        if (d.photos.length !== d.count) { d.count = d.photos.length; relayout = true; }
      }
      if (relayout) this.recount();
      else for (const id of ids) { const d = this.byId.get(id), el = d && this.rendered.get(d); if (el) this.fillDay(d, el); }
    }).catch(e => console.warn(e)).finally(() => ids.forEach(i => this.loading.delete(i)));
    ids.forEach(i => this.loading.set(i, pr));
    return pr;
  }
  async ensureDay(d) {
    if (d.photos && !d.stale) return d;
    if (this.loading.has(d.dayid)) await this.loading.get(d.dayid);
    if (!d.photos || d.stale) await this.fetchBatch([d.dayid]);
    return this.byId.get(d.dayid) || d;
  }
  // global index <-> photo (for the viewer)
  dayOfIndex(i) {
    const a = this.days; let lo = 0, hi = a.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m].start <= i) lo = m; else hi = m - 1; }
    return a[lo];
  }
  async photoAt(i) {
    if (i < 0 || i >= this.total) return null;
    const d = await this.ensureDay(this.dayOfIndex(i));
    if (!d.photos) throw new Error('failed to fetch');
    return d.photos[i - d.start] || null;
  }
  /** the day of a photo and its place in it; also after the day was read again, which makes new objects */
  locate(p) {
    const d = this.byId.get(p?._day?.dayid); if (!d?.photos) return [d, -1];
    const k = d.photos.indexOf(p), id = kOf(p); return [d, k < 0 ? d.photos.findIndex(x => kOf(x) === id) : k];
  }
  indexOf(p) { const [d, k] = this.locate(p); return k < 0 ? -1 : d.start + k; }
  cellOf(p) {
    const [d, k] = this.locate(p); return (k >= 0 && this.rendered.get(d)?._grid.children[k]) || null;
  }
  rectOf(p) {
    const c = this.cellOf(p); if (!c) return null;
    const r = c.getBoundingClientRect();
    const vh = innerHeight; if (r.bottom < 0 || r.top > vh) return null;
    return r;
  }
  reveal(p) { // scroll so the photo is visible (after closing the viewer)
    const [d, k] = this.locate(p), row = Math.floor(k / this.cols); if (k < 0) return;
    const y = this.inner.offsetTop + d.y + (d.month ? 52 : 0) + 40 + row * (this.cell + this.gap);
    const st = this.sc.scrollTop, vh = this.sc.clientHeight;
    const topLim = 110, botLim = vh - 130 - this.cell;
    if (y - st < topLim) this.sc.scrollTop = y - topLim; else if (y - st > botLim) this.sc.scrollTop = y - botLim;
    this.render();
  }
  scrollToDay(id) {
    const d = this.days.find(x => x.dayid <= id) || this.days[this.days.length - 1];
    if (d) this.sc.scrollTop = this.inner.offsetTop + d.y - 100;
  }
  // ---- mutations
  photosChanged(ps) { const ds = new Set(ps.map(p => p._day).filter(Boolean)); for (const d of ds) { const el = this.rendered.get(d); if (el) this.fillDay(d, el); } }
  removePhotos(ps) {
    const ids = new Set(ps.map(p => p.fileid));
    let n = 0;
    for (const d of this.days) if (d.photos) { const before = d.photos.length; d.photos = d.photos.filter(p => !ids.has(p.fileid)); const diff = before - d.photos.length; if (diff) { d.count -= diff; d.raw -= diff; n += diff; } }
    if (n) { this.days = this.days.filter(d => d.count > 0); this.byId = new Map(this.days.map(d => [d.dayid, d])); this.total -= n; this.layout(true); this.opts.onCount?.(this.total); }
  }
  removeFaces(ps) { const ids = new Set(ps.map(p => p.faceid)); for (const d of this.days) if (d.photos) { const b = d.photos.length; d.photos = d.photos.filter(p => !ids.has(p.faceid)); d.count = d.photos.length; d.raw -= b - d.count; } this.recount(); }
  /** the same photos were changed in another view (new etag after rotating): take over their data */
  syncPhotos(ps) {
    const m = new Map(ps.map(p => [p.fileid, p])), hit = [];
    for (const d of this.days) for (const p of d.photos || []) { const n = m.get(p.fileid); if (n) { p.etag = n.etag; p.w = n.w; p.h = n.h; hit.push(p); } }
    this.photosChanged(hit);
  }
  // ---- selection
  setSelecting(on) {
    this.selecting = on; this.sc.classList.toggle('selecting', on);
    if (!on) { this.sel.clear(); for (const [d, el] of this.rendered) { for (const c of el._grid.children) c.classList.remove('on'); this.updateDayChk(d, el); } }
    this.opts.onSelect?.(this.sel.size, on);
  }
  toggle(p, force) {
    const on = force ?? !this.sel.has(kOf(p));
    if (on) this.sel.add(kOf(p)); else this.sel.delete(kOf(p));
    this.cellOf(p)?.classList.toggle('on', on);
    const el = this.rendered.get(p._day); if (el) this.updateDayChk(p._day, el);
    if (!this.sel.size && this.selecting && !this.opts.pick) this.setSelecting(false); else this.opts.onSelect?.(this.sel.size, this.selecting);
  }
  toggleDay(d) {
    if (!d.photos) return;
    const all = d.photos.every(p => this.sel.has(kOf(p)));
    for (const p of d.photos) this.toggle(p, !all);
  }
  updateDayChk(d, el) { el._chk?.classList.toggle('on', !!d.photos && d.photos.length > 0 && d.photos.every(p => this.sel.has(kOf(p)))); }
  selected() { const out = []; for (const d of this.days) if (d.photos) for (const p of d.photos) if (this.sel.has(kOf(p))) out.push(p); return out; }
  // ---- gestures: tap, long-press (+drag) to select, pinch to change the grid size
  bindGestures() {
    const sc = this.sc;
    sc.addEventListener('click', e => {
      if (this.suppressClick) { this.suppressClick = false; return; }
      const c = e.target.closest('.cell'); if (!c || !c._p) return;
      if (this.selecting) this.toggle(c._p); else App.openViewer(this, c._p);
    });
    let lp = null;
    const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('.cell'); };
    sc.addEventListener('pointerdown', e => {
      if (e.button) return;
      const c = e.target.closest('.cell'); if (!c || !c._p) return;
      lp = { x: e.clientX, y: e.clientY, c, fired: false, t: setTimeout(() => {
        lp.fired = true; this.suppressClick = true;
        if (!this.selecting) this.setSelecting(true);
        lp.mode = !this.sel.has(kOf(c._p));
        this.toggle(c._p, lp.mode); lp.last = c;
      }, 420) };
    });
    const cancel = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
    sc.addEventListener('pointermove', e => {
      if (!lp) return;
      if (!lp.fired) { if (Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) cancel(); return; }
      if (e.pointerType === 'mouse') { const c = cellAt(e.clientX, e.clientY); if (c && c._p && c !== lp.last) { this.toggle(c._p, lp.mode); lp.last = c; } }
    });
    sc.addEventListener('pointerup', () => { if (lp && lp.fired) setTimeout(() => { this.suppressClick = false; }, 400); cancel(); });
    sc.addEventListener('pointercancel', () => { if (lp && !lp.fired) cancel(); });
    // touch drag-select after long press (prevent scrolling while dragging)
    sc.addEventListener('touchmove', e => {
      if (!lp || !lp.fired) return;
      e.preventDefault();
      const t = e.touches[0]; const c = cellAt(t.clientX, t.clientY);
      if (c && c._p && c !== lp.last) { this.toggle(c._p, lp.mode); lp.last = c; }
      const r = sc.getBoundingClientRect(); // autoscroll near edges
      if (t.clientY < r.top + 120) sc.scrollTop -= 12; else if (t.clientY > r.bottom - 120) sc.scrollTop += 12;
    }, { passive: false });
    sc.addEventListener('touchend', () => { if (lp && lp.fired) { setTimeout(() => { this.suppressClick = false; }, 400); clearTimeout(lp.t); lp = null; } });
    sc.addEventListener('contextmenu', e => e.preventDefault());
    // pinch (iOS gesture events) / ctrl+wheel to change columns
    let g = null;
    sc.addEventListener('gesturestart', e => { e.preventDefault(); cancel(); g = { s: 1 }; this.inner.style.transformOrigin = `50% ${sc.scrollTop - this.inner.offsetTop + e.clientY}px`; });
    sc.addEventListener('gesturechange', e => { e.preventDefault(); if (!g) return; g.s = e.scale; this.inner.style.transform = `scale(${Math.max(.6, Math.min(1.6, e.scale))})`; });
    sc.addEventListener('gestureend', e => { e.preventDefault(); if (!g) return; this.inner.style.transform = ''; this.zoomBy(g.s > 1.12 ? -1 : g.s < .88 ? 1 : 0); g = null; });
    sc.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); if (this.wheelLock) return; this.wheelLock = true; setTimeout(() => { this.wheelLock = false; }, 250); this.zoomBy(e.deltaY < 0 ? -1 : 1); }, { passive: false });
  }
  zoomBy(dir) {
    const n = this.colsIdx + dir; if (!dir || !COLS[n]) return;
    this.colsIdx = n; localStorage.setItem('fpCols', n);
    this.inner.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 220 });
    this.layout(true);
  }
  // ---- "Rückblicke": photos from this day in earlier years
  async buildMemories() {
    await configReady();
    if (!cfg('enable_top_memories', true)) { this.top.querySelector('.mem')?.remove(); return; }
    const now = new Date(), range = cfg('onthisday_day_range', 3), perYear = cfg('onthisday_photos_per_year', 10);
    const groups = new Map();
    for (const d of this.days) {
      const dt = dayDate(d.dayid), y = dt.getUTCFullYear();
      if (y >= now.getFullYear()) continue;
      const same = Math.floor(Date.UTC(y, now.getMonth(), now.getDate()) / 864e5);
      if (Math.abs(d.dayid - same) <= range) { if (!groups.has(y)) groups.set(y, []); groups.get(y).push(d); }
    }
    if (!groups.size) { this.top.querySelector('.mem')?.remove(); return; }
    const years = [...groups.keys()].sort((a, b) => b - a);
    const before = this.inner.offsetTop;
    const missing = [...groups.values()].flat().filter(d => !d.photos && !this.loading.has(d.dayid));
    if (missing.length) await this.fetchBatch(missing.map(d => d.dayid)); // all memory days in one request
    const box = h('div', { class: 'mem' });
    const old = this.top.querySelector('.mem'); if (old) old.replaceWith(box); else this.top.append(box);
    for (const y of years) {
      const ds = groups.get(y);
      await Promise.all(ds.map(d => this.ensureDay(d)));
      const all = ds.flatMap(d => d.photos || []).filter(p => !p.isvideo); // stories show photos; video-only days get no card
      if (!all.length) continue;
      const photos = all.length <= perYear ? all : Array.from({ length: perYear }, (_, k) => all[Math.floor(k * all.length / perYear)]); // spread over the days
      const n = now.getFullYear() - y;
      const label = n === 1 ? T('Vor 1 Jahr') : T('Vor {n} Jahren', { n });
      const pick = photos.slice().sort((a, b) => (b.w * b.h > 0) - (a.w * a.h > 0))[Math.floor(photos.length / 2)] || photos[0];
      const card = h('button', { class: 'mem-card', onclick: () => App.story(photos, label, F.full.format(dayDate(ds[0].dayid))) },
        h('img', { src: preview(pick, 1024, false), alt: '', decoding: 'async', style: 'object-fit:cover' }), h('span', null, label));
      box.append(card);
    }
    // day positions are relative to the timeline, so only the scroll offset needs fixing (no rebuild)
    const diff = this.inner.offsetTop - before;
    if (diff && this.sc.scrollTop > 0) this.sc.scrollTop += diff;
    if (this.days.length) { this.render(); this.fs.update(true); }
  }
}
function sc_append(sc, ...els) { sc.append(...els); }

// ---------------------------------------------------------------- fast scroller (drag on the right edge, year labels)
class FastScroller {
  constructor(tl) {
    this.tl = tl;
    this.el = h('div', { class: 'fs' });
    this.thumb = h('div', { class: 'fs-thumb' }, icon('updown'));
    this.bubble = h('div', { class: 'fs-bubble' });
    this.el.append(this.thumb, this.bubble);
    tl.sc.parentElement.append(this.el);
    this.years = [];
    this.thumb.addEventListener('pointerdown', e => this.start(e));
  }
  geom() {
    const top = this.tl.opts.fsTop ?? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) + safeTop() + 8);
    const bot = this.tl.opts.fsBottom ?? (58 + safeBottom() + 8);
    const H = this.tl.sc.clientHeight; return { top, len: Math.max(40, H - top - bot - 44) };
  }
  update(full) {
    const sc = this.tl.sc;
    // reading scrollHeight/computed styles forces a layout: measure only after layout changes, not on every scroll frame
    if (full || this.max == null || this.vh !== sc.clientHeight) { this.max = sc.scrollHeight - sc.clientHeight; this.vh = sc.clientHeight; this.g = this.geom(); full = true; }
    const max = this.max, g = this.g;
    if (max < sc.clientHeight * 1.5) { this.el.style.display = 'none'; return; }
    this.el.style.display = '';
    this.el.style.top = '0'; this.el.style.height = '100%';
    const f = Math.max(0, Math.min(1, sc.scrollTop / max));
    this.thumb.style.top = (g.top + f * g.len) + 'px';
    if (!this.dragging) { this.el.classList.add('show'); clearTimeout(this.hideT); this.hideT = setTimeout(() => this.el.classList.remove('show'), 1500); }
    if (full) this.buildYears(g, max);
  }
  buildYears(g, max) {
    for (const y of this.years) y.remove(); this.years = [];
    let last = null, lastPos = -99;
    const off = this.tl.inner.offsetTop;
    for (const d of this.tl.days) {
      const y = dayDate(d.dayid).getUTCFullYear(); if (y === last) continue; last = y;
      const pos = g.top + Math.min(1, (off + d.y) / max) * g.len + 22;
      if (pos - lastPos < 20) continue; lastPos = pos;
      const el = h('div', { class: 'fs-year', style: `top:${pos}px` }, String(y)); this.years.push(el); this.el.append(el);
    }
  }
  start(e) {
    e.preventDefault(); e.stopPropagation();
    this.dragging = true; this.el.classList.add('drag');
    const sc = this.tl.sc, g = this.geom(), max = sc.scrollHeight - sc.clientHeight;
    const t0 = parseFloat(this.thumb.style.top) - g.top, y0 = e.clientY;
    this.thumb.setPointerCapture(e.pointerId);
    const move = ev => {
      const f = Math.max(0, Math.min(1, (t0 + ev.clientY - y0) / g.len));
      sc.scrollTop = f * max;
      const d = this.tl.dayAt(sc.scrollTop - this.tl.inner.offsetTop + 120);
      if (d) this.bubble.textContent = F.monthS.format(dayDate(d.dayid));
      this.bubble.style.top = (g.top + f * g.len + 22) + 'px';
    };
    const up = () => { this.dragging = false; this.el.classList.remove('drag'); this.thumb.removeEventListener('pointermove', move); this.thumb.removeEventListener('pointerup', up); this.thumb.removeEventListener('pointercancel', up); this.update(); };
    this.thumb.addEventListener('pointermove', move); this.thumb.addEventListener('pointerup', up); this.thumb.addEventListener('pointercancel', up);
    move(e);
  }
}
function cssPx(v) { const t = h('div', { style: `position:fixed;visibility:hidden;height:${v}` }); document.body.append(t); const r = t.getBoundingClientRect().height; t.remove(); return r; }
let _sat = null, _sab = null;
const safeTop = () => (_sat ??= cssPx('var(--sat)'));
const safeBottom = () => (_sab ??= cssPx('var(--sab)'));
addEventListener('resize', () => { _sat = _sab = null; });

// ================================================================ Viewer (swipe, pinch-zoom, swipe-down to close, info, video, live photos)
class Viewer {
  constructor() {
    this.el = h('div', { class: 'viewer hidden' });
    this.bg = h('div', { class: 'v-bg' });
    this.slides = [0, 1, 2].map(() => h('div', { class: 'v-slide' }));
    this.when = h('div', { class: 'when' });
    this.live = h('div', { class: 'live-badge' }, h('i'), 'LIVE');
    this.panoBtn = h('button', { class: 'pano-badge', onclick: () => openPano(this.p) }, icon('pano'), '360°');
    this.cap = h('div', { class: 'v-cap' });
    this.top = h('div', { class: 'v-top' }, h('button', { class: 'iconbtn', onclick: () => this.close() }, icon('back')), this.when, this.live, this.panoBtn,
      h('button', { class: 'iconbtn', onclick: () => this.more() }, icon('more')));
    this.favBtn = h('button', { onclick: () => this.toggleFav() }, icon('star'), T('Favorit'));
    this.bot = h('div', { class: 'v-bot' },
      h('button', { onclick: () => sharePhotos([this.p]) }, icon('share'), T('Teilen')),
      this.favBtn,
      h('button', { onclick: () => this.showInfo() }, icon('info'), T('Info')),
      h('button', { onclick: () => this.del() }, icon('trash'), T('Löschen')));
    this.vc = h('div', { class: 'v-vc' });
    this.vcTime = h('span', null, '0:00'); this.vcSeek = h('input', { type: 'range', min: 0, max: 1000, value: 0 }); this.vcDur = h('span', null, '0:00');
    this.vcMute = h('button', { class: 'iconbtn', onclick: () => { const v = this.video(); if (v) { v.muted = !v.muted; this.vcMute.replaceChildren(icon(v.muted ? 'mute' : 'vol')); } } }, icon('vol'));
    this.vcQ = h('button', { class: 'iconbtn', 'aria-label': T('Videoqualität'), onclick: () => this.pickQuality() }, icon('gear'));
    this.vc.append(this.vcTime, this.vcSeek, this.vcDur, this.vcMute, this.vcQ);
    this.vcSeek.addEventListener('input', () => { const v = this.video(); if (v && v.duration) v.currentTime = this.vcSeek.value / 1000 * v.duration; });
    this.vcSeek.addEventListener('pointerdown', e => e.stopPropagation());
    this.playBtn = h('button', { class: 'v-play', onclick: e => { e.stopPropagation(); this.togglePlay(); } }, icon('play', 'fill'));
    this.playBtn.addEventListener('pointerdown', e => e.stopPropagation());
    this.spin = icon('refresh', 'v-spin spin');
    this.infoEl = h('div', { class: 'v-info' });
    this.el.append(this.bg, ...this.slides, this.top, this.cap, this.vc, this.playBtn, this.spin, this.bot, this.infoEl);
    for (const b of [this.top, this.bot, this.vc, this.infoEl]) b.addEventListener('pointerdown', e => e.stopPropagation());
    document.body.append(this.el);
    this.bindGestures();
    addEventListener('resize', () => { if (this.open) this.relayout(); });
    addEventListener('popstate', () => { if (this.open && !history.state?.viewer) this.close(true); }); // the panorama lies above the viewer
  }
  video() { return this.slides[1]._video; }
  async show(src, p) {
    this.src = src; this.open = true; this.idx = src.indexOf(p); this.p = p;
    this.el.classList.remove('hidden', 'nochrome'); this.infoEl.classList.remove('show'); this.playBtn.classList.remove('show'); this.spin.classList.remove('show');
    history.pushState({ viewer: 1 }, '');
    this.vw = innerWidth; this.vh = innerHeight;
    this.slides.forEach((s, k) => this.place(s, k - 1, 0));
    await this.fill(this.slides[1], p, true);
    // opening animation from the grid cell
    const r = src.rectOf(p), m = this.slides[1]._m;
    if (r && m) {
      const from = this.cellTransform(m._fit, r);
      m.style.clipPath = from.clip; m.style.transform = from.tf;
      this.bg.style.opacity = 0;
      m.getBoundingClientRect();
      m.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1), clip-path .28s cubic-bezier(.2,.8,.2,1)';
      this.bg.style.transition = 'opacity .28s';
      m.style.clipPath = 'inset(0 0 0 0)'; m.style.transform = this.tf(m); this.bg.style.opacity = 1;
      setTimeout(() => { m.style.transition = ''; m.style.clipPath = ''; this.bg.style.transition = ''; }, 300);
    }
    this.loadNeighbors();
    this.updateChrome();
  }
  cellTransform(fit, r) {
    // fit: on-screen rect of the image; r: rect of the square grid cell. Crop to the cell's aspect, scale into it.
    const ca = r.width / r.height, ia = fit.w / fit.h;
    let vw = fit.w, vh = fit.h;
    if (ia > ca) vw = fit.h * ca; else vh = fit.w / ca;
    const ix = (fit.w - vw) / 2, iy = (fit.h - vh) / 2, s = r.width / vw;
    return { clip: `inset(${iy}px ${ix}px ${iy}px ${ix}px)`, tf: `translate(${r.left - ix * s}px, ${r.top - iy * s}px) scale(${s})` };
  }
  tf(m) { const z = m._z; return `translate(${m._fit.x + z.tx}px, ${m._fit.y + z.ty}px) scale(${z.s})`; }
  place(s, pos, dx) { s._pos = pos; s.style.transform = `translateX(${pos * (this.vw + 16) + dx}px)`; }
  fitOf(p) {
    let w = p.w || 1000, hh = p.h || 750;
    const s = Math.min(this.vw / w, this.vh / hh);
    w *= s; hh *= s;
    return { x: (this.vw - w) / 2, y: (this.vh - hh) / 2, w, h: hh };
  }
  async fill(slide, p, current) {
    slide.textContent = ''; slide._p = p; slide._video = null; slide._m = null;
    if (!p) return;
    const fit = this.fitOf(p);
    const m = h('div', { class: 'v-media', style: `width:${fit.w}px;height:${fit.h}px` });
    m._fit = fit; m._z = { s: 1, tx: 0, ty: 0 };
    m.style.transform = this.tf(m);
    const lo = h('img', { src: preview(p, 256), alt: '', style: 'object-fit:cover' });
    m.append(lo);
    if (p.isvideo) {
      const big = h('img', { class: 'hi', alt: '', src: preview(p, 1024, false) }); big.onload = () => big.classList.add('ld'); m.append(big);
    } else {
      const hi = h('img', { class: 'hi', alt: '', decoding: 'async' });
      hi.onload = () => { hi.classList.add('ld'); if (!p.w && hi.naturalWidth) { p.w = hi.naturalWidth; p.h = hi.naturalHeight; this.refit(slide); } };
      hi.src = preview(p, 1024, false); // pre-generated, quick; full size is loaded when zooming in
      m.append(hi); m._hi = hi;
    }
    slide.append(m); slide._m = m;
    if (current) this.activate(slide);
  }
  /** the slide is the one on the screen now */
  activate(slide) {
    const p = slide._p, m = slide._m; if (!p || !m) return;
    if (p.isvideo) this.attachVideo(slide);
    else {
      if (hiRes() === 'always') this.loadFull(m, p);
      if (p.liveid && cfg('livephoto_autoplay', false)) this.playLive(true);
    }
  }
  loadFull(m, p) {
    if (!m._hi || m._full || hiRes() === 'never') return;
    m._full = true; const full = new Image(); full.onload = () => { if (m._hi) m._hi.src = full.src; }; full.src = preview(p, -1, false);
  }
  /** show the current photo again after it was changed on the server */
  refresh() {
    if (!this.open) return;
    if (!this.p.isvideo) { this.fill(this.slides[1], this.p, true); this.updateChrome(); }
    this.slides[0]._p = this.slides[2]._p = null; this.loadNeighbors();
  }
  refit(slide) { const m = slide._m; if (!m) return; const f = this.fitOf(slide._p); m._fit = f; m.style.width = f.w + 'px'; m.style.height = f.h + 'px'; m._z = { s: 1, tx: 0, ty: 0 }; m.style.transform = this.tf(m); }
  relayout() { this.vw = innerWidth; this.vh = innerHeight; this.slides.forEach(s => { this.place(s, s._pos, 0); this.refit(s); }); }
  attachVideo(slide) {
    const p = slide._p, m = slide._m;
    const v = h('video', { playsinline: true, 'webkit-playsinline': true, preload: 'auto' });
    v.loop = cfg('video_loop', false) && !this.ss;
    m.append(v); slide._video = v;
    const upd = () => {
      if (slide !== this.slides[1]) return;
      this.vcTime.textContent = dur(v.currentTime); this.vcDur.textContent = dur(v.duration || p.video_duration);
      if (v.duration) this.vcSeek.value = Math.round(v.currentTime / v.duration * 1000);
    };
    v.addEventListener('timeupdate', upd); v.addEventListener('loadedmetadata', upd);
    v.addEventListener('play', () => this.playBtn.classList.remove('show'));
    v.addEventListener('pause', () => this.playBtn.classList.add('show'));
    v.addEventListener('waiting', () => this.spin.classList.add('show'));
    v.addEventListener('playing', () => this.spin.classList.remove('show'));
    v.addEventListener('canplay', () => { if (slide._video === v && slide === this.slides[1] && v.paused && !this.ss) this.idle(); });
    v.addEventListener('ended', () => { if (this.ss) return; this.playBtn.classList.add('show'); this.el.classList.remove('nochrome'); });
    v.addEventListener('error', () => {
      if (slide._video !== v || !v.getAttribute('src')) return;
      // a format this device can't decode: let the server convert it
      if (v._q === 'orig' && !cfg('vod_disable', false)) this.setSource(v, p, 'auto').then(start); else { this.spin.classList.remove('show'); toast(T('Video kann nicht abgespielt werden')); if (this.ss) this.ssGo(); }
    });
    const start = () => { if (slide._video === v) v.play().catch(e => { if (e.name === 'AbortError' || e.name === 'NotSupportedError') return; v.muted = true; this.vcMute.replaceChildren(icon('mute')); v.play().catch(() => this.playBtn.classList.add('show')); }); };
    const q = cfg('vod_disable', false) ? 'orig' : local.get('VideoQ', 'orig'), ready = v._ready = this.setSource(v, p, q);
    if (!this.ss && cfg('video_autoplay', 'true') !== 'true') { this.idle(); return; }
    if (q === 'orig') start(); else ready.then(start); // the original starts within the tap, so iOS allows sound
  }
  /** the video waits for a tap: iOS may not load anything before that, so don't show a spinner */
  idle() { this.spin.classList.remove('show'); this.playBtn.classList.add('show'); }
  /** q: 'orig' (the file itself), 'auto', or a height like '720' (converted by the server) */
  async setSource(v, p, q, at = 0) {
    v._hls?.destroy(); v._hls = null; v._q = q;
    if (at) v.addEventListener('loadedmetadata', () => { v.currentTime = at; }, { once: true });
    if (q === 'orig') { v.src = streamUrl(p); return; }
    this.spin.classList.add('show');
    let url = hlsUrl(p);
    if (q !== 'auto') {
      const vs = await videoSizes(p).catch(() => []), fit = vs.filter(x => x.h <= +q).pop() || vs[0];
      if (fit) url = fit.url;
      if (this.video() !== v || v._q !== q) return;
    }
    if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = url; return; }
    try {
      const Hls = await loadHls(); if (this.video() !== v || v._q !== q) return;
      const x = v._hls = new Hls({ enableWorker: false });
      x.on(Hls.Events.ERROR, (e, d) => { if (d.fatal && v._hls === x) { x.destroy(); v._hls = null; this.spin.classList.remove('show'); toast(T('Video kann nicht abgespielt werden')); } });
      x.loadSource(url); x.attachMedia(v);
    } catch (e) { this.spin.classList.remove('show'); toast(T('Video kann nicht abgespielt werden')); }
  }
  async pickQuality() {
    const p = this.p, v = this.video(); if (!v) return;
    if (cfg('vod_disable', false)) { toast(T('Der Server kann Videos nicht umwandeln')); return; }
    this.spin.classList.add('show');
    let sizes = []; try { sizes = await videoSizes(p); } catch (e) { toast(errText(e)); }
    if (!v.seeking && v.readyState > 2) this.spin.classList.remove('show');
    if (this.p !== p) return;
    optionSheet(T('Videoqualität'), [['orig', T('Original')], ['auto', T('Automatisch')], ...sizes.slice().reverse().map(x => [String(x.h), x.h + 'p'])], v._q, async q => {
      local.set('VideoQ', q); const at = v.currentTime, play = !v.paused;
      await (v._ready = this.setSource(v, p, q, at)); if (this.video() !== v) return;
      if (!play) this.idle(); else v.play().catch(() => this.playBtn.classList.add('show'));
    }, T('Kleinere Größen sparen Daten. Die Auswahl gilt auch für andere Videos.'));
  }
  // ---- slideshow: goes on by itself, videos play to their end, a tap stops it
  startShow() {
    if (this.ss) return;
    this.ss = { t: 0 }; this.el.classList.add('nochrome', 'ss');
    navigator.wakeLock?.request('screen').then(l => { if (this.ss) this.ss.lock = l; else l.release(); }).catch(() => {});
    const v = this.video(); if (v) { v.loop = false; if (v.paused) v.play().catch(() => {}); }
    this.updateChrome(); this.ssWait();
  }
  stopShow() {
    if (!this.ss) return;
    clearTimeout(this.ss.t); this.ss.lock?.release().catch(() => {}); this.ss = null;
    this.el.classList.remove('nochrome', 'ss'); if (this.open) this.updateChrome();
  }
  ssWait() {
    const s = this.ss, p = this.p; clearTimeout(s.t);
    const v = p.isvideo && this.video();
    if (v) v.addEventListener('ended', () => { if (this.ss === s && this.p === p) this.ssGo(); }, { once: true });
    else s.t = setTimeout(() => { if (this.ss === s) this.ssGo(); }, Math.max(1, cfg('slideshow_duration', 5)) * 1000);
  }
  async ssGo() {
    const p = this.p; await this.go(1).catch(() => {});
    if (this.p === p) this.stopShow(); // the last photo
  }
  togglePlay() { const v = this.video(); if (!v) return; if (!v.paused) { v.pause(); return; }
    if (v.getAttribute('src') || v._hls) { v.play().catch(() => {}); return; }
    this.playBtn.classList.remove('show'); this.spin.classList.add('show'); // the address of the converted video is not known yet
    v._ready?.then(() => { if (this.video() === v) v.play().catch(() => this.idle()); });
  }
  updateChrome() {
    const p = this.p; if (!p || !this.open) return;
    const d = new Date((p.epoch || p.datetaken || p.dayid * 86400) * 1000);
    this.when.replaceChildren(h('b', null, F.full.format(d)), h('small', null, F.wday.format(d) + ', ' + F.time.format(d)));
    this.favBtn.classList.toggle('on', !!p.isfavorite);
    this.favBtn.firstChild.classList.toggle('fill', !!p.isfavorite);
    this.live.classList.toggle('show', !!p.liveid); this.panoBtn.classList.toggle('show', !!p.pano && !p.isvideo);
    this.cap.textContent = '';
    this.vc.classList.toggle('show', !!p.isvideo);
    this.playBtn.classList.toggle('show', !!p.isvideo && !this.ss && !!this.video()?.paused && !this.spin.classList.contains('show'));
    if (this.infoEl.classList.contains('show')) this.showInfo();
    clearTimeout(this.placeT);
    this.placeT = setTimeout(() => info(p).then(i => {
      if (this.p !== p) return;
      const place = (i.address || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 2).join(', '), ex = i.exif || {};
      if (place) this.when.lastChild.textContent = F.time.format(d) + ' · ' + place;
      const text = [ex.Title, ex.Description].filter(Boolean).map(String);
      if (this.ss ? cfg('metadata_in_slideshow', false) : cfg('show_exif_on_mobile', false)) this.cap.replaceChildren(...(this.ss ? [h('b', null, [F.full.format(d), place].filter(Boolean).join(' · '))] : []), ...text.map((x, k) => h(k || this.ss ? 'small' : 'b', null, x)));
    }).catch(() => {}), 350);
  }
  /** index of the current photo; it moves when a day before it turns out to have fewer photos to show */
  at() { const k = this.src.indexOf(this.p); return k < 0 ? this.idx : k; }
  /** the photo n places away and its index */
  async near(n) {
    const { src, p } = this; let i, t = null;
    for (let k = 0; k < 4; k++) {
      i = this.at() + n; t = await src.photoAt(i);
      if (this.src !== src || this.p !== p || (this.at() + n === i && (t || i < 0 || i >= src.total))) break;
    }
    return [i, t];
  }
  async loadNeighbors() {
    const p = this.p, [[, a], [, b]] = await Promise.all([-1, 1].map(n => this.near(n).catch(() => [0, null])));
    if (this.p !== p || !this.open) return;
    const i = this.idx = this.at();
    if (this.slides[0]._p !== a) this.fill(this.slides[0], a);
    if (this.slides[2]._p !== b) this.fill(this.slides[2], b);
    // warm the cache one further in each direction so fast swiping stays smooth
    for (const k of [i + 2, i - 2]) this.src.photoAt(k).then(p => { if (p && !p.isvideo) new Image().src = preview(p, 1024, false); }).catch(() => {});
  }
  async go(dir) {
    if (this.going) { this.snap(); return; }
    this.going = true;
    let target, ni; const { src, p } = this;
    try { [ni, target] = await this.near(dir); } catch (e) { if (this.open && this.p === p) { this.snap(); toast(errText(e)); } return; } finally { this.going = false; }
    if (!this.open || this.src !== src || this.p !== p) return; // closed in the meantime
    if (!target) { this.snap(); return; }
    this.stopVideo(this.slides[1]); this.playBtn.classList.remove('show'); this.spin.classList.remove('show');
    this.idx = ni; this.p = target;
    const s = this.slides;
    if (dir > 0) this.slides = [s[1], s[2], s[0]]; else this.slides = [s[2], s[0], s[1]];
    const anim = 'transform .26s cubic-bezier(.2,.8,.2,1)';
    this.slides.forEach((sl, k) => { sl.style.transition = (sl === (dir > 0 ? s[0] : s[2])) ? 'none' : anim; this.place(sl, k - 1, 0); });
    setTimeout(() => this.slides.forEach(sl => { sl.style.transition = ''; }), 280);
    const cur = this.slides[1];
    if (cur._p !== target) await this.fill(cur, target, true); else this.activate(cur);
    this.updateChrome();
    this.fill(dir > 0 ? this.slides[2] : this.slides[0], null);
    this.loadNeighbors();
    if (this.ss) this.ssWait();
  }
  snap() { this.slides.forEach((sl, k) => { sl.style.transition = 'transform .22s ease-out'; this.place(sl, k - 1, 0); }); setTimeout(() => this.slides.forEach(sl => { sl.style.transition = ''; }), 240); }
  stopVideo(slide) { const v = slide._video; if (v) { slide._video = null; v._hls?.destroy(); v._hls = null; v.pause(); v.removeAttribute('src'); v.load(); v.remove(); } }
  close(fromPop) {
    if (!this.open) return;
    this.open = false; this.stopShow();
    if (!fromPop) history.back();
    this.infoEl.classList.remove('show');
    const cur = this.slides[1], m = cur._m, p = this.p;
    this.stopVideo(cur);
    this.src.reveal?.(p);
    const r = p && this.src.rectOf(p);
    const done = () => { this.el.classList.add('hidden'); this.bg.style.cssText = ''; this.slides.forEach(s => { s.textContent = ''; s._p = null; s.style.cssText = ''; }); };
    if (m && r) {
      const to = this.cellTransform(m._fit, r);
      m.style.transition = 'transform .26s cubic-bezier(.2,.8,.2,1), clip-path .26s cubic-bezier(.2,.8,.2,1)';
      if (!m.style.clipPath) m.style.clipPath = 'inset(0 0 0 0)';
      m.getBoundingClientRect();
      m.style.clipPath = to.clip; m.style.transform = to.tf;
      this.bg.style.transition = 'opacity .26s'; this.bg.style.opacity = 0;
      this.top.style.opacity = this.bot.style.opacity = 0;
      setTimeout(() => { done(); this.top.style.opacity = this.bot.style.opacity = ''; }, 270);
    } else {
      this.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = done;
    }
  }
  // ---- gestures
  bindGestures() {
    const ptrs = new Map();
    let g = null, lastTap = 0, tapT = null, lpT = null;
    const cur = () => this.slides[1]._m;
    const clampZ = (m) => {
      const z = m._z, f = m._fit, W = f.w * z.s, Hh = f.h * z.s;
      const x0 = f.x + z.tx, y0 = f.y + z.ty;
      if (W <= this.vw) z.tx = (this.vw - W) / 2 - f.x; else z.tx = Math.min(-f.x, Math.max(this.vw - W - f.x, z.tx)) + 0 * x0;
      if (Hh <= this.vh) z.ty = (this.vh - Hh) / 2 - f.y; else z.ty = Math.min(-f.y, Math.max(this.vh - Hh - f.y, z.ty)) + 0 * y0;
    };
    const zoomTo = (m, s, fx, fy, animate) => {
      const z = m._z, f = m._fit;
      const px = (fx - f.x - z.tx) / z.s, py = (fy - f.y - z.ty) / z.s;
      z.s = s; z.tx = fx - f.x - px * s; z.ty = fy - f.y - py * s;
      if (s <= 1.001) { z.s = 1; z.tx = 0; z.ty = 0; }
      clampZ(m);
      m.style.transition = animate ? 'transform .25s cubic-bezier(.2,.8,.2,1)' : '';
      m.style.transform = this.tf(m);
      if (animate) setTimeout(() => { m.style.transition = ''; }, 260);
      if (z.s > 1.3) this.loadFull(m, this.p);
    };
    const el = this.el;
    el.addEventListener('pointerdown', e => {
      if (!this.open) return;
      el.setPointerCapture?.(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m = cur();
      if (ptrs.size === 1) {
        g = { mode: null, x0: e.clientX, y0: e.clientY, t0: performance.now(), lx: e.clientX, ly: e.clientY, vx: 0, vy: 0, lt: performance.now() };
        if (m) g.z0 = { ...m._z };
        if (this.p?.liveid && m) lpT = setTimeout(() => { if (g && !g.mode) { g.mode = 'live'; this.playLive(true); } }, 380);
      } else if (ptrs.size === 2 && m && !this.p?.isvideo) {
        clearTimeout(lpT);
        const [a, b] = [...ptrs.values()];
        g = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), s0: m._z.s, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, z0: { ...m._z } };
        this.slides.forEach((sl, k) => this.place(sl, k - 1, 0));
      }
    });
    el.addEventListener('pointermove', e => {
      if (!g || !ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m = cur(); const now = performance.now();
      if (g.mode === 'pinch' && ptrs.size >= 2 && m) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        const s = Math.max(.7, Math.min(8, g.s0 * d / g.d0));
        // keep the point under the fingers fixed, follow finger movement
        const z = m._z, f = m._fit, z0 = g.z0;
        const px = (g.cx - f.x - z0.tx) / z0.s, py = (g.cy - f.y - z0.ty) / z0.s;
        z.s = s; z.tx = cx - f.x - px * s; z.ty = cy - f.y - py * s;
        m.style.transform = this.tf(m);
        if (s > 1.3) this.loadFull(m, this.p);
        return;
      }
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      const dt = Math.max(1, now - g.lt); g.vx = (e.clientX - g.lx) / dt; g.vy = (e.clientY - g.ly) / dt; g.lx = e.clientX; g.ly = e.clientY; g.lt = now;
      if (g.mode === 'live') return;
      if (!g.mode) {
        if (Math.hypot(dx, dy) < 8) return;
        clearTimeout(lpT);
        if (m && m._z.s > 1.01) g.mode = 'pan';
        else if (Math.abs(dx) > Math.abs(dy)) g.mode = 'swipe';
        else if (dy > 0) g.mode = this.infoEl.classList.contains('show') ? 'infoclose' : 'dismiss';
        else g.mode = 'info';
      }
      if (g.mode === 'pan' && m) { m._z.tx = g.z0.tx + dx; m._z.ty = g.z0.ty + dy; const z = m._z, f = m._fit; // soft clamp
        const W = f.w * z.s, Hh = f.h * z.s; if (W > this.vw) z.tx = Math.min(-f.x + 60, Math.max(this.vw - W - f.x - 60, z.tx)); else z.tx = (this.vw - W) / 2 - f.x;
        if (Hh > this.vh) z.ty = Math.min(-f.y + 60, Math.max(this.vh - Hh - f.y - 60, z.ty)); else z.ty = (this.vh - Hh) / 2 - f.y;
        m.style.transform = this.tf(m); }
      else if (g.mode === 'swipe') { const edge = (dx > 0 && !this.slides[0]._p) || (dx < 0 && !this.slides[2]._p); this.slides.forEach((sl, k) => this.place(sl, k - 1, edge ? dx / 3 : dx)); }
      else if (g.mode === 'dismiss' && m) {
        const s = Math.max(.5, 1 - dy / (this.vh * 1.4));
        m.style.transform = `translate(${m._fit.x + dx + m._fit.w * (1 - s) / 2}px, ${m._fit.y + dy + m._fit.h * (1 - s) / 2}px) scale(${s})`;
        this.bg.style.opacity = Math.max(0, 1 - dy / 350);
        this.el.classList.add('nochrome');
      } else if (g.mode === 'info' && m) {
        const up = Math.min(0, dy);
        m.style.transform = `translate(${m._fit.x}px, ${m._fit.y + up * .5}px) scale(1)`;
      }
    });
    const end = e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      const m = cur();
      if (!g) return;
      if (g.mode === 'pinch') {
        if (ptrs.size === 0) { if (m) zoomTo(m, Math.max(1, m._z.s), this.vw / 2, this.vh / 2, true); g = null; }
        else { const [a] = [...ptrs.values()]; g = { mode: 'pan', x0: a.x, y0: a.y, z0: m ? { ...m._z } : null, lx: a.x, ly: a.y, lt: performance.now(), t0: performance.now() }; }
        return;
      }
      if (ptrs.size) return;
      clearTimeout(lpT);
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0, t = performance.now() - g.t0;
      const mode = g.mode; g = null;
      if (mode === 'live') { this.playLive(false); return; }
      if (!mode) { // tap
        if (this.ss) { this.stopShow(); return; }
        if (t > 350) return;
        const now = performance.now();
        if (now - lastTap < 300 && !this.p?.isvideo) {
          clearTimeout(tapT); lastTap = 0;
          if (m) zoomTo(m, m._z.s > 1.01 ? 1 : 2.5, e.clientX, e.clientY, true);
        } else {
          lastTap = now;
          tapT = setTimeout(() => {
            if (this.infoEl.classList.contains('show')) { this.infoEl.classList.remove('show'); return; }
            this.el.classList.toggle('nochrome');
            if (this.p?.isvideo && !this.el.classList.contains('nochrome')) { const v = this.video(); if (v && v.paused) this.playBtn.classList.add('show'); }
          }, this.p?.isvideo ? 0 : 280);
        }
        return;
      }
      if (mode === 'pan' && m) { clampZ(m); m.style.transition = 'transform .2s ease-out'; m.style.transform = this.tf(m); setTimeout(() => { m.style.transition = ''; }, 220); return; }
      if (mode === 'swipe') {
        const v = this.lastVx || 0; void v;
        if (dx < -this.vw * .22 || (dx < -30 && t < 250)) this.go(1);
        else if (dx > this.vw * .22 || (dx > 30 && t < 250)) this.go(-1);
        else this.snap();
        return;
      }
      if (mode === 'dismiss') {
        if (dy > 110 || (dy > 40 && t < 250)) { this.close(); return; }
        if (m) { m.style.transition = 'transform .22s ease-out'; m.style.transform = this.tf(m); setTimeout(() => { m.style.transition = ''; }, 230); }
        this.bg.style.transition = 'opacity .22s'; this.bg.style.opacity = 1; setTimeout(() => { this.bg.style.transition = ''; }, 230);
        this.el.classList.remove('nochrome');
        return;
      }
      if (mode === 'info') { if (m) { m.style.transition = 'transform .22s ease-out'; m.style.transform = this.tf(m); setTimeout(() => { m.style.transition = ''; }, 230); } if (dy < -60) this.showInfo(); return; }
      if (mode === 'infoclose') { if (dy > 40) this.infoEl.classList.remove('show'); }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    // keyboard (desktop)
    addEventListener('keydown', e => { if (!this.open || e.target.closest?.('input,textarea') || document.querySelector('.sheet,.editor,.pano')) return; if (e.key === 'ArrowRight') this.go(1); else if (e.key === 'ArrowLeft') this.go(-1); else if (e.key === 'Escape') this.close(); });
  }
  playLive(on) {
    const p = this.slides[1]._p, m = this.slides[1]._m; if (!m || !p?.liveid) return;
    let v = m._live;
    if (on) {
      if (!v) { v = h('video', { class: 'live', playsinline: true, 'webkit-playsinline': true, muted: true, src: `${API}/video/livephoto/${p.fileid}?etag=${p.etag}&liveid=${encodeURIComponent(p.liveid)}` }); v.muted = true; m.append(v); m._live = v; }
      v.currentTime = 0; v.play().then(() => v.classList.add('on')).catch(() => {});
      v.loop = cfg('livephoto_loop', false); v.onended = () => v.classList.remove('on');
    } else if (v) { v.classList.remove('on'); setTimeout(() => v.pause(), 150); }
  }
  async toggleFav() {
    const p = this.p, on = !p.isfavorite;
    try { if (await setFavorite([p], on)) throw new Error(); this.updateChrome(); toast(on ? T('Zu Favoriten hinzugefügt') : T('Aus Favoriten entfernt'), 1500); } catch (e) { toast(T('Favorit konnte nicht geändert werden')); }
  }
  async del() {
    const p = this.p;
    if (!await confirmSheet(T('In den Papierkorb verschieben?'), T('Du kannst das Foto in Nextcloud aus dem Papierkorb wiederherstellen.') + rawNote([p]), T('Löschen'))) return;
    try {
      const target = (await this.near(1))[1] || (await this.near(-1))[1];
      await deletePhotos([p]);
      toast(T('In den Papierkorb verschoben'), 1800);
      if (!this.open) return;
      if (!target || !this.src.total) { this.close(); return; }
      this.slides[1]._p = null; this.stopVideo(this.slides[1]); this.playBtn.classList.remove('show'); this.spin.classList.remove('show');
      this.p = target; this.idx = this.at();
      await this.fill(this.slides[1], target, true); this.updateChrome(); this.loadNeighbors();
    } catch (e) { toast(T('Löschen fehlgeschlagen') + ' – ' + errText(e)); }
  }
  more() { sheet({ actions: photoActions([this.p], this.src, { viewer: true }) }); }
  async showInfo() {
    const p = this.p, box = this.infoEl;
    box.classList.add('show');
    box.replaceChildren(h('div', { class: 'grab' }), h('h3', null, T('Details')), h('div', { class: 'irow' }, icon('clock'), h('div', null, T('Wird geladen …'))));
    let i; try { i = await info(p); } catch (e) { box.lastChild.lastChild.textContent = T('Konnte nicht geladen werden'); return; }
    if (this.p !== p) return;
    const ex = i.exif || {};
    const d = new Date((i.datetaken || p.epoch) * 1000);
    const can = writable(i), row = (ic, body, edit) => h('div', { class: 'irow' }, icon(ic), body, edit && can ? h('button', { class: 'iconbtn ied', 'aria-label': T('Bearbeiten'), onclick: edit }, icon('edit')) : null);
    const rows = [h('div', { class: 'grab' }), h('h3', null, T('Details'))];
    const text = h('div', null, h('b', null, ex.Title ? String(ex.Title) : T('Titel hinzufügen')), ex.Description ? h('small', { class: 'pre' }, String(ex.Description)) : null, ex.Label ? h('small', { class: 'pre' }, String(ex.Label)) : null, ex.Copyright ? h('small', { class: 'pre' }, '© ' + String(ex.Copyright).replace(/^(©|\(c\))\s*/i, '')) : null);
    if (can || ex.Title || ex.Description || ex.Label || ex.Copyright) rows.push(row('file', text, () => editMeta([p])));
    rows.push(row('cal', h('div', null, h('b', null, F.long.format(d)), h('small', null, F.time.format(d) + T(' Uhr'))), () => editDate([p])));
    const cam = [ex.Make, ex.Model].filter(Boolean).join(' ').replace(/^(\w+) \1/i, '$1');
    if (cam) {
      const bits = [ex.FNumber && 'ƒ/' + (+ex.FNumber).toFixed(1), ex.ExposureTime && (ex.ExposureTime < 1 ? '1/' + Math.round(1 / ex.ExposureTime) : ex.ExposureTime) + ' s', ex.FocalLength && Math.round(ex.FocalLength) + ' mm', ex.ISO && 'ISO ' + ex.ISO].filter(Boolean);
      rows.push(h('div', { class: 'irow' }, icon('camera'), h('div', null, h('b', null, cam), h('small', null, [ex.LensModel, bits.join(' · ')].filter(Boolean).join(' — ')))));
    }
    const mp = (i.w && i.h) ? (i.w * i.h / 1e6).toFixed(1) + ' MP · ' + i.w + ' × ' + i.h : '';
    rows.push(h('div', { class: 'irow' }, icon(p.isvideo ? 'video' : 'file'), h('div', null, h('b', null, i.basename || ''), h('small', null, [mp, i.size && size(i.size), p.isvideo && p.video_duration && dur(p.video_duration)].filter(Boolean).join(' · ')))));
    const lat = +ex.GPSLatitude, lon = +ex.GPSLongitude;
    if (i.address || (lat && lon)) {
      const loc = h('div', null, h('b', null, i.address || T('Ort')), h('small', null, lat && lon ? lat.toFixed(5) + ', ' + lon.toFixed(5) : ''));
      rows.push(row('pin', loc, () => editLocation([p])));
      if (lat && lon && isFinite(lat) && isFinite(lon)) rows.push(this.miniMap(lat, lon));
    } else if (can) rows.push(row('pin', h('div', null, h('b', null, T('Ort hinzufügen'))), () => editLocation([p])));
    const tags = Object.values(i.tags || {}).join(', ');
    if (tags || can) rows.push(row('tag', h('div', null, h('b', null, tags || T('Schlagwörter hinzufügen'))), () => editTags([p])));
    const links = h('div'); rows.push(links); this.photoLinks(p, links);
    if (i.filename) rows.push(h('div', { class: 'irow' }, icon('photos'), h('div', null, h('small', null, i.filename))));
    box.replaceChildren(...rows);
  }
  /** the albums and people of a photo */
  async photoLinks(p, box) {
    const get = c => getJSON(`${API}/image/info/${p.fileid}?clusters=${c}`).then(x => x.clusters?.[c] || []).catch(() => []);
    const [al, pp] = await Promise.all([get('albums'), cfg('recognize_enabled', true) ? get('recognize') : []]);
    if (this.p !== p || !box.isConnected) return;
    const chip = (img, name, open) => h('button', { class: 'chip', onclick: () => { this.close(); open(); } }, img, name);
    if (pp.length) box.append(h('div', { class: 'irow' }, icon('user'), h('div', { class: 'ichips' }, pp.map(x => chip(h('img', { src: personImg(x), alt: '' }), personLabel(x), () => openPerson(x))))));
    if (al.length) box.append(h('div', { class: 'irow' }, icon('album'), h('div', { class: 'ichips' }, al.map(x => chip(null, x.name, () => openAlbum(x))))));
  }
  miniMap(lat, lon) {
    const z = 13, n = 2 ** z, tiles = mapTiles();
    const xt = (lon + 180) / 360 * n, yt = (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n;
    const box = h('a', { class: 'map', href: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`, target: '_blank', rel: 'noopener' });
    // tiles are placed relative to the box centre, so the pin is centred whatever width the sheet has
    const Hh = 160, fx = Math.floor(xt), fy = Math.floor(yt), kx = Math.ceil(this.vw / 512) + 1;
    for (let dx = -kx; dx <= kx; dx++) for (let dy = -1; dy <= 1; dy++) {
      const ox = (fx + dx - xt) * 256, oy = (fy + dy - yt) * 256;
      if (oy > Hh / 2 || oy < -Hh / 2 - 256) continue;
      box.append(h('img', { src: tiles.url.replace('{s}', 'a').replace('{z}', z).replace('{x}', fx + dx).replace('{y}', fy + dy), style: `left:calc(50% + ${ox}px);top:calc(50% + ${oy}px)`, alt: '', loading: 'lazy' }));
    }
    box.append(h('div', { class: 'pin' }), h('small', null, tiles.text));
    return box;
  }
}

// ---------------------------------------------------------------- video in other sizes (HLS, converted by the server)
const hlsClient = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
const hlsUrl = p => `${API}/video/transcode/${hlsClient}/${p.fileid}/index.m3u8`;
/** the sizes the server offers for a video, small to large: [{h, url}] */
async function videoSizes(p) {
  const base = new URL(hlsUrl(p), location.href), lines = (await (await api(base.href)).text()).split('\n'), out = new Map();
  lines.forEach((l, k) => { const m = l.match(/RESOLUTION=(\d+)x(\d+)/), u = lines[k + 1]?.trim(), n = u?.match(/(\d+)p\.m3u8/); if (m && n) out.set(+n[1], new URL(u, base).href); });
  return [...out].map(([hh, url]) => ({ h: hh, url })).sort((a, b) => a.h - b.h);
}
let hlsP = null;
const loadHls = () => hlsP ??= new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = H.dataset.hlsJs; s.onload = () => res(window.Hls); s.onerror = e => { hlsP = null; rej(e); }; document.head.append(s);
});

/** "back" closes a page that lies above the others; returns a function that closes it from the app */
function backCloses(close) {
  history.pushState({ over: 1 }, '');
  const done = () => { removeEventListener('popstate', done); close(); };
  addEventListener('popstate', done);
  return () => { if (history.state?.over) history.back(); else done(); };
}
// ---------------------------------------------------------------- 360° photos: look around with WebGL
/** size and position of a cropped panorama within the full sphere, from the picture's GPano data */
async function panoArea(blob, w, hh) {
  const head = new TextDecoder('latin1').decode(await blob.slice(0, 262144).arrayBuffer()), v = {};
  for (const m of head.matchAll(/GPano:(\w+)(?:="|>)([^"<]+)/g)) v[m[1]] = parseFloat(m[2]);
  const W = v.FullPanoWidthPixels, Hh = v.FullPanoHeightPixels;
  if (W > 0 && Hh > 0) { const cw = v.CroppedAreaImageWidthPixels || w, ch = v.CroppedAreaImageHeightPixels || hh; return { x: (v.CroppedAreaLeftPixels || 0) / W, y: (v.CroppedAreaTopPixels || 0) / Hh, w: Math.min(1, cw / W), h: Math.min(1, ch / Hh) }; }
  return null;
}
async function openPano(p) {
  const cv = h('canvas'), spin = icon('refresh', 'v-spin spin show');
  const el = h('div', { class: 'pano' }, cv, spin, h('button', { class: 'iconbtn pano-x', 'aria-label': T('Schließen'), onclick: () => close() }, icon('x')));
  let raf = 0, gone = false, gl = null, ask = () => {};
  const close = backCloses(() => { gone = true; cancelAnimationFrame(raf); removeEventListener('resize', ask); gl?.getExtension('WEBGL_lose_context')?.loseContext(); el.remove(); });
  document.body.append(el);
  try {
    const blob = await (await api(`${API}/image/decodable/${p.fileid}?etag=${p.etag}`)).blob(), img = new Image(), src = URL.createObjectURL(blob);
    try { img.src = src; await img.decode(); } finally { URL.revokeObjectURL(src); }
    if (gone) return;
    gl = cv.getContext('webgl', { antialias: false }); if (!gl) throw new Error('no webgl');
    cv.addEventListener('webglcontextlost', () => { if (!gone) close(); }); // iOS can take the context away in the background
    const iw = img.naturalWidth, ih = img.naturalHeight;
    let area = await panoArea(blob, iw, ih);
    if (gone) return;
    if (!area) {
      if (p.pano === 2 && Math.abs(iw / ih - 2) < .05) area = { x: 0, y: 0, w: 1, h: 1 };
      else { const fw = Math.min(360, 55 * iw / ih), fh = fw * ih / iw; area = { x: .5 - fw / 720, y: .5 - fh / 360, w: fw / 360, h: fh / 180 }; } // a wide photo without data: assume a phone panorama
    }
    // large pictures must fit into a texture; phones also limit the size of a canvas
    const k = Math.min(1, Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192) / Math.max(iw, ih), Math.sqrt(16e6 / (iw * ih)));
    let tex = img; if (k < 1) { tex = h('canvas'); tex.width = Math.floor(iw * k); tex.height = Math.floor(ih * k); tex.getContext('2d').drawImage(img, 0, 0, tex.width, tex.height); }
    const sh = (t, code) => { const x = gl.createShader(t); gl.shaderSource(x, code); gl.compileShader(x); return x; }, pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision highp float; varying vec2 v; uniform sampler2D t; uniform vec4 area; uniform vec4 cam;
      void main(){ vec3 d=normalize(vec3(v.x*cam.w*cam.z, v.y*cam.z, 1.)); float cp=cos(cam.y), sp=sin(cam.y);
        d=vec3(d.x, d.y*cp+d.z*sp, d.z*cp-d.y*sp); float lon=atan(d.x,d.z)+cam.x, lat=asin(clamp(d.y,-1.,1.));
        vec2 uv=vec2(fract(lon/6.2831853+.5), .5-lat/3.14159265); uv=(uv-area.xy)/area.zw;
        gl_FragColor=(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?vec4(0.,0.,0.,1.):vec4(texture2D(t,uv).rgb,1.); }`));
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('shader'); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, tex);
    gl.uniform4f(gl.getUniformLocation(pr, 'area'), area.x, area.y, area.w, area.h);
    const cam = gl.getUniformLocation(pr, 'cam');
    // the camera: yaw, pitch, vertical angle of view; it stays within the picture
    const TAU = Math.PI * 2, mid = { yaw: (area.x + area.w / 2 - .5) * TAU, pitch: (.5 - area.y - area.h / 2) * Math.PI }, full = area.w > .999;
    const maxFov = () => Math.min(1.75, area.h * Math.PI, full ? 9 : 2 * Math.atan(Math.tan(Math.min(area.w * TAU, 3) / 2) / (cv.width / cv.height)));
    const c = { yaw: mid.yaw, pitch: mid.pitch, fov: 1.2 };
    const draw = () => {
      raf = 0; const w = Math.round(el.clientWidth * DPR), hh = Math.round(el.clientHeight * DPR);
      if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
      const asp = w / hh; c.fov = Math.min(maxFov(), Math.max(.3, c.fov));
      const vy = Math.max(0, area.h * Math.PI / 2 - c.fov / 2), vx = full ? Infinity : Math.max(0, area.w * Math.PI - Math.atan(Math.tan(c.fov / 2) * asp));
      c.pitch = Math.min(mid.pitch + vy, Math.max(mid.pitch - vy, c.pitch)); if (!full) c.yaw = Math.min(mid.yaw + vx, Math.max(mid.yaw - vx, c.yaw));
      gl.viewport(0, 0, w, hh); gl.uniform4f(cam, c.yaw, c.pitch, Math.tan(c.fov / 2), asp); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    ask = () => { if (!raf && !gone) raf = requestAnimationFrame(draw); };
    addEventListener('resize', ask); el._cam = c; spin.remove(); ask();
    const pt = new Map(); let d0 = 0, f0 = 0;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pt.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pt.size === 2) { const [a, b] = [...pt.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y); f0 = c.fov; } });
    cv.addEventListener('pointermove', e => {
      const o = pt.get(e.pointerId); if (!o) return;
      const s2 = c.fov / el.clientHeight; if (pt.size === 1) { c.yaw -= (e.clientX - o.x) * s2; c.pitch += (e.clientY - o.y) * s2; }
      o.x = e.clientX; o.y = e.clientY;
      if (pt.size === 2 && d0) { const [a, b] = [...pt.values()]; c.fov = f0 * d0 / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)); }
      ask();
    });
    const up = e => { pt.delete(e.pointerId); d0 = 0; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); c.fov *= e.deltaY > 0 ? 1.1 : .9; ask(); }, { passive: false });
  } catch (e) { if (gone) return; close(); toast(T('Panorama kann nicht angezeigt werden')); }
}

// ---------------------------------------------------------------- compare 2 to 4 photos side by side; zoom and move apply to all
function comparePhotos(ps, tl) {
  let list = ps.slice(0, 4); const z = { s: 1, x: 0, y: 0 }; // x/y in parts of a pane
  const grid = h('div', { class: 'cmp-grid' });
  const el = h('div', { class: 'cmp' }, h('div', { class: 'ed-top' }, h('button', { class: 'iconbtn', 'aria-label': T('Schließen'), onclick: () => close() }, icon('x')), h('b', null, T('Vergleichen'))), grid);
  const close = backCloses(() => el.remove());
  const apply = () => {
    z.s = Math.min(8, Math.max(1, z.s)); const m = (z.s - 1) / 2; z.x = Math.min(m, Math.max(-m, z.x)); z.y = Math.min(m, Math.max(-m, z.y));
    for (const img of grid.querySelectorAll('img')) { img.style.transform = `translate(${z.x * 100}%, ${z.y * 100}%) scale(${z.s})`; if (z.s > 1.3 && !img._full && hiRes() !== 'never') { img._full = true; const f = new Image(); f.onload = () => { img.src = f.src; }; f.src = preview(img._p, -1, false); } }
  };
  const render = () => {
    if (list.length < 2) { close(); tl.setSelecting(false); return; }
    grid.dataset.n = list.length;
    grid.replaceChildren(...list.map(p => {
      const img = h('img', { src: preview(p, 1024, false), alt: p.basename || '', draggable: 'false' }); img._p = p;
      const fav = h('button', { class: 'iconbtn' + (p.isfavorite ? ' on' : ''), 'aria-label': T('Favorit'), onclick: async () => { if (await setFavorite([p], !p.isfavorite)) toast(T('Favorit konnte nicht geändert werden')); render(); } }, icon('star', p.isfavorite ? 'fill' : ''));
      return h('div', { class: 'cmp-pane' }, h('div', { class: 'cmp-img' }, img), h('div', { class: 'cmp-bar' }, fav, h('button', { class: 'ed-chip', onclick: () => keep(p) }, T('Nur dieses behalten'))));
    }));
    apply();
  };
  const keep = async p => {
    const rest = list.filter(x => x !== p);
    if (!await confirmSheet(T('{n} löschen?', { n: plural(rest.length, 'Foto', 'Fotos') }), T('Sie werden in den Nextcloud-Papierkorb verschoben.') + rawNote(rest), T('Löschen'))) return;
    try { const failed = await deletePhotos(rest); toast(failed ? T('{n} konnten nicht gelöscht werden', { n: plural(failed, 'Foto', 'Fotos') }) : T('In den Papierkorb verschoben')); close(); tl.setSelecting(false); }
    catch (e) { toast(T('Löschen fehlgeschlagen') + ' – ' + errText(e)); }
  };
  const pt = new Map(); let d0 = 0, s0 = 1, tap = 0, moved = false;
  const pane = () => grid.querySelector('.cmp-img').getBoundingClientRect();
  grid.addEventListener('pointerdown', e => { if (!e.target.closest('.cmp-img')) return; grid.setPointerCapture(e.pointerId); if (!pt.size) moved = false; pt.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pt.size === 2) { moved = true; const [a, b] = [...pt.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y); s0 = z.s; } });
  grid.addEventListener('pointermove', e => {
    const o = pt.get(e.pointerId); if (!o) return; const r = pane(), dx = e.clientX - o.x, dy = e.clientY - o.y;
    if (Math.hypot(dx, dy) > 3) moved = true; if (!moved) return;
    z.x += dx / r.width / pt.size; z.y += dy / r.height / pt.size; o.x = e.clientX; o.y = e.clientY;
    if (pt.size === 2 && d0) { const [a, b] = [...pt.values()], s = Math.min(8, Math.max(1, s0 * Math.hypot(a.x - b.x, a.y - b.y) / d0)); z.x *= s / z.s; z.y *= s / z.s; z.s = s; }
    apply();
  });
  const up = e => {
    if (!pt.delete(e.pointerId)) return; d0 = 0; if (moved || e.type !== 'pointerup') return;
    const now = performance.now(); if (now - tap > 300) { tap = now; return; }
    tap = 0; const t = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList.contains('cmp-img'))?.getBoundingClientRect(); if (!t) return;
    if (z.s > 1.01) { z.s = 1; z.x = z.y = 0; } else { z.s = 3; z.x = -((e.clientX - t.left) / t.width - .5) * 3; z.y = -((e.clientY - t.top) / t.height - .5) * 3; }
    apply();
  };
  grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', up);
  render(); document.body.append(el);
}

// ---------------------------------------------------------------- story player for "Rückblicke"
function story(photos, title, sub) {
  const list = photos.filter(p => !p.isvideo).slice(0, 50);
  if (!list.length) return;
  let i = 0, t0 = 0, paused = false, raf = null, el;
  const D = 5000;
  const bars = h('div', { class: 's-bars' }, list.map(() => h('div', null, h('i'))));
  const img = h('img', { class: 's-img', alt: '' });
  const ttl = h('div', { class: 's-title' }, h('b', null, title), h('small', null, sub));
  el = h('div', { class: 'story' }, img, h('div', { class: 's-shade' }), bars, ttl, h('button', { class: 'iconbtn s-x', onclick: () => close() }, icon('x')));
  document.body.append(el);
  el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
  const pre = new Map();
  const load = k => { if (k < 0 || k >= list.length || pre.has(k)) return; const im = new Image(); im.src = preview(list[k], 1024, false); pre.set(k, im); };
  const show = k => {
    i = k; load(k); load(k + 1);
    img.classList.remove('kb'); img.src = pre.get(k).src; void img.offsetWidth; img.classList.add('kb');
    [...bars.children].forEach((b, j) => { b.firstChild.style.width = j < k ? '100%' : '0'; });
    t0 = performance.now();
  };
  const tick = now => {
    if (!paused) { const f = (now - t0) / D; bars.children[i].firstChild.style.width = Math.min(100, f * 100) + '%'; if (f >= 1) { if (i + 1 < list.length) show(i + 1); else return close(); } }
    raf = requestAnimationFrame(tick);
  };
  const close = () => { cancelAnimationFrame(raf); el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = () => el.remove(); };
  let sx, sy, st, pauseAt;
  el.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; st = performance.now(); paused = true; pauseAt = performance.now(); });
  el.addEventListener('pointerup', e => {
    paused = false; t0 += performance.now() - pauseAt;
    const dx = e.clientX - sx, dy = e.clientY - sy, dt = performance.now() - st;
    if (dy > 80) return close();
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 300 && !e.target.closest('button')) { if (e.clientX < innerWidth / 3) show(Math.max(0, i - 1)); else if (i + 1 < list.length) show(i + 1); else close(); }
  });
  show(0); raf = requestAnimationFrame(tick);
}

// ================================================================ App shell
// ---------------------------------------------------------------- search by picture (Lens via this app's own endpoint)
/** keep the hits that clearly look alike: picture-to-picture scores are high and close together */
const closeHits = hits => hits; // the Lens service cuts at "clearly similar" (calibrated per model)
async function showSimilar(title, req, thumb) {
  const bar = App.progress(true); bar(.4);
  let hits;
  try {
    const r = await req();
    if (r.status === 404) { App.progress(false); toast(T('Dieses Foto ist noch nicht analysiert')); return; }
    if (r.status === 503) { App.progress(false); toast(T('Die Bildsuche ist gerade nicht verfügbar')); return; }
    if (!r.ok) throw new Error(r.status);
    hits = closeHits((await r.json()).filter(x => x.dayid));
  } catch (e) { App.progress(false); toast(T('Suche fehlgeschlagen')); return; }
  App.progress(false);
  if (!hits.length) { toast(T('Keine ähnlichen Fotos gefunden')); return; }
  const entry = App.openCluster(title, 'similar', plural(hits.length, 'Foto', 'Fotos'), { loader: () => hitsToDaysFull(hits) });
  if (thumb) entry.titleEl.parentNode.before(h('img', { class: 'qthumb', src: thumb, alt: '' }));
}
const similarTo = p => showSimilar(T('Ähnliche Fotos'), () => api(`${OWN}/similar/${p.fileid}?limit=300`, { allow: [404, 503] }), preview(p, 256));
/** shrink a taken/chosen picture on the phone: the model only looks at 224 px anyway */
async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const s = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = h('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
    return { blob, thumb: c.toDataURL('image/jpeg', .7) };
  } finally { URL.revokeObjectURL(url); }
}
function searchByPicture() {
  const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
  inp.onchange = async () => {
    const f = inp.files[0]; inp.remove(); if (!f) return;
    let pic; try { pic = await shrinkImage(f); } catch (e) { toast(T('Dieses Bild kann nicht gelesen werden')); return; }
    showSimilar(T('Ähnlich wie dein Bild'), () => api(`${OWN}/similar-image?limit=300`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: pic.blob, allow: [400, 404, 503] }), pic.thumb);
  };
  document.body.append(inp); inp.click();
}

// ================================================================ more actions: links, download, archive, cover, date, faces
const SHARE_BASE = () => location.origin + WEB + '/index.php/apps/memories';
function offerLink(url, title, onRemove) {
  const box = h('div', { class: 'linkbox' }, url);
  const s = sheet({ title: title || T('Link erstellt'), text: T('Jeder mit diesem Link kann die Fotos ansehen.'), content: box, actions: [
    ...(navigator.share ? [{ label: T('Link senden'), icon: 'share', primary: true, onClick: () => navigator.share({ url }).catch(() => {}) }] : []),
    { label: T('Link kopieren'), icon: 'link', onClick: async () => { try { await navigator.clipboard.writeText(url); toast(T('Link kopiert')); } catch (e) { toast(url, 6000); } } },
    ...(onRemove ? [{ label: T('Link entfernen'), icon: 'x', danger: true, onClick: async () => {
      if (!await confirmSheet(T('Link entfernen?'), T('Wer den Link hat, kann die Fotos danach nicht mehr öffnen.'), T('Entfernen'))) return;
      try { await onRemove(); toast(T('Link entfernt')); } catch (e) { toast(errText(e)); }
    } }] : []),
  ] });
  return s;
}
async function albumCollaborators(a) {
  const r = await api(albumUrl(a.name), { method: 'PROPFIND', headers: { Depth: '0', 'Content-Type': 'application/xml' }, body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:collaborators/></d:prop></d:propfind>' });
  const xml = new DOMParser().parseFromString(await r.text(), 'application/xml');
  return [...xml.getElementsByTagNameNS('http://nextcloud.org/ns', 'collaborator')].map(c => {
    const g = n => c.getElementsByTagName(n)[0]?.textContent ?? '';
    return { id: g('id'), label: g('label'), type: +g('type') };
  });
}
/** replaces the whole list: users (type 0), groups (1) and the public link (3) */
async function setAlbumCollaborators(a, cs) {
  const body = '<?xml version="1.0"?><d:propertyupdate xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:set><d:prop><nc:collaborators>' + JSON.stringify(cs).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</nc:collaborators></d:prop></d:set></d:propertyupdate>';
  await api(albumUrl(a.name), { method: 'PROPPATCH', headers: { 'Content-Type': 'application/xml' }, body });
}
async function albumLink(a) {
  const cs = await albumCollaborators(a);
  let link = cs.find(c => c.type === 3);
  if (!link) {
    await setAlbumCollaborators(a, [...cs, { id: '', label: 'Public link', type: 3 }]);
    link = (await albumCollaborators(a)).find(c => c.type === 3);
  }
  if (!link || !link.id) throw new Error('no link');
  return `${SHARE_BASE()}/a/${link.id}`;
}
async function removeAlbumLink(a) {
  await setAlbumCollaborators(a, (await albumCollaborators(a)).filter(c => c.type !== 3));
}
/** users and groups on this server that an album can be shared with */
async function findSharees(q) {
  const r = await getJSON(`${WEB}/ocs/v2.php/core/autocomplete/get?format=json&search=${encodeURIComponent(q)}&itemType=share-recipients&shareTypes[]=0&shareTypes[]=1&limit=20`);
  return r.ocs.data.filter(x => x.source === 'users' || x.source === 'groups')
    .map(x => ({ id: x.id, label: x.label || x.id, unique: x.shareWithDisplayNameUnique, type: x.source === 'groups' ? 1 : 0 }))
    .filter(x => x.type === 1 || x.id !== UID);
}
/** who can see an album and add photos to it: list, add, remove */
function albumPeople(a) {
  const inp = h('input', { class: 'txt', type: 'search', placeholder: T('Name oder Gruppe suchen'), enterkeyhint: 'search', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const list = h('div');
  const same = (x, y) => x.type === y.type && x.id === y.id;
  let members = null, found = null, error = null, busy = false, seq = 0, timer;
  const row = (c, isMember) => h('button', { class: 'act who', disabled: busy, onclick: () => isMember ? remove(c) : change(c, true) },
    h('span', { class: 'ava' }, c.type === 1 ? icon('collections') : (c.label.trim()[0] || '?').toUpperCase()),
    h('span', { class: 'nm' }, h('b', null, c.label), c.type === 1 ? h('small', null, T('Gruppe')) : c.unique && c.unique !== c.label ? h('small', null, c.unique) : null),
    icon(isMember ? 'x' : 'plus'));
  const draw = () => {
    list.textContent = '';
    const q = inp.value.trim();
    if (!members) { list.append(h('p', null, error || T('Wird geladen …'))); return; }
    if (!q && members.length) list.append(h('h4', null, T('Im Album')), ...members.map(c => row(c, true)));
    if (error) { list.append(h('p', null, error)); return; }
    if (!found) { list.append(h('p', null, T('Wird geladen …'))); return; }
    const isIn = c => members.some(m => same(m, c));
    const show = q ? found : found.filter(c => !isIn(c));
    if (show.length) list.append(h('h4', null, q ? T('Treffer') : T('Vorschläge')), ...show.map(c => row(c, isIn(c))));
    else if (q) list.append(h('p', null, T('Niemand gefunden. Gib den vollständigen Benutzernamen ein.')));
  };
  const search = async () => {
    const n = ++seq;
    try { const r = await findSharees(inp.value.trim()); if (n !== seq) return; found = r; error = null; }
    catch (e) { if (n !== seq) return; found = null; error = errText(e); }
    draw();
  };
  const change = async (c, on) => {
    if (busy) return;
    busy = true; draw();
    try {
      // re-read first: the write replaces the whole list, including the public link
      const cs = (await albumCollaborators(a)).filter(x => !same(x, c));
      await setAlbumCollaborators(a, on ? [...cs, { id: c.id, label: c.label, type: c.type }] : cs);
      const now = await albumCollaborators(a);
      members = now.filter(x => x.type !== 3);
      if (now.some(x => same(x, c)) !== on) throw new Error('not saved');
      if (on) { inp.value = ''; search(); }
      toast(T(on ? '{name} hinzugefügt' : '{name} entfernt', { name: c.label }));
    } catch (e) { toast(errText(e)); }
    busy = false; draw();
  };
  const remove = async c => {
    if (await confirmSheet(T('{name} entfernen?', { name: c.label }), T('Der Zugriff auf dieses Album endet.'), T('Entfernen'))) change(c, false);
  };
  inp.oninput = () => { clearTimeout(timer); seq++; found = null; error = null; draw(); timer = setTimeout(search, 250); };
  const s = sheet({ title: T('Personen in „{name}“', { name: a.name }), text: T('Sie können das Album ansehen und eigene Fotos hinzufügen.'), content: h('div', null, inp, list), onClose: () => { clearTimeout(timer); seq++; } });
  s.el.classList.add('tall'); // keeps the results above the on-screen keyboard
  draw();
  albumCollaborators(a).then(cs => { members = cs.filter(c => c.type !== 3); search(); }, e => { error = errText(e); draw(); });
}
async function shareLink(ps) {
  try {
    if (ps.length === 1) {
      const r = await (await api(`${API}/share/node`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ps[0].fileid }) })).json();
      offerLink(r.url, null, () => api(`${API}/share/delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: String(r.id) }) }));
      return;
    }
    // several photos: put them into a new album and share the album (like Google Photos' shared links)
    const name = T('Geteilt am {d}', { d: F.full.format(new Date(Date.now() - new Date().getTimezoneOffset() * 6e4)) }) + ' ' + new Date().toTimeString().slice(0, 5).replace(':', '.');
    await api(albumUrl(name), { method: 'MKCOL' });
    const bar = App.progress(true); let n = 0;
    for (const p of ps) { try { const i = await info(p); await api(davPath(i.filename), { method: 'COPY', headers: { Destination: location.origin + albumUrl(name) + '/' + encodeURIComponent(i.basename) } }); } catch (e) {} bar(++n / ps.length); }
    App.progress(false);
    loadAlbums(true); markDirty();
    offerLink(await albumLink({ name }), T('Album „{name}“ erstellt', { name }), () => removeAlbumLink({ name }));
  } catch (e) { App.progress(false); toast(T('Link konnte nicht erstellt werden')); }
}
async function downloadPhotos(ps) {
  if (ps.length === 1) { h('a', { href: `${streamUrl(ps[0])}?attachment=1`, download: '' }).click(); return; }
  try {
    const r = await (await api(`${API}/download`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: ps.map(p => p.fileid) }) })).json();
    h('a', { href: `${API}/download/${r.handle}`, download: '' }).click();
    toast(T('Download wird vorbereitet …'));
  } catch (e) { toast(T('Download fehlgeschlagen')); }
}
async function archivePhotos(ps, on) {
  const ok = []; let k = 0;
  const bar = ps.length > 3 ? App.progress(true) : null;
  for (const p of ps) {
    try { for (const f of [...(p.stackraw || []), p]) await api(`${API}/archive/${f.fileid}`, { method: 'PATCH', headers: JSON_HDR, body: JSON.stringify({ archive: on }), allow: f === p ? [] : [400] }); ok.push(p); } catch (e) {} // 400: the RAW file is there already
    bar?.(++k / ps.length);
  }
  if (bar) App.progress(false);
  const n = ok.length;
  App.photosRemoved(ok);
  if (n < ps.length) toast(T('{n} konnten nicht geändert werden', { n: plural(ps.length - n, 'Element', 'Elemente') }), 3500);
  if (ok.some(p => p.dups)) reloadAll(); else if (!on) App.main.reload().catch(() => {});
  if (n === ps.length) toast(on ? T('{n} archiviert', { n: plural(n, 'Element', 'Elemente') }) : T('{n} aus dem Archiv geholt', { n: plural(n, 'Element', 'Elemente') }));
  return n;
}
async function setAlbumCover(a, p) {
  try { await api(`${API}/clusters/albums/set-cover`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: a.cluster_id, fileid: p.fileid }) }); a.cover_etag = p.etag; markDirty(); toast(T('Albumcover festgelegt')); }
  catch (e) { toast(errText(e)); }
}
async function removeFromPerson(person, ps) {
  const done = [];
  for (const p of ps) {
    if (!p.faceid) continue;
    try { await recApi(faceDav(personKey(person)) + '/' + encodeURIComponent(`${p.faceid}-${p.basename}`), { method: 'DELETE' }); done.push(p); } catch (e) {}
  }
  const n = done.length;
  for (const s of App.stack) if (s.person === person) s.tl.removeFaces(done);
  peopleChanged();
  toast(T('{n} aus „{name}“ entfernt', { n: plural(n, 'Foto', 'Fotos'), name: personLabel(person) }));
}
// ---------------------------------------------------------------- change what is stored in the photo files (through Memories / exiftool)
const writable = i => !!i.permissions?.includes('U') && !['image/bmp', 'video/MP2T'].includes(i.mimetype);
const exifDate = sec => new Date(sec * 1000).toISOString().slice(0, 19).replace('T', ' ').replace(/-/g, ':');
/** raw: {tag: value} or a function of the photo's info; also changes hidden copies and RAW files; false = nothing to do for this photo */
async function writeExif(ps, raw, undo) {
  const all = uniq(withHidden(ps));
  const r = await eachPhoto(all, async p => {
    infoCache.delete(p.fileid); const i = await info(p);
    if (!writable(i)) throw new Error('HTTP 403');
    let v = typeof raw === 'function' ? await raw(i, p) : raw; if (!v) return;
    // Memories re-reads the file afterwards: without a date inside, the photo would jump to the file's date
    if (!v.AllDates && i.datetaken && !i.exif?.DateTimeOriginal && !i.exif?.CreateDate) v = { ...v, AllDates: exifDate(i.datetaken) };
    const set = async () => (await api(`${API}/image/set-exif/${p.fileid}`, { method: 'PATCH', headers: JSON_HDR, body: JSON.stringify({ raw: v }) })).json();
    let n; try { n = await set(); } catch (e) {
      if (!undo) throw e;
      infoCache.delete(p.fileid); const j = await info(p).catch(() => null); // perhaps only the answer got lost
      if (j && +j.exif?.Orientation === v.Orientation) n = j; else { await undo(p, e); throw e; }
    }
    if (n.etag) p.etag = n.etag; if (n.w && n.h) { p.w = n.w; p.h = n.h; }
    infoCache.delete(p.fileid);
    // some videos keep a second date that the server cannot change, and which counts more
    if (typeof raw === 'function' && v.AllDates && n.datetaken && exifDate(n.datetaken) !== v.AllDates) throw Object.assign(new Error('date'), { text: T('Das Datum in dieser Datei lässt sich nicht ändern') });
  }, 5);
  if (undo && r.failed) await Promise.all(all.filter(p => !r.ok.includes(p)).slice(0, 50).map(async p => { // show what is really in the files
    infoCache.delete(p.fileid); const i = await info(p).catch(() => null); if (i?.etag) { p.etag = i.etag; if (i.w && i.h) { p.w = i.w; p.h = i.h; } }
  }));
  for (const tl of [App.main, ...App.stack.map(x => x.tl)]) tl.syncPhotos?.(undo ? all : r.ok);
  App.viewer.updateChrome();
  return r;
}
const localInput = sec => new Date(sec * 1000).toISOString().slice(0, 16);
async function editDate(ps) {
  // the local time in the file, not "epoch", which is in UTC
  let t0; try { t0 = (await info(ps[0])).datetaken; } catch (e) { toast(errText(e)); return; }
  const many = ps.length > 1; t0 ||= ps[0].epoch || ps[0].dayid * 86400;
  const inp = h('input', { class: 'txt', type: 'datetime-local', value: localInput(t0), step: 60 });
  const keep = h('input', { type: 'checkbox', class: 'toggle', checked: true });
  const s = sheet({ title: T('Datum und Uhrzeit ändern'), text: many ? T('Das neue Datum gilt für das erste der {n} ausgewählten Elemente.', { n: ps.length }) : '',
    content: h('div', null, inp, many ? h('label', { class: 'set' }, h('span', null, T('Zeitabstände behalten'), h('small', null, T('Aus: alle bekommen dasselbe Datum'))), keep) : null), actions: [
    { label: T('Speichern'), icon: 'check', primary: true, keep: true, onClick: async () => {
      if (!inp.value) return;
      const t1 = Date.parse(inp.value.slice(0, 16) + ':00Z') / 1000, shift = t1 - Math.floor(t0 / 60) * 60;
      if (!Number.isFinite(t1)) return;
      s.close(); if (many ? keep.checked && !shift : !shift) return;
      const r = await writeExif(ps, i => ({ AllDates: exifDate(many && !keep.checked ? t1 : i.datetaken + shift) }));
      report(r, many ? T('{n} geändert', { n: plural(ps.length, 'Element', 'Elemente') }) : T('Datum geändert'));
      if (r.ok.length) { App.viewer.close(); reloadAll(); }
    } },
    { label: T('Abbrechen') },
  ] });
}
/** place on a map or search for a place; for one or several photos */
async function editLocation(ps) {
  const mapEl = h('div', { class: 'lmap pick' }), list = h('div', { class: 'plist' });
  const inp = h('input', { class: 'txt', type: 'search', placeholder: T('Ort oder Adresse suchen'), enterkeyhint: 'search', autocomplete: 'off' });
  let pos = null, marker = null, L = null, map = null;
  mapEl.addEventListener('touchstart', e => e.stopPropagation(), { passive: true }); // moving the map must not close the sheet
  const save = { label: T('Speichern'), icon: 'check', primary: true, keep: true, onClick: async () => {
    if (!pos) return; s.close();
    const la = pos[0].toFixed(6), lo = pos[1].toFixed(6);
    const r = await writeExif(ps, { GPSLatitude: la, GPSLongitude: lo, GPSLatitudeRef: pos[0] < 0 ? 'S' : 'N', GPSLongitudeRef: pos[1] < 0 ? 'W' : 'E', GPSCoordinates: `${la}, ${lo}` });
    markDirty(); report(r, T('Ort geändert'));
    for (const st of App.stack) if (st.noPlace) st.tl.removePhotos(r.ok);
  } };
  let shut = false;
  const s = sheet({ title: T('Ort ändern'), onClose: () => { shut = true; map?.remove(); map = null; }, text: ps.length > 1 ? T('Der Ort gilt für alle {n} ausgewählten Elemente.', { n: ps.length }) : T('Suche einen Ort oder tippe auf die Karte.'), content: h('div', null, inp, list, mapEl), actions: [save, { label: T('Abbrechen') }] });
  s.el.classList.add('tall'); save.el.disabled = true;
  const set = (la, lo, zoom) => {
    if (!(Math.abs(la) <= 90) || !Number.isFinite(lo)) return;
    lo = ((lo + 180) % 360 + 360) % 360 - 180; pos = [la, lo]; save.el.disabled = false;
    if (!map) return;
    if (marker) marker.setLatLng(pos); else marker = L.marker(pos, { icon: L.divIcon({ className: 'mpin', iconSize: [22, 22] }) }).addTo(map);
    if (zoom) map.setView(pos, zoom);
  };
  let seq = 0;
  const search = async () => {
    const q = inp.value.trim(), my = ++seq; list.textContent = ''; if (!q) return;
    const m = q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/); if (m) { set(+m[1], +m[2], 15); return; }
    list.append(h('p', null, T('Wird gesucht …')));
    try {
      // the place name goes to the search service that Memories is set up with (OpenStreetMap by default)
      const r = await fetch(`${cfg('places_search_url', 'https://nominatim.openstreetmap.org')}/search?${new URLSearchParams({ q, format: 'jsonv2', limit: 6, 'accept-language': LANG })}`);
      if (!r.ok) throw new Error('HTTP ' + r.status); const hits = await r.json(); if (my !== seq) return;
      list.replaceChildren(...(hits.length ? hits.map(x => h('button', { class: 'act', onclick: () => { list.textContent = ''; inp.value = x.display_name.split(',')[0]; inp.blur(); set(+x.lat, +x.lon, 14); } }, icon('pin'), h('span', { class: 'cl' }, x.display_name))) : [h('p', null, T('Nichts gefunden'))]));
    } catch (e) { if (my === seq) list.replaceChildren(h('p', null, T('Die Ortssuche ist nicht erreichbar. Tippe auf die Karte.'))); }
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { inp.blur(); search(); } });
  inp.addEventListener('search', () => { if (!inp.value) search(); });
  try { L = await loadLeaflet(); } catch (e) { toast(T('Karte konnte nicht geladen werden')); return; }
  const ex = ps.length === 1 ? (await info(ps[0]).catch(() => ({}))).exif || {} : {}, la = +ex.GPSLatitude, lo = +ex.GPSLongitude, known = !!(la || lo) && Number.isFinite(la) && Number.isFinite(lo);
  if (shut) return;
  map = L.map(mapEl, { zoomControl: false }).setView(known ? [la, lo] : [48, 10], known ? 13 : 3); tileLayer(L).addTo(map);
  if (pos) set(pos[0], pos[1], 14); else if (known) { set(la, lo); save.el.disabled = true; pos = null; }
  map.on('click', e => set(e.latlng.lat, e.latlng.lng));
  setTimeout(() => { map?.invalidateSize(); }, 350);
}
const META = [['Title', 'Titel'], ['Description', 'Beschreibung'], ['Label', 'Label'], ['Make', 'Kamerahersteller'], ['Model', 'Kameramodell'], ['LensModel', 'Objektiv'], ['Copyright', 'Copyright']];
async function editMeta(ps) {
  let ex = {}; const one = ps.length === 1;
  if (one) try { ex = (await info(ps[0])).exif || {}; } catch (e) { toast(errText(e)); return; }
  const f = META.map(([k, label]) => {
    const was = ex[k] == null ? '' : String(ex[k]);
    const el = h(k === 'Description' ? 'textarea' : 'input', { class: 'txt', placeholder: one ? '' : T('Unverändert'), 'aria-label': T(label), ...(k === 'Description' ? { rows: 3 } : { value: was }) }); if (k === 'Description') el.value = was;
    return { k, was, el, label };
  });
  const s = sheet({ title: T('Angaben bearbeiten'), text: one ? '' : T('Leere Felder bleiben bei allen {n} Elementen, wie sie sind.', { n: ps.length }), content: h('div', null, f.map(x => [h('h4', null, T(x.label)), x.el])), actions: [
    { label: T('Speichern'), icon: 'check', primary: true, keep: true, onClick: async () => {
      const raw = Object.fromEntries(f.filter(x => x.el.value.trim() !== x.was.trim()).map(x => [x.k, x.el.value.trim()])); s.close();
      if (Object.keys(raw).length) report(await writeExif(ps, raw), T('Gespeichert'));
    } }, { label: T('Abbrechen') }] });
  s.el.classList.add('tall');
}
// ids stay text: since Nextcloud 36 they are 64-bit numbers, which JavaScript would round
const allTags = async () => (await propfind(`${DAV}/systemtags/`, ['oc:id', 'oc:display-name', 'oc:user-visible', 'oc:user-assignable', 'oc:can-assign'], 1)).slice(1)
  .filter(x => x.get(OC, 'user-visible') !== 'false' && x.get(OC, 'can-assign') !== 'false').map(x => ({ id: x.get(OC, 'id'), name: x.get(OC, 'display-name') })).filter(x => x.id).sort((a, b) => a.name.localeCompare(b.name, LANG));
async function editTags(ps) {
  let tags, infos;
  try { tags = await allTags(); infos = await Promise.all(ps.slice(0, 50).map(p => info(p))); } catch (e) { toast(errText(e)); return; }
  const n = new Map(); for (const i of infos) for (const id of Object.keys(i.tags || {})) n.set(id, (n.get(id) || 0) + 1);
  const was = id => !n.get(id) ? 'off' : n.get(id) === infos.length && ps.length === infos.length ? 'on' : 'some', now = new Map();
  const inp = h('input', { class: 'txt', placeholder: T('Schlagwort suchen oder neu'), autocomplete: 'off', enterkeyhint: 'done' }), chips = h('div', { class: 'chips' });
  const create = async name => {
    try {
      const r = await api(`${DAV}/systemtags`, { method: 'POST', headers: JSON_HDR, body: JSON.stringify({ name, userVisible: true, userAssignable: true }) }), id = (r.headers.get('Content-Location') || '').split('/').pop();
      if (!/^\d+$/.test(id)) throw new Error(); tags.push({ id, name }); now.set(id, 'on'); inp.value = ''; render();
    } catch (e) { toast(e.message === 'HTTP 409' ? T('Dieses Schlagwort gibt es schon') : errText(e)); }
  };
  const render = () => {
    const name = inp.value.trim(), q = name.toLocaleLowerCase();
    chips.replaceChildren(...tags.filter(t => !q || t.name.toLocaleLowerCase().includes(q)).slice(0, 80).map(t => { const st = now.get(t.id) || was(t.id); return h('button', { class: 'chip ' + st, 'aria-pressed': st === 'some' ? 'mixed' : String(st === 'on'), onclick: () => { now.set(t.id, st === 'on' ? 'off' : 'on'); render(); } }, t.name); }),
      ...(name && !tags.some(t => t.name.toLocaleLowerCase() === q) ? [h('button', { class: 'chip', onclick: () => create(name) }, '+ ' + name)] : []));
  };
  inp.oninput = render; render();
  const s = sheet({ title: T('Schlagwörter'), content: h('div', null, inp, chips), actions: [
    { label: T('Speichern'), icon: 'check', primary: true, keep: true, onClick: async () => {
      s.close(); const ch = [...now].filter(([id, v]) => v !== was(id)), add = ch.filter(x => x[1] === 'on').map(x => x[0]), remove = ch.filter(x => x[1] === 'off').map(x => x[0]);
      if (!ch.length) return;
      const r = await eachPhoto(uniq(withHidden(ps)), async p => { await api(`${API}/tags/set/${p.fileid}`, { method: 'PATCH', headers: JSON_HDR, body: JSON.stringify({ add, remove }) }); infoCache.delete(p.fileid); });
      markDirty(); App.viewer.updateChrome(); report(r, T('Schlagwörter gespeichert'));
    } }, { label: T('Abbrechen') }] });
  s.el.classList.add('tall');
}
/** rotate or mirror without loss: only the orientation in the file changes */
const NORMAL = [1, 6, 3, 8], MIRRORED = [2, 7, 4, 5]; // n quarter turns clockwise, for MIRRORED after mirroring
function turned(o, turns, flip) {
  let k = NORMAL.indexOf(o), mir = false; if (k < 0) { k = MIRRORED.indexOf(o); mir = k >= 0; if (k < 0) k = 0; }
  if (flip) { k = (4 - k) % 4; mir = !mir; }
  return (mir ? MIRRORED : NORMAL)[((k + turns) % 4 + 4) % 4];
}
const HEIF = /^image\/(heic|heif|avif)$/;
function rotatePhotos(ps, tl) {
  // GIF has no such value; a video inside the photo file (Android) would no longer fit the photo
  const can = p => ['image/jpeg', 'image/png', 'image/webp'].includes(p.mimetype) || HEIF.test(p.mimetype);
  const ok = ps.filter(p => can(p) && !(p.liveid || '').startsWith('self__')), skipped = ps.length - ok.length;
  if (!ok.length) { toast(T('Videos, GIFs und Android-Bewegungsfotos können hier nicht gedreht werden'), 4000); return; }
  const run = (turns, flip = false) => async () => {
    // viewers of HEIC and AVIF ignore the EXIF value: this app's server part turns those files, and the videos of live photos
    // (it looks into each file, because some HEIC photos are named .jpg)
    const undo = new Map(), videos = new Set(), turn = async (p, body) => {
      try { return await (await api(`${OWN}/turn/${p.fileid}`, { method: 'POST', headers: JSON_HDR, body: JSON.stringify(body) })).json(); }
      catch (e) {
        if (/HTTP 422/.test(e.message)) e.text = T('Diese Datei lässt sich nicht drehen');
        if (/HTTP (409|423)/.test(e.message)) e.text = T('Die Datei wird gerade geändert, bitte gleich nochmal versuchen');
        throw e;
      }
    };
    const r = await writeExif(ok, async (i, p) => {
      let live = 0;
      if (p.liveid && !p.liveid.startsWith('self__')) { const x = await api(`${API}/video/livephoto/${p.fileid}?liveid=${encodeURIComponent(p.liveid)}&format=json`, { allow: [404] }); if (x.ok) live = (await x.json()).fileid; }
      if (videos.has(live)) live = 0; else if (live) videos.add(live); // copies of a photo share the video: turn it once
      const x = await turn(p, { turns, flip, live });
      if (x.changed) undo.set(p, { turns: flip ? turns : -turns, flip, live, time: x.time });
      return { Orientation: x.orientation || turned(+i.exif?.Orientation || 1, turns, flip) };
    }, async (p, e) => {
      const u = undo.get(p); if (!u) return;
      try { await turn(p, u); } catch { if (u.live) e.text = T('Das Foto und sein Live-Video sind jetzt verschieden gedreht'); }
    });
    App.viewer.refresh(); tl?.setSelecting(false);
    report(r, skipped ? T('{n} gedreht, {m} ausgelassen', { n: ok.length, m: skipped }) : T('Gedreht'));
  };
  sheet({ title: T('Drehen und spiegeln'), text: ok.length > 1 ? plural(ok.length, 'Foto', 'Fotos') : '', actions: [
    { label: T('Nach rechts drehen'), icon: 'rotr', onClick: run(1) }, { label: T('Nach links drehen'), icon: 'rotl', onClick: run(-1) },
    { label: T('Um 180° drehen'), icon: 'refresh', onClick: run(2) }, { label: T('Spiegeln'), icon: 'flip', onClick: run(0, true) }, { label: T('Abbrechen') }] });
}
async function reindexPhotos(ps) {
  const r = await eachPhoto(uniq(withHidden(ps)), async p => {
    await api(`${API}/image/reindex/${p.fileid}`, { method: 'POST' }); infoCache.delete(p.fileid);
    const i = await info(p); p.etag = i.etag; if (i.w && i.h) { p.w = i.w; p.h = i.h; }
  });
  App.viewer.refresh(); reloadAll(); report(r, T('Metadaten neu eingelesen'));
}
const detailActions = (ps, tl) => sheet({ title: T('Angaben ändern'), text: ps.length > 1 ? plural(ps.length, 'Element', 'Elemente') : '', actions: [
  { label: T('Datum und Uhrzeit'), icon: 'cal', onClick: () => editDate(ps) }, { label: T('Ort'), icon: 'pin', onClick: () => editLocation(ps) },
  { label: T('Schlagwörter'), icon: 'tag', onClick: () => editTags(ps) }, { label: T('Titel, Beschreibung, Kamera …'), icon: 'file', onClick: () => editMeta(ps) },
  { label: T('Drehen und spiegeln'), icon: 'rotr', onClick: () => rotatePhotos(ps, tl) }, { label: T('Metadaten neu einlesen'), icon: 'refresh', onClick: () => reindexPhotos(ps) },
] });
/** context of the timeline a photo is shown in (album / person / archive view) */
const ctxOf = tl => App.stack.find(e => e.tl === tl) || {};
function photoActions(ps, tl, { viewer } = {}) {
  const faces = ps, ctx = ctxOf(tl); ps = uniq(ps); const one = ps.length === 1 ? ps[0] : null;
  const leave = () => { if (viewer) App.viewer.close(); else tl.setSelecting(false); };
  return [
    viewer ? { label: T('Diashow'), icon: 'slides', onClick: () => App.viewer.startShow() } : null,
    viewer ? null : { label: T('Herunterladen'), icon: 'download', onClick: () => downloadPhotos(ps) },
    { label: T('Link erstellen'), icon: 'link', onClick: () => shareLink(ps) },
    viewer ? { label: T('Zu Album hinzufügen'), icon: 'album', onClick: () => addToAlbum(ps) } : null,
    one && !one.isvideo ? { label: T('Ähnliche Fotos'), icon: 'similar', onClick: () => { if (viewer) App.viewer.close?.(); else tl.setSelecting(false); similarTo(one); } } : null,
    one && !one.isvideo ? { label: T('Bearbeiten'), icon: 'edit', onClick: () => openEditor(one) } : null,
    { label: T('Angaben ändern'), icon: 'sliders', onClick: () => detailActions(ps, tl) },
    !viewer && ps.length > 1 && ps.length < 5 && !ps.some(p => p.isvideo) ? { label: T('Vergleichen'), icon: 'compare', onClick: () => comparePhotos(ps, tl) } : null,
    one && ctx.album && isOwn(ctx.album) ? { label: T('Als Albumcover festlegen'), icon: 'image', onClick: () => setAlbumCover(ctx.album, one) } : null,
    (ctx.person || ctx.unassigned) && faces.some(p => p.faceid) ? { label: ctx.person ? T('Zu anderer Person verschieben') : T('Person zuordnen'), icon: 'user', onClick: () => pickPerson({ title: T('Wer ist das?'), exclude: ctx.person?.cluster_id, allowNew: true, onPick: x => { leave(); moveFaces(faces, ctx.person || null, x); } }) } : null,
    ctx.person && ps.some(p => p.faceid) ? { label: T('Aus „{name}“ entfernen', { name: personLabel(ctx.person) }), icon: 'x', onClick: () => { removeFromPerson(ctx.person, faces); if (viewer) App.viewer.close?.(); else tl.setSelecting(false); } } : null,
    ctx.archive
      ? { label: T('Aus dem Archiv holen'), icon: 'archive', onClick: async () => { if (viewer) App.viewer.close?.(); else tl.setSelecting(false); await archivePhotos(ps, false); } }
      : { label: T('Archivieren'), icon: 'archive', onClick: async () => { if (viewer) App.viewer.close?.(); else tl.setSelecting(false); await archivePhotos(ps, true); } },
    viewer ? { label: T('Original herunterladen'), icon: 'download', onClick: () => downloadPhotos(ps) } : null,
    viewer ? { label: T('In Nextcloud Dateien zeigen'), icon: 'ext', onClick: async () => { const i = await info(one); location.href = `${WEB}/index.php/apps/files/?dir=${encodeURIComponent(i.filename.replace(/\/[^/]*$/, '') || '/')}&scrollto=${encodeURIComponent(i.basename)}`; } } : null,
  ].filter(Boolean);
}

// ---------------------------------------------------------------- pick photos (add to an album from inside it)
function pickPhotos(title, onDone) {
  const entry = App.openCluster(title, '', '', { pick: true });
  const btn = h('button', { class: 'iconbtn pickbtn', disabled: true, onclick: async () => { const ps = entry.tl.selected(); App.pop(); await onDone(ps); } }, T('Hinzufügen'));
  entry.topbar.append(btn);
  entry.pickBtn = btn;
  entry.tl.loadedP.then(() => entry.tl.setSelecting(true));
}
async function addPhotosToAlbum(a, entry) {
  pickPhotos(T('Fotos auswählen'), async ps => {
    if (!ps.length) return;
    const bar = App.progress(true); let n = 0, ok = 0;
    for (const p of ps) { try { const i = await info(p); await api(davPath(i.filename), { method: 'COPY', headers: { Destination: location.origin + albumPath(a) + '/' + encodeURIComponent(i.basename) } }); ok++; } catch (e) {} bar(++n / ps.length); }
    App.progress(false); loadAlbums(true); markDirty();
    entry?.tl.reload().catch(() => {});
    toast(T('{n} zu „{name}“ hinzugefügt', { n: plural(ok, 'Foto', 'Fotos'), name: a.name }));
  });
}

// ---------------------------------------------------------------- photo editor (rotate, crop, filters) via Memories' vips editor
const FILTERS = [
  { key: 'none', label: 'Original', css: '', edits: [] },
  { key: 'vivid', label: 'Lebendig', css: 'contrast(1.1) saturate(1.3)', edits: [{ edit: 'brightnessContrast', contrast: 0.1 }, { edit: 'hueSaturation', saturation: 0.15 }, { edit: 'vibrance', amount: 0.1 }] },
  { key: 'warm', label: 'Warm', css: 'sepia(.18) saturate(1.1)', edits: [{ edit: 'warmth', amount: 0.25 }, { edit: 'hueSaturation', saturation: 0.05 }] },
  { key: 'cool', label: 'Kühl', css: 'hue-rotate(-8deg) saturate(.95) brightness(1.02)', edits: [{ edit: 'warmth', amount: -0.25 }] },
  { key: 'drama', label: 'Dramatisch', css: 'contrast(1.28) saturate(.88)', edits: [{ edit: 'brightnessContrast', contrast: 0.28 }, { edit: 'hueSaturation', saturation: -0.12 }, { edit: 'shadows', amount: -0.1 }] },
  { key: 'bw', label: 'Schwarzweiß', css: 'grayscale(1) contrast(1.1)', edits: [{ edit: 'hueSaturation', saturation: -1 }, { edit: 'brightnessContrast', contrast: 0.1 }] },
  { key: 'sepia', label: 'Sepia', css: 'sepia(.9)', edits: [{ edit: 'sepia', amount: 0.9 }] },
];
const ASPECTS = [['Frei', 0], ['Original', -1], ['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['16:9', 16 / 9]];
// sliders: [key, label, min, max, server edit]; the order is the order in which the server applies them
const SLIDERS = [
  ['exposure', 'Belichtung', -100, 100, v => ({ edit: 'exposure', stops: v / 20 })],
  ['brightness', 'Helligkeit', -100, 100, v => ({ edit: 'brightnessContrast', brightness: v / 100 })],
  ['contrast', 'Kontrast', -100, 100, v => ({ edit: 'brightnessContrast', contrast: v / 100 })],
  ['shadows', 'Schatten', -100, 100, v => ({ edit: 'shadows', amount: v / 100 })],
  ['highlights', 'Lichter', -100, 100, v => ({ edit: 'highlights', amount: v / 100 })],
  ['saturation', 'Sättigung', -100, 100, v => ({ edit: 'hueSaturation', saturation: v / 100 })],
  ['hue', 'Farbton', -180, 180, v => ({ edit: 'hueSaturation', hue: v / 180 })],
  ['warmth', 'Wärme', -100, 100, v => ({ edit: 'warmth', amount: v / 100 })],
  ['vibrance', 'Dynamik', -100, 100, v => ({ edit: 'vibrance', amount: v / 100 })],
  ['sharpen', 'Schärfe', 0, 100, v => ({ edit: 'sharpen', radius: 2, amount: v / 20 })],
  ['blur', 'Weichzeichnen', 0, 100, v => ({ edit: 'blur', radius: v / 5 })], // the server's blur gets no stronger above 20
  ['vignette', 'Vignette', 0, 100, v => ({ edit: 'vignette', amount: v / 100 })],
];
/** the server's colour edits on a preview (same formulas); scale: preview size / original size, for blur and sharpen */
function applyEdits(src, dst, edits, scale) {
  const w = src.width, hh = src.height, c = dst.getContext('2d', { willReadFrequently: true }); dst.width = w; dst.height = hh; c.drawImage(src, 0, 0);
  if (!edits.length) return;
  const im = c.getImageData(0, 0, w, hh), d = new Float32Array(im.data), N = d.length; // decimals: nothing is cut off between two steps, as on the server
  const each = f => { for (let i = 0; i < N; i += 4) f(i); }, map = f => each(i => { d[i] = f(d[i]); d[i + 1] = f(d[i + 1]); d[i + 2] = f(d[i + 2]); });
  const boxBlur = r => { // three passes are close to a gaussian; d is changed in place
    for (let pass = 0; pass < 3; pass++) for (const [len, count, step, next] of [[w, hh, 4, w * 4], [hh, w, w * 4, 4]]) {
      const line = new Float32Array(len);
      for (let k = 0; k < count; k++) for (let ch = 0; ch < 3; ch++) {
        const o = k * next + ch; let sum = 0; for (let x = 0; x < len; x++) line[x] = d[o + x * step];
        for (let x = -r; x <= r; x++) sum += line[Math.min(len - 1, Math.max(0, x))];
        for (let x = 0; x < len; x++) { d[o + x * step] = sum / (2 * r + 1); sum += line[Math.min(len - 1, x + r + 1)] - line[Math.max(0, x - r)]; }
      }
    }
  };
  for (const e of edits) {
    const a = e.amount || 0;
    if (e.edit === 'exposure') { const k = 2 ** e.stops; map(v => v * k); }
    else if (e.edit === 'brightnessContrast') { const b = (e.brightness || 0) * 255, q = e.contrast || 0, k = q > 0 ? 1 / (1 - Math.min(q, .999)) : 1 + q; map(v => (v + b - 127.5) * k + 127.5); }
    else if (e.edit === 'shadows' || e.edit === 'highlights') each(i => { const l = (d[i] + d[i + 1] + d[i + 2]) / 765, x = a * 127.5 * (e.edit === 'shadows' ? (1 - l) ** 2 : l * l); d[i] += x; d[i + 1] += x; d[i + 2] += x; });
    else if (e.edit === 'hueSaturation') {
      const q = e.saturation || 0, k = q > 0 ? 1 / (1 - Math.min(q, .999)) : 1 + q, an = (e.hue || 0) * Math.PI, co = Math.cos(an), si = Math.sin(an) * Math.sqrt(3), A = (2 * co + 1) / 3, B = (1 - si - co) / 3, C = (1 + si - co) / 3;
      each(i => { const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2], r = r0 * A + g0 * B + b0 * C, g = r0 * C + g0 * A + b0 * B, b = r0 * B + g0 * C + b0 * A, m = (r + g + b) / 3; d[i] = m + (r - m) * k; d[i + 1] = m + (g - m) * k; d[i + 2] = m + (b - m) * k; });
    } else if (e.edit === 'warmth') { const r = 1 + .3 * a, b = 1 - .3 * a; each(i => { d[i] *= r; d[i + 2] *= b; }); }
    else if (e.edit === 'vibrance') each(i => { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), k = (mx - (r + g + b) / 3) / 255 * -3 * a; d[i] = r + (mx - r) * k; d[i + 1] = g + (mx - g) * k; d[i + 2] = b + (mx - b) * k; });
    else if (e.edit === 'sepia') each(i => { const r = d[i], g = d[i + 1], b = d[i + 2]; d[i] = r * (1 - .607 * a) + g * .769 * a + b * .189 * a; d[i + 1] = r * .349 * a + g * (1 - .314 * a) + b * .168 * a; d[i + 2] = r * .272 * a + g * .534 * a + b * (1 - .869 * a); });
    else if (e.edit === 'blur') { const q = Math.min(9, e.radius * .45) * scale, r = Math.round((Math.sqrt(1 + 4 * q * q) - 1) / 2); if (r > 0) boxBlur(r); }
    else if (e.edit === 'sharpen') { const o = d.slice(); boxBlur(Math.max(1, Math.round(e.radius * scale))); for (let i = 0; i < N; i++) if (i % 4 !== 3) d[i] = o[i] + (o[i] - d[i]) * e.amount; }
    else if (e.edit === 'vignette') for (let y = 0, i = 0; y < hh; y++) for (let x = 0; x < w; x++, i += 4) { const t = Math.min(1, Math.max(0, (Math.hypot((x + .5) / w - .5, (y + .5) / hh - .5) * (a + .5) - .8) / (.3995 - .8))), k = t * t * (3 - 2 * t); d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
  }
  im.data.set(d); c.putImageData(im, 0, 0);
}
async function openEditor(p) {
  const FULL = () => ({ x: 0, y: 0, w: 1, h: 1 });
  const st = { rot: 0, tilt: 0, flip: false, crop: FULL(), filter: FILTERS[0], aspect: 0, adj: {} };
  const img = new Image(); img.crossOrigin = 'use-credentials'; img.src = preview(p, 1024, false);
  const cv = h('canvas', { class: 'ed-cv' }), base = h('canvas'), shown = h('canvas');
  const box = h('div', { class: 'ed-crop' }, ...['nw', 'ne', 'sw', 'se'].map(k => h('i', { class: 'ed-h ' + k, 'data-k': k })));
  const stage = h('div', { class: 'ed-stage' }, cv, box);
  const tabsEl = h('div', { class: 'ed-tabs' });
  const tools = h('div', { class: 'ed-tools' });
  const el = h('div', { class: 'editor' },
    h('div', { class: 'ed-top' }, h('button', { class: 'iconbtn', onclick: () => cancel() }, icon('x')), h('b', null, T('Bearbeiten')), h('button', { class: 'ed-save', onclick: () => save() }, T('Speichern'))),
    stage, tools, tabsEl);
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  let draw = () => {}, closed = false;
  const close = () => { closed = true; removeEventListener('resize', draw); el.classList.remove('show'); setTimeout(() => el.remove(), 250); };
  const colorEdits = () => [...SLIDERS.filter(x => st.adj[x[0]]).map(x => x[4](st.adj[x[0]])), ...st.filter.edits];
  const changed = () => st.rot || st.tilt || st.flip || colorEdits().length || st.crop.x > .001 || st.crop.y > .001 || st.crop.w < .999 || st.crop.h < .999;
  const cancel = async () => { if (!changed() || await confirmSheet(T('Änderungen verwerfen?'), '', T('Verwerfen'))) close(); };
  const saveBtn = el.querySelector('.ed-save');
  if (!await new Promise(r => { img.onload = () => r(true); img.onerror = () => r(false); })) { if (closed) return; close(); toast(T('Datei konnte nicht geladen werden')); return; }
  if (closed) return;
  { const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight)); base.width = Math.round(img.naturalWidth * k); base.height = Math.round(img.naturalHeight * k); base.getContext('2d').drawImage(img, 0, 0, base.width, base.height); }
  const upright = () => (st.rot % 180 ? [base.height, base.width] : [base.width, base.height]); // after the quarter turns
  const rad = () => st.tilt * Math.PI / 180;
  /** the server enlarges the canvas so that a tilted picture fits */
  const dims = () => { const [w, hh] = upright(), c = Math.cos(rad()), q = Math.abs(Math.sin(rad())); return [w * c + hh * q, w * q + hh * c]; };
  let fit = { x: 0, y: 0, w: 1, h: 1 };
  let colorKey = null, raf = 0;
  const recolor = () => { const e = colorEdits(), k = JSON.stringify(e); if (k !== colorKey) { colorKey = k; applyEdits(base, shown, e, base.width / (p.w && !(p.w < p.h !== base.width < base.height) ? p.w : Math.max(p.w || 0, p.h || 0, base.width))); } };
  const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
  draw = () => {
    recolor();
    const [iw, ih] = dims(), sw = stage.clientWidth - 32, sh = stage.clientHeight - 32, s = Math.min(sw / iw, sh / ih);
    const w = Math.round(iw * s), hh = Math.round(ih * s);
    cv.width = w * DPR; cv.height = hh * DPR; cv.style.width = w + 'px'; cv.style.height = hh + 'px';
    // the server turns first and mirrors afterwards: on a canvas that is mirror first, then turn
    const c = cv.getContext('2d'); c.translate(cv.width / 2, cv.height / 2); if (st.flip) c.scale(-1, 1); c.rotate(st.rot * Math.PI / 180 + (st.flip ? -1 : 1) * rad());
    const k = s * DPR; c.drawImage(shown, -base.width * k / 2, -base.height * k / 2, base.width * k, base.height * k);
    fit = { x: (stage.clientWidth - w) / 2, y: (stage.clientHeight - hh) / 2, w, h: hh };
    placeBox();
  };
  const placeBox = () => { const c = st.crop; Object.assign(box.style, { left: fit.x + c.x * fit.w + 'px', top: fit.y + c.y * fit.h + 'px', width: c.w * fit.w + 'px', height: c.h * fit.h + 'px' }); };
  const ratio = () => { if (!st.aspect) return 0; const [iw, ih] = dims(), [w, hh] = upright(); return (st.aspect === -1 ? w / hh : st.aspect) / (iw / ih); }; // in fraction units
  /** the largest centred frame without empty corners */
  const inner = () => {
    const [w, hh] = upright(), [W, Hh] = dims(), c = Math.cos(rad()), q = Math.abs(Math.sin(rad())), a = st.aspect > 0 ? st.aspect : w / hh, k = Math.min(w / (a * c + q), hh / (a * q + c));
    const cw = a * k / W, ch = k / Hh; st.crop = { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch };
  };
  const inside = r => {
    if (!st.tilt) return true;
    const [w, hh] = upright(), [W, Hh] = dims(), c = Math.cos(rad()), q = Math.sin(rad());
    return [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].every(([x, y]) => { const px = (x - .5) * W, py = (y - .5) * Hh; return Math.abs(px * c + py * q) <= w / 2 + 1 && Math.abs(py * c - px * q) <= hh / 2 + 1; });
  };
  const applyAspect = () => {
    if (st.tilt) { inner(); placeBox(); return; }
    const r = ratio(); if (!r) { placeBox(); return; }
    let { w, h: hh } = st.crop; const cx = st.crop.x + w / 2, cy = st.crop.y + hh / 2;
    if (w / hh > r) w = hh * r; else hh = w / r;
    if (w > 1) { w = 1; hh = w / r; } if (hh > 1) { hh = 1; w = hh * r; }
    st.crop = { x: Math.min(Math.max(0, cx - w / 2), 1 - w), y: Math.min(Math.max(0, cy - hh / 2), 1 - hh), w, h: hh };
    placeBox();
  };
  // crop gestures: drag box to move, corners to resize
  let drag = null;
  box.addEventListener('pointerdown', e => { e.preventDefault(); box.setPointerCapture(e.pointerId); drag = { k: e.target.dataset.k || 'move', x: e.clientX, y: e.clientY, c: { ...st.crop } }; });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) / fit.w, dy = (e.clientY - drag.y) / fit.h, c = { ...drag.c }, min = .08;
    if (drag.k === 'move') { c.x = Math.min(Math.max(0, c.x + dx), 1 - c.w); c.y = Math.min(Math.max(0, c.y + dy), 1 - c.h); }
    else {
      let x0 = c.x, y0 = c.y, x1 = c.x + c.w, y1 = c.y + c.h;
      if (drag.k.includes('w')) x0 = Math.min(Math.max(0, x0 + dx), x1 - min); else x1 = Math.max(Math.min(1, x1 + dx), x0 + min);
      if (drag.k.includes('n')) y0 = Math.min(Math.max(0, y0 + dy), y1 - min); else y1 = Math.max(Math.min(1, y1 + dy), y0 + min);
      const r = ratio();
      if (r) { const w = x1 - x0, hh = w / r; if (drag.k.includes('n')) y0 = Math.max(0, y1 - hh); else y1 = Math.min(1, y0 + hh); const h2 = y1 - y0, w2 = h2 * r; if (drag.k.includes('w')) x0 = x1 - w2; else x1 = x0 + w2; }
      Object.assign(c, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    if (!inside(c)) return; // a tilted picture has empty corners
    st.crop = c; placeBox();
  });
  box.addEventListener('pointerup', () => { drag = null; });
  const slider = (min, max, step, val, onInput) => {
    const out = h('output', null, String(val)), r = h('input', { type: 'range', min, max, step, value: val });
    r.addEventListener('input', () => { if (min < 0 && Math.abs(r.value) < (max - min) / 80) r.value = 0; out.textContent = r.value; onInput(+r.value); }); // rests at 0
    return h('div', { class: 'ed-slide' }, r, out);
  };
  let adjKey = 'exposure';
  // tool panels
  const panels = {
    crop: () => h('div', { class: 'ed-panel' }, h('div', { class: 'ed-lbl' }, T('Gerade ausrichten')), slider(-45, 45, .5, st.tilt, v => { st.tilt = v; if (v) inner(); else { st.crop = FULL(); applyAspect(); } redraw(); }), h('div', { class: 'ed-row' },
      h('button', { class: 'ed-tool', onclick: () => { st.rot = (st.rot + (st.flip ? 90 : 270)) % 360; st.crop = FULL(); draw(); applyAspect(); } }, icon('rotl'), T('Drehen')),
      h('button', { class: 'ed-tool', onclick: () => { st.flip = !st.flip; st.tilt = -st.tilt; st.crop.x = 1 - st.crop.x - st.crop.w; draw(); setTab('crop'); } }, icon('flip'), T('Spiegeln')),
      ...ASPECTS.map(([l, a]) => h('button', { class: 'ed-chip' + (st.aspect === a ? ' on' : ''), onclick: e => { st.aspect = a; [...e.target.parentNode.querySelectorAll('.ed-chip')].forEach(b => b.classList.toggle('on', b === e.target)); applyAspect(); } }, T(l))),
      h('button', { class: 'ed-chip', onclick: () => { st.rot = st.tilt = 0; st.flip = false; st.crop = FULL(); st.aspect = 0; draw(); setTab('crop'); } }, T('Zurücksetzen')))),
    adjust: () => {
      const cur = SLIDERS.find(x => x[0] === adjKey);
      return h('div', { class: 'ed-panel' }, slider(cur[2], cur[3], 1, st.adj[adjKey] || 0, v => { st.adj[adjKey] = v; chips.querySelector('.on')?.classList.toggle('mod', !!v); redraw(); }), chipRow());
    },
    filter: () => h('div', { class: 'ed-row' }, FILTERS.map(f => h('button', { class: 'ed-filter' + (st.filter === f ? ' on' : ''), onclick: e => { st.filter = f; redraw(); [...e.currentTarget.parentNode.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); } },
      h('img', { src: preview(p, 256), style: `filter:${f.css}`, alt: '' }), T(f.label)))),
  };
  let chips = null;
  const chipRow = () => (chips = h('div', { class: 'ed-row' }, SLIDERS.map(x => h('button', { class: 'ed-chip' + (x[0] === adjKey ? ' on' : '') + (st.adj[x[0]] ? ' mod' : ''), onclick: () => { const left = chips.scrollLeft; adjKey = x[0]; setTab('adjust'); chips.scrollLeft = left; } }, T(x[1]))),
    h('button', { class: 'ed-chip', onclick: () => { st.adj = {}; redraw(); setTab('adjust'); } }, T('Zurücksetzen'))));
  const setTab = k => { tools.replaceChildren(panels[k]()); box.style.display = k === 'crop' ? '' : 'none'; [...tabsEl.children].forEach(b => b.classList.toggle('on', b.dataset.k === k)); };
  tabsEl.append(h('button', { 'data-k': 'crop', onclick: () => setTab('crop') }, icon('crop'), T('Zuschneiden')), h('button', { 'data-k': 'adjust', onclick: () => setTab('adjust') }, icon('sliders'), T('Anpassen')), h('button', { 'data-k': 'filter', onclick: () => setTab('filter') }, icon('filter'), T('Filter')));
  setTab('crop'); draw();
  addEventListener('resize', draw);
  const save = async () => {
    const edits = colorEdits(), angle = st.rot + (st.flip ? -st.tilt : st.tilt);
    if (angle % 360) edits.push({ edit: 'rotate', angle: angle > 180 ? angle - 360 : angle });
    if (st.flip) edits.push({ edit: 'flip', direction: 'horizontal' });
    const c = st.crop; if (c.x > .001 || c.y > .001 || c.w < .999 || c.h < .999) edits.push({ edit: 'crop', x: c.x, y: c.y, width: c.w, height: c.h });
    if (!edits.length) { close(); return; }
    if (saveBtn.disabled) return;
    const i = await info(p).catch(() => ({ basename: p.basename }));
    const name = i.basename || p.basename || 'photo.jpg';
    let ext = (name.split('.').pop() || 'jpg').toLowerCase();
    const editable = ['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(ext);
    const run = async copy => {
      const outName = editable ? name : name.replace(/\.[^.]*$/, '') + '.jpg';
      if (!editable) ext = 'jpg';
      saveBtn.disabled = true; saveBtn.textContent = T('Wird gespeichert …');
      const bar = App.progress(true); bar(.3);
      try {
        const out = await (await api(`${API}/image/edit/${p.fileid}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: outName, extension: ext, edits, quality: 92, copy: copy || !editable }) })).json();
        // the saved picture is upright, but the server can leave the old orientation in the file: it would be turned twice
        let turnedWrong = false; // the picture is saved already: a failure here must not invite to save it again
        if (+i.exif?.Orientation > 1 && out.fileid) await api(`${API}/image/set-exif/${out.fileid}`, { method: 'PATCH', headers: JSON_HDR, body: JSON.stringify({ raw: { Orientation: 1 } }) }).catch(() => { turnedWrong = true; });
        App.progress(false); close(); App.viewer.close?.(); infoCache.delete(p.fileid);
        toast(turnedWrong ? T('Gespeichert, aber das Foto ist vielleicht verdreht. Drehe es über „Angaben ändern“.') : copy || !editable ? T('Als Kopie gespeichert') : T('Gespeichert'), turnedWrong ? 6000 : undefined);
        App.main.reload().catch(() => {}); for (const s2 of App.stack) s2.tl.reload?.().catch(() => {});
      } catch (e) { App.progress(false); saveBtn.disabled = false; saveBtn.textContent = T('Speichern'); toast(T('Speichern fehlgeschlagen') + ' – ' + errText(e)); }
    };
    sheet({ title: T('Änderungen speichern'), actions: [
      { label: T('Als Kopie speichern'), icon: 'copy', primary: true, onClick: () => run(true) },
      ...(editable && !p.liveid ? [{ label: T('Original ersetzen'), icon: 'image', onClick: async () => { if (await confirmSheet(T('Original ersetzen?'), T('Das Originalfoto wird überschrieben.'), T('Ersetzen'))) run(false); } }] : []),
      { label: T('Abbrechen') },
    ] });
  };
}

// ---------------------------------------------------------------- map of all photos (Leaflet + OpenStreetMap tiles, clusters from Memories)
/** the map style from the settings (Memories offers a list of tile servers) */
function mapTiles() {
  const url = cfg('map_tile_server_url') || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', t = cfg('map_tile_servers', []).find(x => x.url === url);
  const html = t?.attribution || '© OpenStreetMap';
  return { url, max: t?.maxZoom || 19, html, text: new DOMParser().parseFromString(html, 'text/html').body.textContent };
}
const tileLayer = L => { const t = mapTiles(); return L.tileLayer(t.url, { maxZoom: t.max, attribution: t.html }); };
let leafletP = null;
const loadLeaflet = () => leafletP ??= new Promise((res, rej) => {
  document.head.append(h('link', { rel: 'stylesheet', href: H.dataset.leafletCss }));
  const s = document.createElement('script'); s.src = H.dataset.leafletJs; s.onload = () => res(window.L); s.onerror = e => { leafletP = null; rej(e); }; document.head.append(s);
});
async function openMap() {
  const view = h('div', { class: 'view push enter mapview' });
  const mapEl = h('div', { class: 'lmap' });
  const areaBtn = h('button', { class: 'map-area' }, T('Fotos in diesem Bereich'));
  const topbar = h('div', { class: 'topbar', style: 'padding-left:calc(4px + var(--sal));background:transparent' }, h('button', { class: 'iconbtn map-back', onclick: () => App.pop() }, icon('back')));
  view.append(mapEl, topbar, areaBtn);
  $('#app').insertBefore(view, App.tabbar);
  App.tabbar.classList.add('hide');
  requestAnimationFrame(() => requestAnimationFrame(() => view.classList.remove('enter')));
  const tl = { setSelecting() {}, selected: () => [], photosChanged() {}, removePhotos() {}, reload: async () => {} };
  let map; App.stack.push({ view, tl, topbar, onPop: () => { map?.remove(); map = null; } });
  let L;
  try { L = await loadLeaflet(); } catch (e) { toast(T('Karte konnte nicht geladen werden')); return; }
  const init = await getJSON(`${API}/map/init`).catch(() => ({}));
  if (!mapEl.isConnected) return;
  map = L.map(mapEl, { zoomControl: false, worldCopyJump: true }).setView(init.pos ? [init.pos.lat, init.pos.lon] : [48, 10], init.pos ? 9 : 4);
  tileLayer(L).addTo(map);
  const layer = L.layerGroup().addTo(map);
  let seq = 0;
  const refresh = async () => {
    if (!map) return;
    const b = map.getBounds(), my = ++seq;
    const bounds = [b.getSouth(), b.getNorth(), b.getWest(), b.getEast()].map(x => x.toFixed(5)).join(',');
    const cl = await getJSON(`${API}/map/clusters?bounds=${bounds}&zoom=${map.getZoom()}`).catch(() => []);
    if (my !== seq || !map) return;
    layer.clearLayers();
    let total = 0;
    for (const c of cl) {
      [c.lat, c.lon] = c.center || [c.lat, c.lon];
      total += c.count;
      const pv = c.preview;
      const icon = L.divIcon({ className: 'mapc', iconSize: [54, 54], html: `<div>${pv ? `<img src="${API}/image/preview/${pv.fileid}?c=${pv.etag}&x=256&y=256&a=0" alt="">` : ''}${c.count > 1 ? `<b>${c.count}</b>` : ''}</div>` });
      L.marker([c.lat, c.lon], { icon }).addTo(layer).on('click', () => {
        if (map.getZoom() < 15 && c.count > 1) map.flyTo([c.lat, c.lon], Math.min(map.getZoom() + 3, 17));
        else { const d = 0.002 * Math.pow(2, 15 - Math.min(map.getZoom(), 15)); App.openCluster(T('Fotos hier'), `mapbounds=${c.lat - d},${c.lat + d},${c.lon - d},${c.lon + d}`); }
      });
    }
    areaBtn.textContent = total ? T('{n} in diesem Bereich', { n: plural(total, 'Foto', 'Fotos') }) : T('Keine Fotos in diesem Bereich');
    areaBtn.disabled = !total;
    areaBtn.onclick = () => App.openCluster(T('Fotos auf der Karte'), `mapbounds=${bounds}`);
  };
  map.on('moveend', refresh);
  setTimeout(() => { map?.invalidateSize(); }, 350);
  refresh();
}

// ---------------------------------------------------------------- full-screen pages without a timeline (settings, year in numbers)
function pushPage(title, onPop) {
  const view = h('div', { class: 'view push enter' }), body = h('div', { class: 'page' }), sub = h('div', { class: 'sub' });
  const topbar = h('div', { class: 'topbar', style: 'padding-left:calc(4px + var(--sal))' }, h('button', { class: 'iconbtn', onclick: () => App.pop() }, icon('back')), h('div', { class: 'ttl' }, h('h1', null, title), sub));
  view.append(h('div', { class: 'scroller' }, h('div', { class: 'pad-top', style: 'height:calc(var(--topbar-h) + var(--sat) + 6px)' }), body, h('div', { style: 'height:calc(var(--sab) + 30px)' })), topbar);
  $('#app').insertBefore(view, App.tabbar); App.tabbar.classList.add('hide');
  requestAnimationFrame(() => requestAnimationFrame(() => view.classList.remove('enter')));
  App.stack.push({ view, topbar, onPop, tl: { setSelecting() {}, selected: () => [], photosChanged() {}, removePhotos() {} } });
  App.edgeSwipe(view, () => App.pop());
  return { view, body, sub, topbar };
}
/** choose a folder in the user's files */
function pickFolder(onPick) {
  const list = h('div', { class: 'plist' }), head = h('p', null, '/'); let path = '/', seq = 0;
  const go = async to => {
    path = to; head.textContent = to; list.replaceChildren(h('p', null, T('Wird geladen …'))); const my = ++seq;
    try {
      const dirs = (await propfind(davPath(to === '/' ? '/' : to), ['d:resourcetype'], 1)).slice(1).filter(x => x.dir).map(x => x.href.split('/').pop()).filter(x => !x.startsWith('.')).sort((a, b) => a.localeCompare(b, LANG));
      if (my !== seq) return;
      const base = to === '/' ? '' : to;
      list.replaceChildren(...(base ? [h('button', { class: 'act', onclick: () => go(base.slice(0, base.lastIndexOf('/')) || '/') }, icon('back'), T('Zurück'))] : []), ...dirs.map(x => h('button', { class: 'act', onclick: () => go(`${base}/${x}`) }, icon('folder'), h('span', { class: 'cl' }, x))));
    } catch (e) { if (my === seq) list.replaceChildren(h('p', null, errText(e))); }
  };
  const s = sheet({ title: T('Ordner wählen'), content: h('div', null, head, list), actions: [{ label: T('Diesen Ordner hinzufügen'), icon: 'check', primary: true, onClick: () => onPick(path) }, { label: T('Abbrechen') }] });
  s.el.classList.add('tall'); go('/');
}
async function openSettings() {
  let dirty = false, left = false; // the timeline must be read again when leaving
  const { body } = pushPage(T('Einstellungen'), () => { left = true; if (dirty) { App.main.reload().catch(e => toast(errText(e))); } });
  body.append(h('p', { class: 'hint' }, T('Wird geladen …')));
  configP = null; const got = await getJSON(API + '/config').then(c => { CONFIG = c; saveConfig(); return true; }).catch(e => { toast(errText(e)); return false; });
  if (!body.isConnected) return;
  if (!got) { body.firstChild.textContent = T('Konnte nicht geladen werden'); return; }
  const save = async (k, v) => { try { await setConfig(k, v); dirty = true; markDirty(); if (left) App.main.reload().catch(() => {}); return true; } catch (e) { toast(errText(e)); return false; } };
  const row = (label, hint, ctl) => h('label', { class: 'set' }, h('span', null, label, hint ? h('small', null, hint) : null), ctl);
  const sw = (k, label, hint, def = false) => { const c = h('input', { type: 'checkbox', class: 'toggle' }); c.checked = !!cfg(k, def); c.onchange = async () => { c.disabled = true; if (!await save(k, c.checked)) c.checked = !c.checked; c.disabled = false; }; return row(label, hint, c); };
  const step = (k, label, min, max, def, hint) => {
    const out = h('output', null, String(cfg(k, def))); let t, saved = +cfg(k, def), v = saved;
    const by = d => e => { e.preventDefault(); v = Math.min(max, Math.max(min, v + d)); out.textContent = v; clearTimeout(t); t = setTimeout(async () => { const want = v; if (want === saved) return; if (await save(k, want)) saved = want; else { v = saved; out.textContent = v; } }, 500); };
    return h('div', { class: 'set' }, h('span', null, label, hint ? h('small', null, hint) : null), h('div', { class: 'stepper' }, h('button', { onclick: by(-1), 'aria-label': label + ' −' }, '−'), out, h('button', { onclick: by(1), 'aria-label': label + ' +' }, '+')));
  };
  const choice = (label, options, get, set) => { const val = h('small', { class: 'val' }), show = () => { val.textContent = options.find(o => o[0] === get())?.[1] || ''; }; show(); return h('button', { class: 'set', onclick: () => optionSheet(label, options, get(), async v => { await set(v); show(); }) }, h('span', null, label), val); };
  const folders = h('div');
  let timelineFoldersN = timelineFolders().length;
  const setFolders = async list => { if (await save('timeline_path', list.join(';'))) { const more = list.length > timelineFoldersN; timelineFoldersN = list.length; drawFolders(); if (more) toast(T('Neue Ordner erscheinen, sobald Memories sie eingelesen hat'), 4000); } };
  const drawFolders = () => {
    const f = timelineFolders();
    folders.replaceChildren(...f.map(x => h('div', { class: 'set' }, icon('folder'), h('span', { class: 'cl' }, x), f.length > 1 ? h('button', { class: 'iconbtn', 'aria-label': T('Entfernen'), onclick: () => setFolders(f.filter(y => y !== x)) }, icon('x')) : null)),
      h('button', { class: 'set link', onclick: () => pickFolder(x => { if (!f.includes(x)) setFolders([...f, x]); }) }, icon('plus'), h('span', null, T('Ordner hinzufügen'))));
  };
  drawFolders();
  const sec = (title, ...rows) => h('section', null, h('h2', null, title), h('div', { class: 'setbox' }, rows));
  const tiles = cfg('map_tile_servers', []);
  body.replaceChildren(
    sec(T('Ordner in der Zeitleiste'), folders),
    sec(T('Zeitleiste'),
      sw('stack_raw_files', T('RAW-Dateien stapeln'), T('Zeigt RAW und JPEG als ein Foto'), true), sw('dedup_identical', T('Gleiche Fotos nur einmal zeigen')),
      sw('show_owner_name_timeline', T('Namen bei geteilten Fotos zeigen')), sw('show_photo_basename', T('Dateinamen zeigen'))),
    sec(T('Rückblicke'), sw('enable_top_memories', T('Rückblicke zeigen'), '', true), step('onthisday_day_range', T('Tage davor und danach'), 0, 7, 3), step('onthisday_photos_per_year', T('Fotos pro Jahr'), 1, 50, 10)),
    sec(T('Fotos und Videos'),
      choice(T('Volle Auflösung laden'), [['zoom', T('Beim Vergrößern')], ['always', T('Immer')], ['never', T('Nie')]], hiRes, v => local.set('HiRes', v)),
      sw('show_exif_on_mobile', T('Titel und Beschreibung beim Foto zeigen')),
      sw('livephoto_autoplay', T('Live-Fotos automatisch abspielen')), sw('livephoto_loop', T('Live-Fotos wiederholen')),
      cfg('video_autoplay') === 'disallow' ? null : (() => { const c = h('input', { type: 'checkbox', class: 'toggle' }); c.checked = cfg('video_autoplay', 'true') === 'true'; c.onchange = async () => { if (!await save('video_autoplay', String(c.checked))) c.checked = !c.checked; }; return row(T('Videos automatisch abspielen'), '', c); })(),
      sw('video_loop', T('Videos wiederholen'))),
    sec(T('Diashow'), step('slideshow_duration', T('Sekunden pro Foto'), 1, 60, 5), sw('metadata_in_slideshow', T('Datum und Ort zeigen'))),
    sec(T('Alben'), sw('sort_album_month', T('Älteste Fotos zuerst'), '', true), sw('show_hidden_albums', T('Versteckte Alben zeigen'), T('Ihr Name beginnt mit einem Punkt'))),
    sec(T('Karte'), tiles.length ? choice(T('Kartenstil'), tiles.map(x => [x.url, x.name]), () => cfg('map_tile_server_url'), v => save('map_tile_server_url', v)) : null,
      (() => { const c = h('input', { type: 'checkbox', class: 'toggle' }); c.checked = cfg('map_cluster_density', 1) > 1; c.onchange = async () => { if (!await save('map_cluster_density', c.checked ? 4 : 1)) c.checked = !c.checked; }; return row(T('Mehr Punkte auf der Karte'), '', c); })()),
    h('p', { class: 'hint' }, T('Diese Einstellungen gelten auch für Memories im Browser. „Volle Auflösung laden“ gilt nur auf diesem Gerät.')));
}
/** how much was photographed in a year, as a picture to share */
function openYears() {
  const years = [...new Set(App.main.days.map(d => dayDate(d.dayid).getUTCFullYear()))];
  if (!years.length) { toast(T('Keine Fotos')); return; }
  const s = sheet({ title: T('Jahr in Zahlen'), content: h('div', { class: 'chips' }, years.map(y => h('button', { class: 'chip', onclick: () => { s.close(); yearSummary(y); } }, String(y)))), actions: [{ label: T('Abbrechen') }] });
}
async function yearSummary(year) {
  const page = pushPage(T('{y} in Zahlen', { y: year }), null), { body } = page, a = Date.UTC(year, 0, 1) / 864e5, b = Date.UTC(year, 11, 31) / 864e5, inYear = d => d.dayid >= a && d.dayid <= b;
  body.append(h('p', { class: 'hint' }, T('Wird gezählt …')));
  try {
    const days = (await getJSON(`${API}/days`)).filter(inYear), ps = groupPhotos(await photosOfDays(days.map(d => d.dayid)));
    if (!ps.length) { body.firstChild.textContent = T('Keine Fotos'); return; }
    const count = new Map(), months = new Map(); for (const p of ps) { count.set(p.dayid, (count.get(p.dayid) || 0) + 1); const m = monthKey(p.dayid); months.set(m, (months.get(m) || 0) + 1); }
    const top = m => [...m].sort((x, y) => y[1] - x[1])[0], [bd, bdN] = top(count), [bm, bmN] = top(months), vids = ps.filter(p => p.isvideo).length, favs = ps.filter(p => p.isfavorite).length;
    /** names of the clusters with the most photos in this year */
    const best = async (type, list) => {
      const out = [], q = list.sort((x, y) => y.count - x.count).slice(0, 16), w = async () => { for (let c; (c = q.shift());) { const n = (await getJSON(`${API}/days?${type}=${encodeURIComponent(type === 'recognize' ? UID + '/' + c.cluster_id : c.cluster_id)}`).catch(() => [])).filter(inYear).reduce((s2, d) => s2 + d.count, 0); if (n) out.push([c.name, n]); } };
      await Promise.all([w(), w(), w(), w()]); return out.sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]).join(', ');
    };
    const cl = t => getJSON(`${API}/clusters/${t}`).catch(() => []);
    const [places, people] = await Promise.all([cl('places').then(l => best('places', l)), cl('recognize').then(l => best('recognize', l.filter(x => x.name && !/^\d+$/.test(x.name))))]);
    const num = n => n.toLocaleString(LANG === 'de' ? 'de-DE' : 'en-GB');
    const facts = [[num(ps.length - vids), T('Fotos')], vids ? [num(vids), T('Videos')] : null, [num(count.size), T('Fototage')], favs ? [num(favs), T('Favoriten')] : null].filter(Boolean);
    const lines = [[T('Stärkster Monat'), `${new Intl.DateTimeFormat(LANG === 'de' ? 'de-DE' : 'en-GB', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(year, bm % 12, 1))} · ${num(bmN)}`], [T('Stärkster Tag'), `${F.dayH.format(dayDate(bd))} · ${num(bdN)}`], places ? [T('Häufigste Orte'), places] : null, people ? [T('Häufigste Personen'), people] : null].filter(Boolean);
    const pics = ps.filter(p => !p.isvideo), hero = pics.find(p => p.isfavorite && p.h > p.w) || pics.find(p => p.isfavorite) || pics.filter(p => p.dayid === bd)[0] || pics[0];
    const cv = await yearCard(year, facts, lines, hero); if (!body.isConnected) return;
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .92)), file = new File([blob], `${year}.jpg`, { type: 'image/jpeg' }), url = URL.createObjectURL(blob);
    App.stack.find(e => e.view === page.view).onPop = () => URL.revokeObjectURL(url);
    const share = navigator.canShare?.({ files: [file] });
    body.replaceChildren(h('img', { class: 'yearcard', src: url, alt: [...facts, ...lines].map(x => x.join(' ')).join(', ') }), h('div', { class: 'yearbtns' },
      share ? h('button', { class: 'ed-save', onclick: () => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') toast(T('Teilen fehlgeschlagen')); }) }, T('Teilen')) : null,
      h('a', { class: share ? 'ed-chip' : 'ed-save', href: url, download: file.name }, T('Herunterladen')), h('button', { class: 'ed-chip', onclick: () => { App.tab('photos'); setTimeout(() => App.main.scrollToDay(b), 50); } }, T('Zur Zeitleiste'))));
  } catch (e) { if (body.isConnected) body.replaceChildren(h('p', { class: 'hint' }, errText(e))); }
}
async function yearCard(year, facts, lines, hero) {
  const W = 1080, Hh = 1620, cv = h('canvas'); cv.width = W; cv.height = Hh; const c = cv.getContext('2d'), font = (w, px) => { c.font = `${w} ${px}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`; };
  c.fillStyle = '#0f1115'; c.fillRect(0, 0, W, Hh);
  if (hero) try { const im = new Image(); im.src = preview(hero, 1024, false); await im.decode(); const s = Math.max(W / im.naturalWidth, 900 / im.naturalHeight), w = im.naturalWidth * s, hh = im.naturalHeight * s; c.save(); c.beginPath(); c.rect(0, 0, W, 900); c.clip(); c.drawImage(im, (W - w) / 2, (900 - hh) / 2, w, hh); c.restore(); } catch (e) { /* card without a picture */ }
  const g = c.createLinearGradient(0, 300, 0, 900); g.addColorStop(0, 'rgba(15,17,21,0)'); g.addColorStop(1, '#0f1115'); c.fillStyle = g; c.fillRect(0, 300, W, 601);
  const text = (t, x, y, max) => { let s = String(t); while (c.measureText(s).width > max && s.length > 2) s = s.replace(/…$/, '').slice(0, -1) + '…'; c.fillText(s, x, y); };
  c.fillStyle = '#fff'; font(800, 170); text(year, 72, 830, W - 144);
  const cw = (W - 144) / facts.length;
  facts.forEach(([n, l], k) => { c.fillStyle = '#8ab4f8'; font(800, 74); text(n, 72 + k * cw, 980, cw - 20); c.fillStyle = '#a2a8b4'; font(500, 30); text(l, 72 + k * cw, 1028, cw - 20); });
  lines.forEach(([l, v], k) => { const y = 1140 + k * 122; c.fillStyle = '#a2a8b4'; font(500, 30); text(l, 72, y, W - 144); c.fillStyle = '#eceef2'; font(700, 44); text(v, 72, y + 54, W - 144); });
  return cv;
}

// ---------------------------------------------------------------- semantic search (Memories Lens)
const lensState = { ok: true };
async function lensSearch(q, limit = 200) {
  if (!lensState.ok) return null;
  try {
    const r = await api(`${API}/lens/search?text=${encodeURIComponent(q)}&limit=${limit}`, { allow: [503, 400] });
    if (r.status === 503) { lensState.ok = false; setTimeout(() => { lensState.ok = true; }, 60e3); return null; }
    if (!r.ok) return null;
    const hits = (await r.json()).filter(x => x.fileid && x.dayid);
    return hits; // the Lens service already keeps only matching photos (calibrated per model)
  } catch (e) { return null; }
}
/** "Things" in Search: fixed topics found by the Lens model (replaces Recognize's object/landmark tags) */
const CATEGORIES = [
  ['beach', 'Strand', 'Beach'], ['mountains', 'Berge', 'Mountains'], ['food', 'Essen', 'Food'], ['sunset', 'Sonnenuntergang', 'Sunsets'],
  ['water', 'See & Meer', 'Lakes & sea'], ['snow', 'Schnee', 'Snow'], ['forest', 'Wald', 'Forest'], ['city', 'Stadt', 'City'],
  ['architecture', 'Gebäude', 'Architecture'], ['party', 'Feiern', 'Parties'], ['sports', 'Sport', 'Sports'], ['kids', 'Kinder', 'Kids'],
  ['dog', 'Hunde', 'Dogs'], ['cat', 'Katzen', 'Cats'], ['animals', 'Tiere', 'Animals'], ['flowers', 'Blumen', 'Flowers'],
  ['plants', 'Pflanzen', 'Plants'], ['car', 'Autos', 'Cars'], ['documents', 'Dokumente', 'Documents'], ['screenshots', 'Screenshots', 'Screenshots'],
].map(([key, de, en]) => ({ key, name: LANG === 'de' ? de : en, q: 'topic:' + key })); // classified by the Lens service
const CAT_MIN = 3; // show a topic only with at least this many photos
const catCache = (() => { try { const c = JSON.parse(localStorage.getItem('fpCats2:' + UID) || '{}'); return c.ts > Date.now() - 864e5 ? c : { ts: Date.now(), m: {} }; } catch (e) { return { ts: Date.now(), m: {} }; } })();
const saveCats = () => { try { localStorage.setItem('fpCats2:' + UID, JSON.stringify(catCache)); } catch (e) {} };
const openCategory = async c => {
  const hits = await lensSearch(c.q, 500);
  if (!hits) { toast(T('Die Bildsuche ist gerade nicht verfügbar')); return; }
  App.openCluster(c.name, 'lens', '', { loader: () => hitsToDaysFull(hits) });
};
/** like hitsToDays, but with Memories' own photo records (favorite star, video, live photo, file name) */
async function hitsToDaysFull(hits) {
  const days = hitsToDays(hits);
  try {
    const want = new Set(hits.map(x => x.fileid)), full = new Map();
    const ids = days.map(d => d.dayid);
    for (let i = 0; i < ids.length; i += 40) {
      const list = await getJSON(`${API}/days/${ids.slice(i, i + 40).join(',')}`);
      for (const p of list) if (want.has(p.fileid)) full.set(p.fileid, p);
    }
    for (const d of days) d.detail = d.detail.map(p => full.get(p.fileid) || p);
  } catch (e) { /* keep the basic records */ }
  return days;
}
const hitsToDays = hits => {
  const m = new Map();
  for (const x of hits) {
    const p = { fileid: x.fileid, etag: x.etag, w: x.w, h: x.h, dayid: x.dayid, epoch: x.epoch, isvideo: 0 };
    if (!m.has(x.dayid)) m.set(x.dayid, []);
    m.get(x.dayid).push(p);
  }
  return [...m].sort((a, b) => b[0] - a[0]).map(([dayid, detail]) => ({ dayid, count: detail.length, detail: detail.sort((a, b) => (b.epoch || 0) - (a.epoch || 0)) }));
};

/** open the Nextcloud iOS/Android app (URL scheme); fall back to the web UI if it is not installed */
function openNextcloudApp() {
  let left = false;
  const onHide = () => { if (document.hidden) left = true; };
  document.addEventListener('visibilitychange', onHide);
  location.href = 'nextcloud://';
  setTimeout(() => { document.removeEventListener('visibilitychange', onHide); if (!left && !document.hidden) location.href = WEB + '/index.php/apps/files/'; }, 1500);
}
/** log out of Nextcloud; first delete the previews this device keeps (sw.js), so the next user can't see them */
async function logout() {
  forgetData(false);
  try {
    for (const k of await caches.keys()) if (k.startsWith('fotos-')) await caches.delete(k);
  } catch (e) {}
  location.href = WEB + '/index.php/logout?requesttoken=' + encodeURIComponent(TOKEN);
}
const App = {
  tabs: {}, stack: [],
  init() {
    if (history.state) history.replaceState(null, ''); // left over from before a reload
    const app = $('#app');
    this.viewer = new Viewer();
    // --- photos tab
    const vPhotos = h('div', { class: 'view' });
    const sc = h('div', { class: 'scroller' });
    vPhotos.append(sc);
    const upBtn = h('button', { class: 'iconbtn', onclick: pickUpload, 'aria-label': T('Hochladen') }, icon('upload'));
    const avatar = h('button', { class: 'avatar', onclick: () => this.account() }, (UNAME || '?').trim()[0].toUpperCase());
    this.titleEl = h('h1', null, T('Fotos'));
    this.topbar = h('div', { class: 'topbar' }, this.titleEl, upBtn, avatar);
    this.selTop = null;
    this.tabbar = h('div', { class: 'tabbar' });
    this.selbar = h('div', { class: 'selbar' },
      h('button', { onclick: () => sharePhotos(this.active().selected()) }, icon('share'), T('Teilen')),
      h('button', { onclick: () => addToAlbum(this.active().selected()) }, icon('album'), T('Album')),
      h('button', { onclick: () => { const tl = this.active(); sheet({ actions: photoActions(tl.selected(), tl) }); } }, icon('more'), T('Mehr')),
      this.rmAlbumBtn = h('button', { style: 'display:none', onclick: () => removeFromAlbum(this.stack[this.stack.length - 1]) }, icon('x'), T('Entfernen')),
      h('button', { onclick: async () => { const tl = this.active(), ps = tl.selected(); const on = ps.some(p => !p.isfavorite); const failed = await setFavorite(ps, on); toast(failed ? T('{n} konnten nicht geändert werden', { n: plural(failed, 'Foto', 'Fotos') }) : on ? T('Zu Favoriten hinzugefügt') : T('Aus Favoriten entfernt')); tl.setSelecting(false); } }, icon('star'), T('Favorit')),
      h('button', { class: 'danger', onclick: async () => { const ps = this.active().selected(); if (!await confirmSheet(T('{n} löschen?', { n: plural(ps.length, 'Element', 'Elemente') }), T('Sie werden in den Nextcloud-Papierkorb verschoben.') + rawNote(ps), T('Löschen'))) return; const tl = this.active(); try { const failed = await deletePhotos(ps); toast(failed ? T('{n} konnten nicht gelöscht werden', { n: plural(failed, 'Foto', 'Fotos') }) : T('In den Papierkorb verschoben')); } catch (e) { toast(T('Löschen fehlgeschlagen') + ' – ' + errText(e)); } tl.setSelecting(false); } }, icon('trash'), T('Löschen')));
    app.append(vPhotos, this.topbar, this.tabbar, this.selbar, h('div', { class: 'scrim' }));
    sc.append(h('div', { class: 'pad-top' }));
    this.main = new Timeline(sc, '', { memories: true, onScroll: st => this.onScroll(st), onSelect: (n, on) => this.onSelect(n, on) });
    sc.append(h('div', { class: 'pad-bot' }));
    this.pullToRefresh(sc, () => this.main.reload());
    this.tabs.photos = { view: vPhotos, title: T('Fotos'), tl: this.main };
    // --- collections + search tabs (built lazily)
    this.tabs.collections = { view: h('div', { class: 'view hidden' }), title: T('Sammlungen') };
    this.tabs.search = { view: h('div', { class: 'view hidden' }), title: T('Suche') };
    app.insertBefore(this.tabs.collections.view, this.topbar); app.insertBefore(this.tabs.search.view, this.topbar);
    for (const [k, lbl, ic] of [['photos', T('Fotos'), 'photos'], ['collections', T('Sammlungen'), 'collections'], ['search', T('Suche'), 'search']]) {
      const b = h('button', { class: 'tab', onclick: () => this.tab(k) }, h('div', { class: 'pill' }, icon(ic)), lbl);
      this.tabs[k].btn = b; this.tabbar.append(b);
    }
    this.tab('photos');
    const seen = () => ['stack_raw_files', 'dedup_identical', 'show_owner_name_timeline', 'show_photo_basename'].map(k => cfg(k)).join(), before = seen();
    configReady().then(() => { if (seen() !== before && this.main.loaded) this.main.reload().catch(() => {}); });
    this.main.load().catch(e => toast(T('Fotos konnten nicht geladen werden') + ' – ' + errText(e), 5000));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      this.checkUpdate();
      if (Date.now() - (this.lastLoad || 0) > 120000) { this.lastLoad = Date.now(); this.main.refresh().catch(() => {}); markDirty(); }
    });
    this.lastLoad = Date.now();
    // the worker's caches are per account (see sw.js): a different uid means a new worker that drops the old caches
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js?u=' + encodeURIComponent(UID)).catch(() => {});
  },
  // iOS keeps home-screen apps alive for days: reload when a new version was deployed
  async checkUpdate() {
    try {
      const r = await fetch(WEB + '/index.php/apps/fotopwa/version', { cache: 'no-store', credentials: 'same-origin' });
      const { v } = await r.json();
      if (v && v !== H.dataset.v && !this.viewer.open) location.reload();
    } catch (e) {}
  },
  active() { return this.stack.length ? this.stack[this.stack.length - 1].tl : this.tabs[this.cur].tl; },
  tab(k) {
    if (this.stack.length) this.popAll();
    if (this.cur === k && k === 'photos') { this.main.sc.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    this.cur = k;
    for (const [n, t] of Object.entries(this.tabs)) { t.view.classList.toggle('hidden', n !== k); t.btn?.classList.toggle('on', n === k); }
    this.titleEl.textContent = this.tabs[k].title;
    this.topbar.classList.remove('hide');
    if (k === 'collections') (this.collections ??= new Collections(this.tabs.collections.view)).render();
    if (k === 'search') (this.search ??= new Search(this.tabs.search.view)).show();
  },
  onScroll(st) {
    const d = st - (this.lastSt || 0); this.lastSt = st;
    if (st < 60) this.topbar.classList.remove('hide');
    else if (d > 6) this.topbar.classList.add('hide');
    else if (d < -6) this.topbar.classList.remove('hide');
  },
  onSelect(n, on) {
    const top0 = this.stack[this.stack.length - 1];
    if (top0 && top0.pick) { if (top0.pickBtn) { top0.pickBtn.disabled = !n; top0.pickBtn.textContent = n ? T('Hinzufügen') + ` (${n})` : T('Hinzufügen'); } return; }
    this.selbar.classList.toggle('show', on);
    this.rmAlbumBtn.style.display = top0 && top0.album ? '' : 'none';
    this.tabbar.classList.toggle('hide', on || this.stack.length > 0);
    const top = this.stack.length ? this.stack[this.stack.length - 1].topbar : this.topbar;
    if (on) {
      if (!top._sel) { top._sel = h('div', { class: 'topbar', style: 'z-index:24;background:var(--surface)' }, h('button', { class: 'iconbtn', onclick: () => this.active().setSelecting(false) }, icon('x')), h('h1', { style: 'margin-left:6px' })); top.parentElement.append(top._sel); }
      top._sel.lastChild.textContent = n ? T('{n} ausgewählt', { n }) : T('Auswählen');
    } else if (top._sel) { top._sel.remove(); top._sel = null; }
  },
  openViewer(tl, p) { this.viewer.show(tl, p); },
  story(photos, title, sub) { story(photos, title, sub); },
  photosChanged(ps) { this.main.photosChanged(ps); for (const s of this.stack) s.tl.photosChanged(ps); },
  photosRemoved(ps) { this.main.removePhotos(ps); for (const s of this.stack) s.tl.removePhotos(ps); markDirty(); },
  progress(on) {
    if (!on) { this._prog?.remove(); this._prog = null; return; }
    this._prog = h('div', { class: 'progress' }, h('i')); $('#app').append(this._prog);
    return f => { if (this._prog) this._prog.firstChild.style.width = Math.round(f * 100) + '%'; };
  },
  /** push a full-screen timeline (album, person, place, favorites, …) */
  openCluster(title, query, sub, opts = {}) {
    const entry = {};
    const view = h('div', { class: 'view push enter' });
    const sc = h('div', { class: 'scroller' });
    const subEl = h('div', { class: 'sub' }, sub || '');
    const titleEl = h('h1', null, title);
    const topbar = h('div', { class: 'topbar', style: 'padding-left:calc(4px + var(--sal))' }, h('button', { class: 'iconbtn', onclick: () => this.pop() }, icon('back')), h('div', { class: 'ttl' }, titleEl, subEl),
      opts.album ? h('button', { class: 'iconbtn', onclick: () => albumMenu(opts.album, titleEl) }, icon('more')) : null,
      opts.person ? h('button', { class: 'iconbtn', onclick: () => personMenu(opts.person, entry) }, icon('more')) : null);
    view.append(sc, topbar);
    sc.append(h('div', { class: 'pad-top', style: 'height:calc(var(--topbar-h) + var(--sat) + 6px)' }));
    const tl = new Timeline(sc, query, { loader: opts.loader, pick: opts.pick, emptyText: opts.emptyText || T('Keine Fotos'), onCount: n => { subEl.textContent = plural(n, 'Element', 'Elemente'); }, onSelect: (n, on) => this.onSelect(n, on), reverse: opts.reverse, fsBottom: 20 });
    sc.append(h('div', { class: 'pad-bot', style: 'height:calc(var(--sab) + 20px)' }));
    $('#app').insertBefore(view, this.tabbar);
    this.tabbar.classList.add('hide');
    requestAnimationFrame(() => requestAnimationFrame(() => view.classList.remove('enter')));
    Object.assign(entry, { view, tl, topbar, titleEl, album: opts.album, person: opts.person, unassigned: opts.unassigned, noPlace: opts.noPlace, archive: opts.archive, pick: opts.pick });
    this.stack.push(entry);
    this.edgeSwipe(view, () => this.pop());
    tl.loadedP = tl.load(); tl.loadedP.catch(e => toast(T('Laden fehlgeschlagen') + ' – ' + errText(e)));
    return entry;
  },
  pop() {
    const e = this.stack.pop(); if (!e) return;
    e.tl.setSelecting(false); e.onPop?.();
    e.view.classList.add('enter'); setTimeout(() => e.view.remove(), 320);
    if (!this.stack.length) this.tabbar.classList.remove('hide');
  },
  popAll() { while (this.stack.length) this.pop(); },
  edgeSwipe(view, back) {
    let s = null;
    view.addEventListener('touchstart', e => { const t = e.touches[0]; s = t.clientX < 24 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
    view.addEventListener('touchmove', e => { if (!s) return; const dx = e.touches[0].clientX - s.x; if (dx > 0) { view.style.transition = 'none'; view.style.transform = `translateX(${dx}px)`; } }, { passive: true });
    view.addEventListener('touchend', e => { if (!s) return; const dx = e.changedTouches[0].clientX - s.x; view.style.transition = ''; view.style.transform = ''; s = null; if (dx > innerWidth * .3) back(); });
  },
  pullToRefresh(sc, fn) {
    const ind = h('div', { class: 'ptr' }, icon('refresh'));
    sc.parentElement.append(ind);
    let y0 = null, pull = 0, busy = false;
    sc.addEventListener('touchstart', e => { y0 = (sc.scrollTop <= 0 && !busy) ? e.touches[0].clientY : null; pull = 0; }, { passive: true });
    sc.addEventListener('touchmove', e => {
      if (y0 == null) return; pull = Math.max(0, e.touches[0].clientY - y0);
      if (sc.scrollTop > 0) { y0 = null; pull = 0; }
      const p = Math.min(1, pull / 110);
      ind.style.transition = 'none'; ind.style.transform = `translateY(${-60 + p * 90}px) rotate(${p * 270}deg)`; ind.style.opacity = p;
    }, { passive: true });
    sc.addEventListener('touchend', async () => {
      if (y0 == null) return; y0 = null; ind.style.transition = 'transform .25s, opacity .25s';
      if (pull > 110) { busy = true; ind.style.transform = 'translateY(30px)'; ind.firstChild.classList.add('spin'); try { await fn(); } catch (e) {} ind.firstChild.classList.remove('spin'); busy = false; }
      ind.style.transform = 'translateY(-60px)'; ind.style.opacity = 0;
    });
  },
  account() {
    sheet({ title: UNAME, text: location.host, actions: [
      { label: T('Einstellungen'), icon: 'gear', onClick: openSettings },
      { label: T('Fotos hochladen'), icon: 'upload', onClick: pickUpload },
      { label: T('Nextcloud-App öffnen'), icon: 'ext', onClick: openNextcloudApp },
      { label: T('Sprache: Deutsch'), icon: 'globe', onClick: () => { localStorage.setItem('fpLang', LANG === 'de' ? 'en' : 'de'); location.reload(); } },
      { label: T('Neu laden'), icon: 'refresh', onClick: () => location.reload() },
      { label: T('Abmelden'), icon: 'logout', onClick: logout },
    ] });
  },
};

// ---------------------------------------------------------------- Sammlungen
class Collections {
  constructor(view) {
    this.view = view; this.sc = h('div', { class: 'scroller' }); view.append(this.sc);
  }
  async render() {
    if (this.done && !App.collectionsDirty) return;
    this.done = true; App.collectionsDirty = false;
    const sc = this.sc; sc.textContent = '';
    sc.append(h('div', { class: 'pad-top' }));
    sc.append(h('div', { class: 'quick', style: 'margin-top:8px' },
      h('button', { class: 'qbtn', onclick: () => App.openCluster(T('Favoriten'), 'fav=1') }, icon('star'), T('Favoriten')),
      h('button', { class: 'qbtn', onclick: () => App.openCluster(T('Videos'), 'vid=1') }, icon('video'), T('Videos')),
      h('button', { class: 'qbtn', onclick: () => openMap() }, icon('pin'), T('Karte')),
      h('button', { class: 'qbtn', onclick: () => App.openCluster(T('Ohne Ort'), 'places=NULL', '', { noPlace: true, emptyText: T('Alle Fotos haben einen Ort') }) }, icon('globe'), T('Ohne Ort')),
      h('button', { class: 'qbtn', onclick: () => App.openCluster(T('Panoramen'), 'pano=1', '', { emptyText: T('Keine Panoramen') }) }, icon('pano'), T('Panoramen')),
      h('button', { class: 'qbtn', onclick: openYears }, icon('chart'), T('Jahr in Zahlen')),
      h('button', { class: 'qbtn', onclick: () => App.openCluster(T('Archiv'), 'archive=1', '', { archive: true }) }, icon('archive'), T('Archiv')),
      h('button', { class: 'qbtn', onclick: () => openTrash() }, icon('trash'), T('Papierkorb'))));
    const albums = h('div', { class: 'sec' });
    sc.append(albums, h('div', { class: 'pad-bot' })); // people/places/things are auto-generated: they live in the search tab
    const al = await loadAlbums(true);
    const grid = h('div', { class: 'albums' }), sgrid = h('div', { class: 'albums' }), shared = h('div', { class: 'sec' });
    await configReady(); sortAlbums(al);
    for (const a of al) (a.user === UID ? grid : sgrid).append(h('button', { class: 'album', onclick: () => openAlbum(a) },
      h('div', { class: 'cv' }, a.count ? h('img', { src: clusterImg('albums', a), loading: 'lazy', alt: '' }) : icon('album')),
      h('b', null, a.name), h('small', null, plural(a.count, 'Element', 'Elemente') + (a.user !== UID ? ' · ' + (a.user_display || a.user) : ''))));
    albums.append(h('h2', null, T('Alben'), h('span', { class: 'hbtns' }, h('button', { 'aria-label': T('Alben sortieren'), onclick: albumSortSheet }, icon('sort')), h('button', { onclick: () => newAlbumSheet() }, T('+ Neu')))), grid.children.length ? grid : h('p', { class: 'empty', style: 'padding:20px' }, T('Noch keine Alben')));
    if (sgrid.children.length) { shared.append(h('h2', null, T('Mit mir geteilt')), sgrid); albums.after(shared); }
  }
}

// Recognize names its tags in English; show them in German and match both languages in search
const TAG_DE = {"Aircraft": "Flugzeug", "Airport": "Flughafen", "Alligator": "Alligator", "Alpine": "Alpin", "Animal": "Tier", "Ape": "Affe", "Architecture": "Architektur", "Backpack": "Rucksack", "Bag": "Tasche", "Bakery": "Bäckerei", "Barbecue": "Grillen", "Basket": "Korb", "Beach": "Strand", "Bench": "Bank", "Beverage": "Getränk", "Bicycle": "Fahrrad", "Bird": "Vogel", "Boat": "Boot", "Book": "Buch", "Bottle": "Flasche", "Bowl": "Schüssel", "Bridge": "Brücke", "Building": "Gebäude", "Bus": "Bus", "Butcher": "Metzgerei", "Butterfly": "Schmetterling", "Cake": "Kuchen", "Camera": "Kamera", "Camper": "Wohnmobil", "Camping": "Camping", "Candle": "Kerze", "Car": "Auto", "Castle": "Burg", "Cat": "Katze", "Chair": "Stuhl", "Child": "Kind", "Christmas": "Weihnachten", "Church": "Kirche", "City": "Stadt", "Clock": "Uhr", "Coffee": "Kaffee", "Comic": "Comic", "Computer": "Computer", "Cooking": "Kochen", "Couch": "Sofa", "Cow": "Kuh", "Crab": "Krabbe", "Crocodile": "Krokodil", "Cup": "Tasse", "Desert": "Wüste", "Dessert": "Nachtisch", "Dining": "Essen", "Display": "Bildschirm", "Document": "Dokument", "Dog": "Hund", "Dome": "Kuppel", "Drinks": "Getränke", "Electronics": "Elektronik", "Elephant": "Elefant", "Farm": "Bauernhof", "Fashion": "Mode", "Field": "Feld", "Fish": "Fisch", "Flower": "Blume", "Flowers": "Blumen", "Food": "Essen", "Forest": "Wald", "Frog": "Frosch", "Fruit": "Obst", "Furniture": "Möbel", "Garden": "Garten", "Gas station": "Tankstelle", "Grasshopper": "Heuschrecke", "Helmet": "Helm", "Historic": "Historisch", "Horse": "Pferd", "Ice cream": "Eis", "Indoor": "Innen", "Info": "Info", "Insect": "Insekt", "Instrument": "Instrument", "Kitchen": "Küche", "Lake": "See", "Lakeside": "Seeufer", "Landscape": "Landschaft", "Lemur": "Lemur", "Library": "Bibliothek", "Living": "Wohnen", "Lizard": "Eidechse", "Lobster": "Hummer", "Meat": "Fleisch", "Moment": "Moment", "Monitor": "Monitor", "Monkey": "Affe", "Monument": "Denkmal", "Motorcycle": "Motorrad", "Mountain": "Berg", "Mountains": "Berge", "Music": "Musik", "Nature": "Natur", "Office": "Büro", "Outdoor": "Draußen", "Owl": "Eule", "Park": "Park", "Pasta": "Nudeln", "Patio": "Terrasse", "People": "Menschen", "Photography": "Fotografie", "Pizza": "Pizza", "Plant": "Pflanze", "Plate": "Teller", "Portrait": "Porträt", "Public transport": "Öffentlicher Verkehr", "Puma": "Puma", "Pumpkin": "Kürbis", "Puzzle": "Puzzle", "Rabbit": "Hase", "Radio telescope": "Radioteleskop", "Reptile": "Reptil", "River": "Fluss", "Rocks": "Felsen", "Salamander": "Salamander", "Sand": "Sand", "Scooter": "Roller", "Screen": "Bildschirm", "Sea": "Meer", "Seashore": "Küste", "Shelter": "Hütte", "Ship": "Schiff", "Shoe": "Schuh", "Shop": "Laden", "Sign": "Schild", "Sky": "Himmel", "Snow": "Schnee", "Soup": "Suppe", "Spider": "Spinne", "Spoon": "Löffel", "Sports": "Sport", "Stage": "Bühne", "Stairs": "Treppe", "Store": "Geschäft", "Street": "Straße", "Sunset": "Sonnenuntergang", "Theme park": "Freizeitpark", "Tower": "Turm", "Toy": "Spielzeug", "Traffic": "Verkehr", "Train": "Zug", "Tree": "Baum", "Truck": "Lastwagen", "Turtle": "Schildkröte", "Umbrella": "Regenschirm", "Vase": "Vase", "Vegetables": "Gemüse", "Vehicle": "Fahrzeug", "Wall": "Mauer", "Water": "Wasser", "Weapon": "Waffe", "Whale": "Wal", "Wildlife": "Wildtiere", "Wine": "Wein", "Winter": "Winter", "Wood": "Holz", "Wool": "Wolle", "landmark": "Sehenswürdigkeit", "New Town Hall": "Neues Rathaus", "Old Town Square": "Altstädter Ring", "Mozart's Birthplace": "Mozarts Geburtshaus", "Church of Our Lady before Týn": "Teynkirche"};
const localizeTags = tg => tg.map(t => ({ ...t, alt: t.name, name: LANG === 'de' ? (TAG_DE[t.name] || t.name) : t.name, alt2: TAG_DE[t.name] || '' }));

// ---------------------------------------------------------------- Suche
const MONTHS = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
class Search {
  constructor(view) {
    this.view = view; this.sc = h('div', { class: 'scroller' }); view.append(this.sc);
    this.inp = h('input', { type: 'search', placeholder: T('Fotos, Personen, Orte …'), enterkeyhint: 'search', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' });
    this.res = h('div');
    this.sc.append(h('div', { class: 'pad-top' }), h('div', { class: 'searchbox' }, icon('search'), this.inp, h('button', { class: 'picsearch', 'aria-label': T('Mit einem Foto suchen'), onclick: () => searchByPicture() }, icon('camera'))), this.res, h('div', { class: 'pad-bot' }));
    this.inp.addEventListener('input', () => this.update());
  }
  async show() {
    if (!this.data) {
      const cl = b => getJSON(`${API}/clusters/${b}`).catch(() => []);
      const [pp, pl, al, tg] = await Promise.all([cl('recognize'), cl('places'), loadAlbums(), cl('tags')]);
      this.data = { pp, pl, al, tg: localizeTags(tg) };
    }
    this.update();
  }
  update() {
    const q = this.inp.value.trim().toLowerCase(), d = this.data; const res = this.res; res.textContent = '';
    if (!d) return;
    if (!q) { // suggestions
      const named = d.pp.slice().sort((a, b) => (!!b.name - !!a.name) || b.count - a.count);
      if (named.length) res.append(h('div', { class: 'sec' }, h('h2', null, T('Personen'), h('button', { onclick: openUnassigned }, T('Nicht zugeordnet'))), h('div', { class: 'hrow' }, named.slice(0, 40).map(p => h('button', { class: 'person', onclick: () => openPerson(p) }, h('img', { src: personImg(p), loading: 'lazy', alt: '' }), h('div', null, p.name || ''))))));
      if (d.pl.length) res.append(h('div', { class: 'sec' }, h('h2', null, T('Orte')), h('div', { class: 'hrow' }, d.pl.slice().sort((a, b) => b.count - a.count).slice(0, 40).map(p => h('button', { class: 'place', onclick: () => App.openCluster(p.name, `places=${encodeURIComponent(p.cluster_id)}`) }, h('img', { src: clusterImg('places', p), loading: 'lazy', alt: '' }), h('div', null, p.name))))));
      if (lensState.ok) res.append(this.categories());
      else if (d.tg.length) res.append(h('div', { class: 'sec' }, h('h2', null, T('Dinge')), h('div', { class: 'chips' }, d.tg.slice().sort((a, b) => b.count - a.count).slice(0, 30).map(t => h('button', { class: 'chip', onclick: () => App.openCluster(t.name, `tags=${encodeURIComponent(t.cluster_id)}`) }, t.name)))));
      const years = [...new Set(App.main.days.map(x => dayDate(x.dayid).getUTCFullYear()))];
      if (years.length) res.append(h('div', { class: 'sec' }, h('h2', null, T('Jahre')), h('div', { class: 'chips' }, years.map(y => h('button', { class: 'chip', onclick: () => this.jump(Math.floor(Date.UTC(y, 11, 31) / 864e5)) }, String(y))))));
      return;
    }
    const hits = [];
    const m = q.match(/^(?:([a-zäöü]+)\s*)?(\d{4})$/) || q.match(/^([a-zäöü]+)$/);
    if (m) {
      const mi = m[1] ? [MONTHS, MONTHS_EN].map(L => L.findIndex(x => x.startsWith(m[1]))).find(i => i >= 0) ?? -1 : -1, y = m[2] ? +m[2] : null;
      if (y && y > 1900 && y < 2100) { const last = mi >= 0 ? new Date(Date.UTC(y, mi + 1, 0)) : new Date(Date.UTC(y, 11, 31)); hits.push(h('button', { class: 'row', onclick: () => this.jump(Math.floor(last / 864e5)) }, h('div', { class: 'ph' }, icon('cal')), h('div', null, h('b', null, mi >= 0 ? F.month.format(last) : String(y)), h('small', null, T('Zur Zeitleiste springen'))))); }
    }
    const add = (list, type, img, open, sub) => { for (const x of list) if ([x.name, x.alt, x.alt2].some(n => (n || '').toLowerCase().includes(q))) hits.push(h('button', { class: 'row' + (type === T('Person') ? ' round' : '') , onclick: () => open(x) }, h('img', { src: img(x), loading: 'lazy', alt: '' }), h('div', null, h('b', null, x.name), h('small', null, type + ' · ' + plural(x.count, 'Element', 'Elemente') + (sub ? sub(x) : ''))))); };
    add(d.pp, T('Person'), personImg, openPerson);
    add(d.pl, T('Ort'), x => clusterImg('places', x), x => App.openCluster(x.name, `places=${encodeURIComponent(x.cluster_id)}`));
    add(d.al, T('Album'), x => clusterImg('albums', x), openAlbum);
    if (!lensState.ok) add(d.tg, T('Ding'), x => `${API}/clusters/tags/preview?name=${encodeURIComponent(x.cluster_id)}`, x => App.openCluster(x.name, `tags=${encodeURIComponent(x.cluster_id)}`));
    if (!hits.length) hits.push(h('div', { class: 'empty', style: 'padding:60px 32px' }, T('Keine Treffer für „{q}“', { q: this.inp.value.trim() })));
    const nOther = hits.filter(x => !x.classList.contains('empty')).length;
    res.append(...hits.slice(0, 80));
    if (q.length >= 3) this.lens(q, res, nOther);
  }
  /** topic tiles with a cover photo each; covers are looked up once a day and cached on the phone */
  categories() {
    const row = h('div', { class: 'hrow' }), sec = h('div', { class: 'sec' }, h('h2', null, T('Dinge')), row);
    const tile = c => {
      const x = catCache.m[c.key];
      return h('button', { class: 'place cat', onclick: () => openCategory(c) },
        x ? h('img', { src: `${API}/image/preview/${x.fileid}?c=${x.etag}&x=256&y=256&a=0`, loading: 'lazy', alt: '' }) : h('div', { class: 'cat-sk' }), h('div', null, c.name));
    };
    const shown = () => CATEGORIES.filter(c => catCache.m[c.key] !== null); // null: nothing found
    row.append(...shown().map(tile));
    const missing = CATEGORIES.filter(c => !(c.key in catCache.m));
    if (missing.length && !this.catLoading) {
      this.catLoading = true;
      (async () => {
        for (const c of missing) {
          const hits = await lensSearch(c.q, 30);
          if (hits === null) break; // service not available: keep what we have, try again later
          catCache.m[c.key] = hits.length >= CAT_MIN ? { fileid: hits[0].fileid, etag: hits[0].etag } : null;
          saveCats();
          if (sec.isConnected) row.replaceChildren(...shown().map(tile));
        }
        this.catLoading = false;
        if (!lensState.ok && App.cur === 'search' && !this.inp.value.trim()) this.update(); // fall back to the old tags
      })();
    }
    return sec;
  }
  /** semantic search ("ice cream", "Eis am Strand") through Memories Lens, shown above the name matches */
  lens(q, res, nOther) {
    clearTimeout(this.lensT);
    const my = this.lensSeq = (this.lensSeq || 0) + 1;
    const sec = h('div', { class: 'sec lens' }, h('h2', null, T('Fotos')), h('div', { class: 'lens-grid' }, ...Array.from({ length: 6 }, () => h('div', { class: 'cell sk' }))));
    if (lensState.ok) res.prepend(sec);
    this.lensT = setTimeout(async () => {
      const hits = await lensSearch(q);
      if (my !== this.lensSeq) return;
      if (!hits || !hits.length) { sec.remove(); return; }
      if (!nOther) res.querySelector('.empty')?.remove();
      const title = T('„{q}“', { q: this.inp.value.trim() });
      const open = (fileid) => {
        const entry = App.openCluster(title, 'lens', '', { loader: () => hitsToDaysFull(hits) });
        if (fileid) entry.tl.loadedP.then(() => { for (const d of entry.tl.days) { const p = d.photos?.find(x => x.fileid === fileid); if (p) { App.openViewer(entry.tl, p); break; } } });
      };
      sec.replaceChildren(h('h2', null, T('Fotos'), hits.length > 6 ? h('button', { onclick: () => open() }, T('Alle {n}', { n: hits.length })) : null),
        h('div', { class: 'lens-grid' }, hits.slice(0, 6).map(x => h('button', { class: 'cell', onclick: () => open(x.fileid) }, h('img', { src: `${API}/image/preview/${x.fileid}?c=${x.etag}&x=256&y=256&a=0`, alt: '', loading: 'lazy', onload: e => e.target.classList.add('ld') })))));
    }, 350);
  }
  jump(dayid) { this.inp.blur(); App.tab('photos'); setTimeout(() => App.main.scrollToDay(dayid), 50); }
}

App.init();
window.FotosApp = App; // for debugging/tests
})();
