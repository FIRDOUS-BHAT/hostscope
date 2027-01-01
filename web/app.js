const sections=[
  ['Monitor',[
    ['overview','Overview','home','Live system activity'],
    ['resources','Resources','pulse','CPU, memory, load, network and disk trends'],
    ['processes','Processes','processes','Inspect tasks and manage your own processes'],
    ['storage','Storage','drive','Volumes, drive activity and folder sizes'],
    ['hardware','Hardware','hardware','Sensors, graphics and power · updates every 10 seconds']]],
  ['Manage',[
    ['services','Services','services','Manage system and personal systemd units'],
    ['startup','Startup apps','rocket','Choose what starts when you sign in'],
    ['cleaner','Cleaner','clean','Review local files and system cleanup options'],
    ['packages','Packages','box','Installed software and available APT updates'],
    ['sources','Software sources','sources','Review configured APT repositories']]],
  ['Inspect',[['finder','File finder','search','Search visible files in your home folder'],['journal','Journal','logs','Search recent log entries from this boot']]],
];
const destinations=[...sections.flatMap(group=>group[1]),
  ['settings','Preferences','settings','Display, sampling and local alerts'],
  ['alerts','Activity log','bell','Threshold events and confirmed actions in this session']];
const eventLog=[], elevated=new Map(), streak={};
function navigationItem([key,label,symbol]) {
  return html`<button class="nav" title="${label}" aria-label="${label}" data-page="${key}">${icon(symbol,18)}<span>${label}</span></button>`;
}
function rail() {
  render($('#rail'),html`<div class="brand"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
    <rect width="34" height="34" rx="10" fill="var(--mint)"/><path d="M5 18h6l3.7-9 4.6 16 3.4-10 1.8 3H29" fill="none" stroke="#0a2423" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></svg>
    <strong>HostScope</strong></div>
    <nav>${sections.map(([label,items])=>html`<div class="nav-group"><span class="group-label">${label}</span>${items.map(navigationItem)}</div>`)}</nav>
    <div class="rail-bottom">${navigationItem(destinations.find(r=>r[0]==='settings'))}</div>`);
}
function tools() {
  render($('#global-tools'),html`
    <button class="btn search-btn" title="Quick search (Ctrl+K)" aria-label="Quick search" data-cmd="quick">${icon('search',16)}<kbd>Ctrl K</kbd></button>
    <button class="btn live-btn ${paused?'paused':''}" data-cmd="pause" title="${paused?'Resume sampling':'Pause sampling'}" aria-label="${paused?'Resume sampling':'Pause sampling'}">
      <i class="dot"></i>${paused?'Paused':'Live'}<span>${paused?'':prefs.interval+'s'}</span>${icon(paused?'play':'pause',14)}</button>
    <button class="btn bell-btn" data-page="alerts" title="Activity log" aria-label="Activity log">${icon('bell',17)}<i id="alarm-dot" hidden></i></button>
    ${button('report','Export','report','export','Export a local report')}`);
  updateHeader();
}
function updateHeader(){
  const target=destinations.find(r=>r[0]===page);
  put('#title',target[1]);
  const os=resource('System');
  const info=page==='overview'?[os?.name||'Linux',os?.secondary,os?.detail].filter(Boolean).join('  ·  '):target[3];
  put('#subtitle',info);
  $('#subtitle').title=info;
  const dot=$('#alarm-dot');
  if(dot)dot.hidden=!elevated.size;
  $$('.nav').forEach(el=>{if (el.dataset.page===page)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')});
}
function renderPage() {
  const content=page==='overview'?overview():page==='processes'?processPage():
    page==='resources'?resourcePage():page==='hardware'?hardwarePage():
    page==='storage'?storagePage():page==='settings'?settingsPage():
    page==='alerts'?activityLog():managerPage();
  render($('#view'),content);
  hover=null;updateHeader();
  if(current) updateLive();
  if(page==='hardware') updateHardware();
  if(page==='storage') updateStorage();
  if(managedPages.includes(page))updateManager();
  redraw();
}
function navigate(target) {
  if(!destinations.some(r=>r[0]===target)) return;
  if(dialog.open)closeDialog();
  if(page!==target) $('#toast').hidden=true;
  if(page==='journal' && target!=='journal') journalUnit='';
  page=target;
  if(page==='processes'){processMode='list';exactName='';clearFilters('cpu')}
  else if(page==='cleaner'||page==='finder'||(page==='startup'&&startupTab==='boot')||(page==='packages'&&packageTab==='packages'))clearFilters('bytes');
  else if(page==='journal'||page==='storage')clearFilters();
  else clearFilters('name',false);
  renderPage();
  $('#main').scrollTop=0;
  if(page==='hardware' && !paused)load('hardware');
  if(page==='storage'){load('volumes');load('browse',true)}
  if(managedPages.includes(page) && page!=='finder' && (page!=='cleaner'||cleanerTab!=='Cache')) load(keyFor(),true);
}
function updateLive() {
  if(page==='overview')updateOverview(current);
  if(page==='processes')updateProcesses();
  if(page==='resources')updateResources(current);
  if(page==='storage')driveRates();
  if(dialog.open&&dialogMode==='process')updateProcessDialog();
  redraw();
}
function onSample(data) {
  if(paused&&current)return;
  current=data;
  addSample(data);
  checkAlerts(samples.at(-1));
  updateLive();
}
function refresh(){
  if(page==='hardware')load('hardware',true);
  if(page==='storage')load('volumes',true);
  if(managedPages.includes(page))load(keyFor(),true);
}
function updateFilter() {
  if(page==='processes' && current)updateProcesses();
  else if(page==='storage')updateStorage();
  else updateManager();
}
function setSegment(name,key) {
  if(name==='process-mode'){switchProcessMode(key);return}
  if(name==='range'){
    prefs.range=Number(key);
    $$('[data-segment="range"]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.value===key)));
    savePrefs();redraw();return;
  }
  if(name==='cleaner') cleanerTab=key;
  else if(name==='startup') startupTab=key;
  else if(name==='packages') packageTab=key;
  else if(name==='log-scope'){journalScope=key;journalUnit=''}
  navigate(page);
}
function applyPreferences(value) {
  const clean={...defaults};
  if([1,2,5].includes(value?.interval)) clean.interval=value.interval;
  if([60,300,900].includes(value?.range)) clean.range=value.range;
  if(value?.theme==='light')clean.theme='light';
  if(typeof value?.tray==='boolean')clean.tray=value.tray;
  if(typeof value?.alerts==='boolean')clean.alerts=value.alerts;
  for(const key of ['cpu','memory','disk','temperature']) {
    if(Number.isInteger(value?.[key]) && value[key]>=50 && value[key]<=100)clean[key]=value[key];
  }
  prefs=clean;
  document.documentElement.dataset.theme=prefs.theme;
}
function setIntervalNative() {
  return request('interval',{target:paused?'0':String(prefs.interval)}).catch(e=>toast(e.message,true));
}
async function savePrefs() {
  try {await request('settings',{target:JSON.stringify(prefs)})}catch(e){toast(e.message,true)}
}
function settingsPage(){
  const setting=(label,detail,control)=>html`<div class="pref-row"><div><strong>${label}</strong><small>${detail}</small></div>${control}</div>`;
  return html`<div class="preferences">
    <section class="panel"><div class="panel-title"><h2>Display & sampling</h2>${button('reset-prefs','Restore defaults','restore','plain')}</div>
    ${setting('Appearance','Applies to this window.',select('theme','Appearance',[['dark','Dark'],['light','Light']],prefs.theme))}
    ${setting('Update interval','Longer intervals reduce the sampling workload.',select('interval','Sampling rate',[[1,'1 second'],[2,'2 seconds'],[5,'5 seconds']],prefs.interval))}
    ${setting('System tray','Show a CPU indicator and quick menu on supported panels. Minimize to keep monitoring. Closing the window quits.',html`<input type="checkbox" class="switch" id="tray-toggle" aria-label="System tray" ${prefs.tray?'checked':''}>`)}
    ${setting('Chart window','The last 15 minutes are kept in memory.',select('range','Chart history',ranges,prefs.range))}
    </section>
    <section class="panel"><div class="panel-title"><h2>Threshold alerts</h2>${pageLink('alerts','View activity')}</div>
    ${setting('In-app alerts','Report sustained high readings in this session.',html`<input type="checkbox" class="switch" id="alerts-toggle" aria-label="In-app alerts" ${prefs.alerts?'checked':''}>`)}
    ${[['cpu','CPU usage'],['memory','Memory usage'],['disk','Root disk usage'],['temperature','CPU temperature']].map(([key,label])=>
      setting(label,'Alert at or above this reading.',select('pref-'+key,label,Array.from({length:11},(_,i)=>[50+i*5,(50+i*5)+(key==='temperature'?' °C':'%')]),prefs[key])))}
    </section>
    <section class="panel"><h2>HostScope 0.3.0</h2>
      <p class="help">Built with Blood, GTK and WebKitGTK. Metrics, event history and process names stay in this session. Only preferences are saved automatically. Reports are saved locally when you choose Export.</p>
      <div class="key-summary"><span><kbd>Ctrl K</kbd> Quick search</span><span><kbd>Ctrl F</kbd> Filter</span><span><kbd>Esc</kbd> Close</span></div></section>
  </div>`;
}
async function toggleTray(enabled,persist=true) {
  const field=$('#tray-toggle');
  if(field)field.disabled=true;
  try{
    await request('tray',{target:enabled?'on':'off'});
    prefs.tray=enabled;
    if(persist)savePrefs();
  } catch(e) {
    prefs.tray=false;toast(e.message,true);
  } finally {
    const toggle=$('#tray-toggle');
    if(toggle){toggle.disabled=false;toggle.checked=prefs.tray}
  }
}
function changedPref(key,value) {
  applyPreferences({...prefs,[key]:value});
  if(key==='interval')setIntervalNative();
  if(['alerts','cpu','memory','disk','temperature'].includes(key)) {elevated.clear();Object.keys(streak).forEach(k=>delete streak[k])}
  savePrefs();tools();redraw();
}
function addEvent(message,type) {
  eventLog.unshift({message,type,at:Date.now()});
  if(eventLog.length>100)eventLog.pop();
  if(page==='alerts')render($('#view'),activityLog());
  updateHeader();
}
function recordAction(text){addEvent(text,'Action')}
function checkAlerts(point) {
  if (!prefs.alerts) return;
  for (const [key,label,value] of [['cpu','CPU usage',point.cpu],['memory','Memory',point.memory],['disk','Root disk',point.disk],['temperature','CPU temperature',point.temp]]) {
    const active=elevated.has(key);
    if (!Number.isFinite(value)) {streak[key]=0;continue}
    if (point.gap) streak[key]=0;
    if (value>=prefs[key]) {
      streak[key]=(streak[key]||0)+1;
      if(streak[key]>=3 && !active) {
        const msg=label+' reached '+Math.round(value)+(key==='temperature'?' °C':'%');
        elevated.set(key,msg);addEvent(msg,'Alert');toast(msg,true);
      }
    } else {
      streak[key]=0;
      if(active && value<prefs[key]-3) {
        if($('#toast').textContent.includes(elevated.get(key)))$('#toast').hidden=true;
        elevated.delete(key);addEvent(label+' returned below the threshold.','Resolved')}
    }
  }
}
function activityLog(){
  return html`<div class="toolbar"><div class="tools">${pill(elevated.size+' active',elevated.size?'bad':'good')}${pageLink('settings','Alert preferences')}</div>
    ${button('clear-history','Clear history','trash')}</div>
    ${[...elevated.values()].map(msg=>note(msg,'danger'))}
    <div class="panel event-list">${eventLog.length?eventLog.map(e=>html`<div><span>${formatTime(e.at)}</span>
      ${pill(e.type,e.type==='Alert'?'bad':e.type==='Resolved'?'good':'neutral')}<strong>${e.message}</strong></div>`):
      empty('No recent events','Completed actions and threshold alerts will appear here.','bell')}</div>`;
}
function reportDialog() {
  if(!current||!samples.length){toast('Waiting for the first sample.');return}
  showDialog('Export a report',html`<p class="help">Save ${num(samples.length)} readings covering ${duration(Math.floor((samples.at(-1).at-samples[0].at)/1000))}. Includes CPU, memory, load, disk, network rates and CPU temperature where available.</p>
    ${note('No process names, file paths, network addresses or journal messages are included.')}
    <div class="dialog-actions">${button('export','Save CSV','report','','','csv')}${button('export','Save JSON','report','primary','','json')}</div>`,'export');
}
async function exportReport(format) {
  const readings=samples.map(s=>({
    timestamp:new Date(s.at).toISOString(),cpu_percent:s.cpu,memory_percent:s.memory,
    swap_percent:s.swap,disk_percent:s.disk,receive_bytes_s:s.rx,send_bytes_s:s.tx,
    read_bytes_s:s.read,write_bytes_s:s.written,load_1m:s.load1,load_5m:s.load5,load_15m:s.load15,
    cpu_temp_c:s.temp,process_count:s.tasks,cpu_stall_percent:s.cpuStall,memory_stall_percent:s.memStall,io_stall_percent:s.ioStall
  }));
  const contents=format==='csv'?[Object.keys(readings[0]).join(','),...readings.map(r=>Object.values(r).join(','))].join('\r\n')+'\r\n':
    JSON.stringify({application:'HostScope',version:'0.3.0',cores:current.cores.length,memory_kib:current.memory_total,readings},null,2)+'\n';
  closeDialog();
  try{const r=await request('export',{target:format,contents});toast(r.notice)}catch(e){toast(e.message,true)}
}
function quickSearch() {
  showDialog('Quick search',html`<label class="search">${icon('search',17)}<input id="quick-input" type="search" placeholder="Search tools, processes or PIDs" aria-label="Search tools and processes"></label>
    <div id="quick-results" class="picker"></div>`,'quick');
  $('#quick-input').focus();quickResults();
}
function quickResults() {
  const query=$('#quick-input').value.toLowerCase().trim();
  const pages=destinations.filter(r=>(r[1]+' '+r[3]).toLowerCase().includes(query));
  const tasks=query&&current?current.processes.filter(r=>r.name.toLowerCase().includes(query)||String(r.pid).includes(query)).slice(0,12):[];
  render($('#quick-results'),pages.length||tasks.length?html`${pages.map(([key,label,symbol])=>html`<button class="pick" data-page="${key}">${icon(symbol)}<span>${label}</span>${icon('right',15)}</button>`)}
    ${tasks.map(p=>html`<button class="pick" data-cmd="process-detail" data-value="${processKey(p)}">${icon('processes')}<span>${p.name} · PID ${p.pid}</span>${icon('right',15)}</button>`)}`:empty('No matches'));
}

document.addEventListener('click',e=>{
  const el=e.target.closest('button');
  if(!el||el.disabled)return;
  const {page:target,segment:name,cmd,value}=el.dataset;
  if(target){navigate(target);return}
  if(name){setSegment(name,value);return}
  switch(cmd) {
    case 'close':closeDialog();break;
    case 'dismiss':$('#toast').hidden=true;break;
    case 'quick':quickSearch();break;
    case 'pause':paused=!paused;setIntervalNative();tools();redraw();if(!paused)load('hardware');break;
    case 'refresh':refresh();break;
    case 'report':reportDialog();break;
    case 'export':exportReport(value);break;
    case 'expand':expandChart(value);break;
    case 'chart':
      chartMode=value;
      const expand=$('.history [data-cmd="expand"]');
      expand.dataset.value=value;expand.title='Expand '+chartName(value);expand.setAttribute('aria-label',expand.title);
      $$('[data-cmd="chart"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===value)));
      render($('#overview-plot'),plot(chartMode));redraw();break;
    case 'fold':
      if(collapsedTasks.has(value))collapsedTasks.delete(value);else collapsedTasks.add(value);
      updateProcesses();break;
    case 'fold-all':case 'unfold':
      collapsedTasks.clear();
      if(cmd==='fold-all')current.processes.forEach(p=>collapsedTasks.add(processKey(p)));
      viewState.offset=0;updateProcesses();break;
    case 'group':
      viewState.query=value;
      switchProcessMode('list');exactName=value;updateProcesses();break;
    case 'clear-name':viewState.query='';switchProcessMode('list');break;
    case 'process-detail':openProcess(value);break;
    case 'signal':{
      const p=findProcess(activeProcess);
      if(!p){toast('This process exited.');return}
      applyChange('process',{action:value,target:String(p.pid),stamp:String(p.started)});break;
    }
    case 'sort':
      viewState.desc=viewState.sort===value?!viewState.desc:['pid','cpu','rss','bytes'].includes(value);
      viewState.sort=value;viewState.offset=0;updateFilter();break;
    case 'prev':case 'next':
      viewState.offset=Math.max(0,viewState.offset+(cmd==='next'?batchSize:-batchSize));
      updateFilter();
      $(page==='storage'?'#analyzer':'#result')?.scrollIntoView({block:'start'});break;
    case 'reset-prefs':if(prefs.tray)toggleTray(false,false);applyPreferences(defaults);elevated.clear();setIntervalNative();savePrefs();tools();renderPage();break;
    case 'clear-history':eventLog.length=0;renderPage();break;
    default:handleManagement(cmd,value);
  }
});
document.addEventListener('input',e=>{
  if(e.target.id==='search'){exactName='';viewState.query=e.target.value.trim();viewState.offset=0;updateFilter()}
  if(e.target.id==='app-query')updateAppList();
  if(e.target.id==='quick-input')quickResults();
});
document.addEventListener('change',e=>{
  const el=e.target,key=el.dataset.select,val=el.value;
  if(key==='state'||key==='filter'){viewState[key]=val;viewState.offset=0;updateFilter()}
  if(key==='boot-scope'){bootScope=val;viewState.offset=0;load('boot',true)}
  if(key==='severity'){severity=val;viewState.offset=0;load('journal',true)}
  if(key==='link'){linkFilter=val;redraw()}
  if(key==='drive'){diskFilter=val;redraw()}
  if(key==='theme')changedPref(key,val);
  if(key==='range'||key==='interval')changedPref(key,Number(val));
  if(key?.startsWith('pref-'))changedPref(key.slice(5),Number(val));
  if(el.id==='tray-toggle')toggleTray(el.checked);
  if(el.id==='alerts-toggle')changedPref('alerts',el.checked);
  if (el.hasAttribute('data-pick')||el.id==='select-page'){
    const ids=el.id==='select-page'?choices.visible.map(r=>r.id):[el.dataset.pick];
    const tentative=new Set(selected);
    for(const id of ids)if(el.checked)tentative.add(id);else tentative.delete(id);
    if(tentative.size>60){el.checked=false;toast('Select up to 60 items for one review.',true)}
    else {selected.clear();tentative.forEach(id=>selected.add(id))}
    updateManager();
    if (el.dataset.pick)$$('[data-pick]').find(n=>n.dataset.pick===el.dataset.pick)?.focus({preventScroll:true});
  }
});
dialog.addEventListener('click',e=>{
  if (e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog();
});
dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  dialog.classList.remove('zoom');dialog.replaceChildren();
  hover=null;redraw();
});
dialog.addEventListener('cancel',()=>{activeProcess=null;dialogMode=''});
document.addEventListener('keydown',e=>{
  if(e.key==='Enter' && e.target.id==='filename'){e.preventDefault();runFinder();return}
  if(e.key==='Escape' && dialog.open){e.preventDefault();closeDialog();return}
  if(e.ctrlKey && e.key.toLowerCase()==='k'){e.preventDefault();quickSearch();return}
  if(e.ctrlKey && e.key.toLowerCase()==='f'){
    e.preventDefault();
    const field=dialog.open?$('input[type=search]',dialog):$('#search, #filename');
    if(field){field.focus();field.select()}else if(!dialog.open)quickSearch();
    return;
  }
  if(dialog.open && ['apps','quick'].includes(dialogMode)){
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('.pick',dialog)?.click()}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();const items=$$('input[type=search],.pick',dialog);
      items[clamp(items.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1),0,items.length-1)]?.focus();
    }
  }
});
async function startup() {
  rail();tools();navigate('overview');
  load('hardware');
  try {
    const preferences=await request('settings');
    applyPreferences(JSON.parse(preferences.notice));
    if(prefs.tray)toggleTray(true,false);
    setIntervalNative();tools();renderPage();
  }catch(e){toast(e.message,true)}
  setInterval(()=>{if(!paused&&!busy.hardware)load('hardware')},10000);
}
startup();

