// All values interpolated into markup are escaped, including local process
// names, package descriptions and journal output. Only templates compose.
class Markup {
  constructor(text) { this.text = text; }
}
function escape(value) {
  if (value instanceof Markup) return value.text;
  if (Array.isArray(value)) return value.map(escape).join('');
  if (value == null || value === false) return '';
  return String(value).replace(/[&<>"']/g, ch =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);
}
function html(strings, ...values) {
  return new Markup(strings.reduce((s, part, i) => s + part + escape(values[i]), ''));
}
const $ = (sel, node = document) => node.querySelector(sel);
const $$ = (sel, node = document) => Array.from(node.querySelectorAll(sel));
const render = (node, value) => { if (node) node.innerHTML = escape(value); };
const put = (sel, value) => { const node = $(sel); if (node) node.textContent = value; };
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const pct = (value, total) => total ? clamp(Math.round(100 * value / total), 0, 100) : 0;
// Match df. Filesystem blocks reserved for privileged writers are not
// available to this account and do not count toward its usable capacity.
function diskPercent(used,free) {
  return used+free>0?clamp(Math.ceil(100*used/(used+free)),0,100):0;
}
const num = n => Number(n).toLocaleString('en-US');
const formatTime = time => new Date(time).toLocaleTimeString('en-GB', {hour12:false});
function bytes(n, digits = 1) {
  if (!Number.isFinite(n) || n < 0) return '—';
  const k = n < 1 ? 0 : Math.min(5, Math.floor(Math.log2(n) / 10));
  return (n / (1024 ** k)).toFixed(k ? digits : 0) + ' ' + ['B','KiB','MiB','GiB','TiB','PiB'][k];
}
const kib = (n, digits = 1) => bytes(n * 1024, digits);
const speed = n => bytes(n) + '/s';
function duration(seconds) {
  const d = Math.floor(seconds / 86400), h = Math.floor(seconds / 3600 % 24);
  const m = Math.floor(seconds / 60 % 60), s = Math.floor(seconds % 60);
  return d ? d + 'd ' + h + 'h ' + m + 'm' : h ? h + 'h ' + m + 'm' : m + 'm ' + s + 's';
}
const paths = {
  home: 'M3 4h7v8H3z M14 4h7v5h-7z M3 16h7v5H3z M14 13h7v8h-7z',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  processes:'M4 5h16v14H4z M4 9h16 M8 9v10 M12 13h4 M12 16h2',
  drive:'M5 4h14l3 10v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5z M2 14h20 M6 17h.1 M10 17h.1',
  hardware:'M2 4h20v13H2z M8 21h8 M12 17v4 M5 11h3l2-4 3 7 2-3h4',
  services:'M4 6h4m4 0h8M4 12h9m4 0h3M4 18h2m4 0h10 M8 4h4v4H8z M13 10h4v4h-4z M6 16h4v4H6z',
  start:'M5 5h6a8 8 0 1 1-8 8 M3 4v5h5 M10 9l6 4-6 4z',
  rocket:'M7 13c0-5 6-11 14-11 0 8-5 14-11 15z M8 9H5l-3 5 5-1 M14 16v3l-5 3 1-5 M4 17l-2 4 4-2 M14 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  clean:'M15 11l6-8 M12 9l6 5-2 3-6-5z M10 12c-1 4-4 5-8 5 3 4 9 5 14 0 M8 20l3-3 M5 3v5 M2.5 5.5h5',
  box:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5v4',
  sources:'M3 6l9-4 9 4-9 5z M3 11l9 5 9-5 M3 16l9 5 9-5',
  logs:'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3',
  settings:'M9.5 3l.5-1h4l.8 2.5 2.4 1.4 2.5-.5 2 3.5-1.8 2v2.4l1.8 2-2 3.4-2.6-.5-2.3 1.3L14 22h-4l-.8-2.5-2.4-1.4-2.5.5-2-3.5 1.8-2v-2.4l-1.8-2 2-3.4 2.6.5 2.3-1.3z M8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  pause:'M8 5h2v14H8z M14 5h2v14h-2z', play:'M7 4l13 8-13 8z',
  bell:'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3z M10 20a2.5 2.5 0 0 0 4 0 M12 2v1',
  report:'M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5',
  cpu:'M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3',
  memory:'M2 5h20v12H2z M6 9v4 M10 9v4 M14 9v4 M18 9v4 M5 17v3 M9 17v3 M15 17v3 M19 17v3',
  swap:'M4 8h16l-5-5 M20 16H4l5 5',
  down:'M12 3v17 M5 13l7 7 7-7', up:'M12 21V4 M5 11l7-7 7 7',
  incoming:'M18 6 6 18 M6 8v10h10', outgoing:'M6 18 18 6 M8 6h10v10',
  network:'M2 8a15 15 0 0 1 20 0 M5 12a10.5 10.5 0 0 1 14 0 M8 16a6 6 0 0 1 8 0 M11 20a1 1 0 1 1 2 0 1 1 0 1 1-2 0',
  close:'M6 6l12 12M18 6 6 18', check:'M4 12l5 5L20 6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  reload:'M3 4v6h6 M21 20v-6h-6 M4 10a8.5 8.5 0 0 1 16-2 M20 14a8.5 8.5 0 0 1-16 2',
  right:'M9 5l7 7-7 7', left:'M15 5l-7 7 7 7', arrow:'M4 12h16 M14 6l6 6-6 6',
  external:'M13 4h7v7 M20 4L10 14 M9 5H4v15h15v-5', more:'M5 12h.2 M12 12h.2 M19 12h.2',
  temp:'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0 M12 10v8',
  battery:'M2 6h18v12H2z M22 10v4 M6 10v4 M10 10v4 M14 10v4',
  fan:'M10 11C4-1 19 1 16 6l-3 4 M13 10c12-6 10 9 5 6l-4-3 M14 13c6 12-9 10-6 5l3-4 M11 14C-1 20 1 5 6 8l4 3 M10 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
  plus:'M12 4v16M4 12h16', minus:'M4 12h16',
  trash:'M3 6h18M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  folder:'M2 5h8l2 3h10v12H2z', file:'M5 3h9l5 5v13H5z M14 3v5h5',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  power:'M12 2v10 M6 5a9 9 0 1 0 12 0',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 11v5 M12 8h.1',
  alert:'M12 3l10 18H2z M12 9v5 M12 17h.1',
  restore:'M3 4v6h6 M4 10a8.5 8.5 0 1 1 .5 6 M12 8v5l3 2',
  expand:'M4 10V4h6 M14 4h6v6 M20 14v6h-6 M10 20H4v-6',
  filter:'M3 5h18l-7 8v6l-4 2v-8z'
};
function icon(name, size=17) {
  return html`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name] || paths.info}"/></svg>`;
}
function button(cmd, text, symbol='', extra='', hint='', value='') {
  return html`<button type="button" data-cmd="${cmd}" data-value="${value}" class="btn ${extra}"
    title="${hint || text}" aria-label="${hint || text}">${symbol ? icon(symbol,16) : ''}${text}</button>`;
}
function select(id, title, entries, value) {
  return html`<select data-select="${id}" aria-label="${title}" title="${title}">${entries.map(pair => {
    const [key,label] = Array.isArray(pair) ? pair : [pair,pair];
    return html`<option value="${key}" ${String(key)===String(value)?'selected':''}>${label}</option>`;
  })}</select>`;
}
function segment(id, entries, value) {
  return html`<div class="segment" role="group" aria-label="${id}">${entries.map(([key,label]) =>
    html`<button data-segment="${id}" data-value="${key}" aria-pressed="${key===value?'true':'false'}">${label}</button>`)}</div>`;
}
function pill(text, color='neutral') { return html`<span class="pill ${color}">${text}</span>`; }
function meter(value, color='mint') {
  return html`<div class="meter ${color}"><i style="width:${clamp(value,0,100)}%"></i></div>`;
}
function note(text, tone='') {
  return !text ? '' : html`<div class="note ${tone}">${icon(tone==='danger'?'alert':'info',16)}<span>${text}</span></div>`;
}
function empty(title, explain='', symbol='search', action='') {
  return html`<div class="empty">${icon(symbol,28)}<strong>${title}</strong><span>${explain}</span>${action}</div>`;
}
let toastTimer;
function toast(text, error=false) {
  if (!text) return;
  const box=$('#toast');
  render(box,html`${icon(error?'alert':'check')}<span>${text}</span>${button('dismiss','','close','plain','Dismiss')}`);
  box.hidden=false;
  box.classList.toggle('error',error);
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>box.hidden=true,error?9500:4200);
}

const defaults={interval:1,range:60,theme:'dark',cpu:90,memory:90,disk:90,temperature:90,alerts:true,tray:false};
let prefs={...defaults}, paused=false, page='overview', current=null, samples=[], hardware=[], lastSensorTime=0;
const db={}, busy={}, problems={}, choices={};
const viewState={query:'',filter:'',state:'',sort:'',desc:true,offset:0};
const selected=new Set();
const dialog=$('#dialog');
let dialogMode='', activeProcess=null, changing=false;
function showDialog(title,body,mode='') {
  dialogMode=mode;
  dialog.classList.toggle('zoom',mode==='chart');
  render(dialog,html`<div class="dialog-top"><h2 id="dialog-title">${title}</h2>${button('close','','close','plain','Close')}</div>
    <div class="dialog-body">${body}</div>`);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function closeDialog() {
  if (dialog.open) dialog.close();
  activeProcess=null;
  dialogMode='';
}
function spinning(label='Loading') {
  return html`<div class="empty" role="status"><i class="spinner"></i><strong>${label}</strong></div>`;
}
function matchText(row,query) {
  return !query || [row.name,row.id,row.primary,row.secondary,row.detail,row.state].join(' ').toLowerCase().includes(query.toLowerCase());
}
const statusColor = v => (['active','Enabled','Configured','running','up','enabled'].includes(v)?'good':
  ['failed','masked','error','Failed'].includes(v)?'bad':'neutral');
const resource = kind => hardware.find(r=>r.primary===kind);
const sensors = kind => hardware.filter(r=>r.primary===kind);
function cpuTemp() {
  const t=sensors('Temperature').filter(r=>r.state==='CPU').map(r=>r.bytes/1000);
  return t.length? Math.max(...t) : null;
}
const tempText = t => Number.isFinite(t) ? Math.round(t) + ' °C' : 'Unavailable';