// The native smoke mode forbids writes and cancels any action review.
window.runSmoke=async()=>{
  const wait=async(predicate,what,timeout=12000)=>{
    const end=Date.now()+timeout;
    while(!predicate()&&Date.now()<end) await new Promise(r=>setTimeout(r,55));
    if(!predicate())throw new Error('Timed out waiting for '+what);
  };
  const check=(cond,name)=>{if(!cond)throw new Error(name)};
  check(current && samples.length>1 && $('#gauges').childElementCount===4,'live readings');
  navigate('processes');
  $('#search').value='no-such-process-hostscope';
  $('#search').dispatchEvent(new Event('input',{bubbles:true}));
  check($('#result').textContent.includes('No processes match'),'process filter');
  for(const key of ['services','startup','packages','sources','journal','storage','hardware','resources','settings','cleaner']){
    navigate(key);
    const k=key==='storage'?'volumes':key==='cleaner'?'cache':key;
    if(key==='cleaner') refresh();
    if(['resources','settings'].includes(k))continue;
    await wait(()=>!busy[k],k,k==='cache'?39000:14000);
    check(!!db[k] && !problems[k],k+': '+problems[k]);
    if(['volumes','hardware','packages'].includes(k))check(db[k].rows.length>0,k+' data');
  }
  check(samples.length>=3,'Sampling stopped during background work');
  const extra=await Promise.allSettled([request('boot',{scope:'System'}),request('browse'),request('apps'),request('maintenance')]);
  const tray=(await request('tray',{target:'probe'})).notice;
  const counts=extra.map(r=>r.status==='fulfilled'?r.value.rows.length:'unavailable');
  const unit=db.services.rows.find(r=>r.secondary==='User'&&!r.locked&&!r.state.startsWith('masked'));
  let review='unavailable';
  if(unit){
    const reply=await request('service',{target:unit.id,scope:'User',action:'restart'});
    check(reply.kind==='cancelled','review must cancel');
    review='cancelled';
  }
  check((await request('service',{scope:'System',target:'../bad',action:'stop'}).catch(()=>null))===null,'invalid action');
  navigate('overview');
  return JSON.stringify({
    tasks:current.processes.length,services:db.services.rows.length,login:db.startup.rows.length,
    packages:db.packages.rows.length,packageSources:[...new Set(db.packages.rows.map(r=>r.secondary))],
    repositories:db.sources.rows.length,sensors:db.hardware.rows.length,cache:db.cache.rows.length,
    volumes:db.volumes.rows.length,journal:db.journal.rows.length,boot:counts[0],files:counts[1],
    launchers:counts[2],maintenance:counts[3],review,tray
  });
};
