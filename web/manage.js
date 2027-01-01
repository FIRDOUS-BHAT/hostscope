const serviceScopes=[['','All services'],['System','System'],['User','User']];
const pkgTypes=[['','All formats'],['APT','APT'],['Flatpak · User','Flatpak · User'],['Flatpak · System','Flatpak · System'],['Snap','Snap']];
let cleanerTab='Cache', packageTab='packages', journalScope='System', severity='warnings', journalUnit='', folder='';
let startupTab='startup', bootScope='System', finder={target:'',scope:'0',action:'0'};
let measuring='';
let token=0;
const has=(key)=>Object.hasOwn(db,key);
const keyFor=()=>page==='startup'?startupTab:page==='packages'?packageTab:page==='cleaner'?
  (cleanerTab==='System'?'maintenance':cleanerTab==='Trash'?'trash':'cache'):page;
const rowKey = r => JSON.stringify([r.id,r.secondary]);
const which=(list,value)=>list?.find(item=>rowKey(item)===value);
const actionBtn = (cmd,row,label,symbol='',extra='') => button(cmd,label,symbol,'small '+extra,label+' · '+row.name,rowKey(row));
const privateLocked = (hint='Protected by HostScope')=>html`<span class="locked" title="${hint}" aria-label="${hint}">${icon('lock',15)}</span>`;
function toolbar(label, filters='', actions='', refresh=true) {
  return html`<div class="toolbar"><div class="tools grow">${label?searchBox(label):''}${filters}</div>
    <div class="tools">${actions}${refresh?button('refresh','Refresh','reload'):''}</div></div>`;
}
function clearFilters(sort='',desc=true) {
  Object.assign(viewState,{query:'',filter:'',state:'',sort,desc,offset:0});
  selected.clear();
}
function loadParams(key) {
  switch(key) {
    case 'finder':return ['finder',{...finder}];
    case 'boot':return ['boot',{scope:bootScope}];
    case 'trash': return ['cache',{scope:'Trash'}];
    case 'cache': return ['cache',{scope:'Cache'}];
    case 'browse':case 'analyze': return [key,{target:folder}];
    case 'journal': return ['journal',{target:journalUnit,scope:journalScope,action:severity}];
    default: return [key,{}];
  }
}
function displayResult(key) {
  if (key==='hardware') {
    if(page==='hardware') updateHardware();
    if(page==='overview'&&current) updateOverview(current);
    updateHeader();
    return;
  }
  if(page==='storage' && ['analyze','browse','volumes'].includes(key)) {updateStorage();return}
  if (key==='apps' && dialogMode==='apps') {updateAppList();return}
  if (key===keyFor() && managedPages.includes(page)) updateManager();
}
async function load(key,force=false) {
  if (busy[key] && !force) return;
  const id=++token;
  busy[key]=id; problems[key]='';
  if(key==='analyze')measuring=folder;
  if (key!=='hardware') displayResult(key);
  try {
    const [op,args]=loadParams(key);
    const data=await request(op,args);
    if (busy[key]!==id) return;
    if (data.kind!==op) throw new Error('Unexpected response for '+key);
    db[key]=data;
    if (key==='hardware') {
      hardware=data.rows;
      lastSensorTime=Date.now();
      if (samples.length) samples.at(-1).temp=cpuTemp();
      redraw();
    }
    if(key==='browse') folder=data.title;
    if(key==='analyze' && data.title===folder && page==='storage') {
      viewState.sort='bytes';viewState.desc=true;viewState.offset=0;
    }
    if (key==='cache' || key==='trash') selected.clear();
  } catch(e) {
    if (busy[key]!==id) return;
    problems[key]=e.message;
    if (key!=='hardware') delete db[key];
  } finally {
    if (busy[key]===id) {busy[key]=0;displayResult(key)}
  }
}
const managedPages=['services','startup','cleaner','packages','sources','journal','finder'];
function managerHeader() {
  const f=(title,list)=>select('filter',title,list,viewState.filter);
  const s=(title,list)=>select('state',title,list,viewState.state);
  if(page==='services') return toolbar('Find a service',[
    f('Service scope',serviceScopes),
    s('Status',[['','Any state'],['active','Active'],['inactive','Inactive'],['failed','Failed'],['enabled','Enabled at boot'],['disabled','Disabled at boot']])]);
  if(page==='startup') return html`<div class="toolbar">
    ${segment('startup',[['startup','Login apps'],['boot','Boot timings']],startupTab)}
    ${startupTab==='startup'?button('add-app','Add application','plus','primary'):''}</div>
    ${startupTab==='startup'?toolbar('Find a startup app',f('Entry status',[['','All entries'],'Configured','Disabled'])):
       toolbar('Filter boot units',select('boot-scope','Boot timing scope',['System','User'],bootScope))}`;
  if(page==='finder')return finderForm();
  if(page==='sources') return toolbar('Search software sources',f('Source status',[['','All sources'],'Enabled','Disabled']),
    button('open-sources','Manage sources','external','','Add, edit or remove sources in the system tool'));
  if(page==='packages') return html`<div class="toolbar">
      ${segment('packages',[['packages','Installed'],['updates','Available updates']],packageTab)}
      ${button('refresh','Refresh','reload')}</div>
      ${toolbar('Search names and versions',packageTab==='packages'?f('Package format',pkgTypes):'','',false)}`;
  if(page==='journal') return html`
    <div class="toolbar">${segment('log-scope',[['System','System'],['User','User'],['Kernel','Kernel']],journalScope)}
      ${button('refresh','Refresh','reload')}</div>
    ${journalUnit?html`<div class="tools unit-label">${pill(journalUnit,'good')}${button('all-logs','Clear service filter','close','plain')}</div>`:''}
    ${toolbar('Search visible entries',select('severity','Minimum severity',[['errors','Errors'],['warnings','Warnings and errors'],['all','All priorities']],severity),'',false)}`;
  if (page==='cleaner') return html`<div class="toolbar">
    ${segment('cleaner',[['Cache','Cache & logs'],['Trash','Trash'],['System','System']],cleanerTab)}
    <div class="tools">${cleanerTab==='Trash'?button('open-trash','Open Trash','external'):''}
      ${button('refresh',cleanerTab==='System'?'Refresh':has(keyFor())?'Scan again':'Scan now','reload',has(keyFor())?'':'primary')}</div></div>
    ${cleanerTab!=='System'?html`<div class="toolbar cleaner-tools">
      <div class="tools grow">${searchBox('Filter items')}${cleanerTab==='Cache'?f('Category',[['','All categories'],'App cache','Thumbnails','Old logs']):''}</div>
      <div id="selection-tools" class="tools"></div>
    </div>`:''}`;
  return '';
}
function managerPage() {
  return html`${managerHeader()}<div id="notices"></div><div class="meta-row" id="meta"></div>
    <div class="panel table-panel" id="result"></div>`;
}
function serviceTable(list) {
  const cols=[sortHead('Unit','name'),sortHead('Scope','secondary'),sortHead('Status','primary'),sortHead('Autostart','state'),html`<th></th>`];
  const rows=sortedPage(list,'name',false).map(r=>html`<tr>
    <td class="flexible"><strong>${r.name}</strong><small>${r.detail}</small></td><td class="nowrap">${r.secondary}</td>
    <td>${pill(r.primary,statusColor(r.primary))}</td><td>${r.state}</td>
    <td class="actions">${actionBtn('unit',r,'Details','right')}</td></tr>`);
  return tableView(cols,rows,list.length,'No matching services');
}
function openUnit(row) {
  if (!row) return;
  choices.unit=row;
  const running=row.primary==='active', automatic=row.state==='enabled';
  const control=(key,title,symbol,extra='')=>button('unit-change',title,symbol,extra,'',key);
  showDialog(row.name,html`<p class="help">${row.detail||row.name}</p>
    ${information('Scope',row.secondary)}${information('Current state',pill(row.primary,statusColor(row.primary)))}
    ${information('Automatic startup',row.state)}
    ${row.locked||row.state.startsWith('masked')?note('Controls are unavailable for protected, masked or template units.'):
      html`<div class="inset"><h3>Current session</h3>
        <div class="tools">${running?control('stop','Stop','power','danger'):control('start','Start','play','primary')}
        ${running?control('restart','Restart','reload'):''}</div>
        ${['enabled','disabled'].includes(row.state)?html`<h3>Automatic startup</h3>
          ${automatic?control('disable','Disable autostart','minus'):control('enable','Enable autostart','plus')}`:''}
      </div>`}
    <div class="dialog-actions">${button('unit-logs','View journal','logs')}</div>`,'unit');
}
function startupTable(list) {
  const cols=[sortHead('Application','name'),sortHead('Origin','secondary'),sortHead('At login','primary'),html`<th></th>`];
  const rows=sortedPage(list,'name',false).map(r=>html`<tr>
    <td class="flexible"><strong>${r.name}</strong><small>${r.id}${r.detail?' · '+r.detail:''}</small></td>
    <td>${r.state||r.secondary}</td><td>${pill(r.primary,statusColor(r.primary))}</td>
    <td class="actions">${actionBtn('toggle-startup',r,r.primary==='Disabled'?'Enable':'Disable')}
      ${r.secondary==='User'?actionBtn('remove-startup',r,r.state==='Override'?'Reset':'Remove','','plain'):''}</td>
    </tr>`);
  return tableView(cols,rows,list.length,'No matching startup applications');
}
function appPicker() {
  showDialog('Add a startup application',html`<p class="muted help">Choose an installed application to launch when you sign in. You can review its command before saving.</p>
    <label class="search">${icon('search',16)}<input id="app-query" type="search" placeholder="Search installed apps" aria-label="Search installed apps"></label>
    <div class="picker" id="app-list"></div>`,'apps');
  $('#app-query').focus();
  load('apps',true);
}
function updateAppList(){
  const target=$('#app-list');
  if(!target) return;
  if(busy.apps) {render(target,spinning('Reading launchers…'));return}
  if(problems.apps) {render(target,note(problems.apps,'danger'));return}
  const list=(db.apps?.rows||[]).filter(r=>matchText(r,$('#app-query').value));
  render(target,list.length?list.map(r=>html`<button class="pick" data-cmd="add-startup" data-value="${r.id}">
    ${icon('box',18)}<span><strong>${r.name}</strong><small>${r.id}</small></span>${icon('plus')}</button>`):
    empty('No available applications','Already configured applications are excluded.'));
}
function packageTable(list) {
  const installed=packageTab==='packages';
  const cols=[sortHead('Package','name'),sortHead(installed?'Version':'Available','primary'),sortHead(installed?'Format':'Architecture','secondary')];
  if(installed) cols.push(sortHead('Size','bytes','number'),html`<th></th>`);
  return tableView(cols,sortedPage(list,installed?'bytes':'name',installed).map(r=>html`<tr>
    <td class="flexible"><strong>${r.name}</strong><small>${r.detail||r.state}</small></td><td class="version">${r.primary||'—'}</td>
    <td>${r.secondary}</td>${installed?html`<td class="number">${r.bytes?bytes(r.bytes):'—'}</td>
      <td class="actions">${r.locked?privateLocked():actionBtn('uninstall',r,'Uninstall','','danger-outline')}</td>`:''}
    </tr>`),list.length,installed?'No installed packages match':viewState.query?'No updates match':'No APT updates in the local index');
}
function sourcesTable(list) {
  const cols=[sortHead('Repository','name'),sortHead('Suites','state'),sortHead('Status','primary'),html`<th></th>`];
  return tableView(cols,sortedPage(list,'name',false).map(r=>html`<tr>
    <td class="flexible"><strong>${r.name}</strong><small>${r.secondary}</small></td>
    <td class="version">${r.state}<small>${r.detail}</small></td>
    <td>${pill(r.primary,statusColor(r.primary))}</td>
    <td class="actions">${r.locked?privateLocked('Managed by the system'):actionBtn('source-toggle',r,r.primary==='Enabled'?'Disable':'Enable')}</td>
    </tr>`),list.length,'No matching software sources');
}
function logTable(list) {
  return tableView([html`<th>Local time</th><th>Source</th><th>Message</th>`],
    sortedPage(list,'').map(r=>html`<tr><td class="log-time">${r.primary.slice(11,19)}<small>${r.primary.slice(0,10)}</small></td>
      <td class="log-unit">${r.secondary}</td><td class="log-msg">${r.name}</td></tr>`),list.length,'No matching events','logs');
}

function chosenRows() {return (db[keyFor()]?.rows||[]).filter(r=>selected.has(r.id))}
function selectionTools() {
  const rows=chosenRows(), disabled=!rows.length || changing;
  const action=(label,iconName,cls='')=>html`<button class="btn ${cls}" data-cmd="cleanup" data-value="${label}" ${disabled?'disabled':''}>${icon(iconName,15)}${label}</button>`;
  render($('#selection-tools'),html`${selected.size?button('clear-selection','Clear','','plain'):''}
    ${cleanerTab==='Trash'?[action('Restore','restore'),action('Delete','trash','danger')]:action('Move to Trash','trash','primary')}`);
  if($('#chosen')) put('#chosen',num(rows.length)+' selected · '+bytes(rows.reduce((total,r)=>total+r.bytes,0)));
}
function cleanTable(list) {
  if(cleanerTab==='System') return html`<div class="system-tasks">${list.map(r=>html`<section>
      <div><h2>${r.name}</h2><b>${r.bytes?bytes(r.bytes)+' · ':''}${r.primary||'Unavailable'}</b><p class="help">${r.detail}</p></div>
      ${r.locked?pill('Unavailable'):actionBtn('system-cleanup',r,'Review','clean')}</section>`)}
      <div class="help muted">These operations apply to every user. HostScope will ask you to confirm before administrator authorization.</div></div>`;
  const rows=sortedPage(list,'bytes');
  choices.visible=rows;
  const all=rows.length&&rows.every(r=>selected.has(r.id));
  const cols=[html`<th class="checkbox"><input type="checkbox" id="select-page" aria-label="Select this page" ${all?'checked':''}></th>`,
    sortHead('Item','name'),sortHead('Category','primary'),sortHead('Size','bytes','number')];
  return tableView(cols,rows.map(r=>html`<tr class="${selected.has(r.id)?'selected':''}">
    <td class="checkbox"><input type="checkbox" aria-label="Select ${r.name}" data-pick="${r.id}" ${selected.has(r.id)?'checked':''}></td>
    <td class="flexible"><strong>${r.name}</strong><small>${r.detail||r.id}</small></td>
    <td class="nowrap">${r.primary}</td><td class="number">${bytes(r.bytes)}</td></tr>`),list.length,cleanerTab==='Trash'?'No matching items in your home Trash':'No cleanup items match');
}
function updateManager() {
  if(!$('#result')) return;
  const key=keyFor(), data=db[key];
  render($('#notices'),'');render($('#meta'),'');render($('#selection-tools'),'');
  if(busy[key]) { updateList(spinning(page==='cleaner'?'Scanning local files…':'Loading '+key+'…'));return; }
  if(problems[key]) {
    updateList(empty('Could not load this view',problems[key],'alert',button(key==='finder'?'find':'refresh','Try again','reload')));return;
  }
  if(!data) {
    if(page==='finder')updateList(empty('Search your home folder','Search for part of a filename or choose a size or date filter. Hidden entries, symlinks and other filesystems are skipped.','folder'));
    else if(page==='cleaner') updateList(empty('Review before you clean','Scan local cache folders and application logs older than seven days. Nothing is selected automatically.','clean',button('refresh','Scan now','search','primary')));
    else updateList(spinning());
    return;
  }
  const {filter,state,query}=viewState;
  const list=data.rows.filter(r=>{
    if(!matchText(r,query)) return false;
    if(filter && (page==='services'||page==='packages'?r.secondary:r.primary)!==filter) return false;
    if(state==='inactive') return ['unloaded','inactive'].includes(r.primary);
    if(state && r.state!==state && r.primary!==state) return false;
    return true;
  });
  const extra=key==='boot'?'Times can overlap. Unit activation duration alone does not establish how much it delayed boot.':
    key==='cache'?'Cache and thumbnails can be rebuilt. Close affected apps first. Links are skipped. Space is reclaimed only after deletion from Trash.':
    key==='trash'?'Home Trash only. Restore keeps existing files. Deleting a selection is permanent.':
    key==='startup'?'A configured entry may still be limited by its desktop environment or login conditions.':'';
  render($('#notices'),[note(data.notice),key==='boot' && data.detail?html`<section class="panel boot-info"><h3>${icon('time')}Last startup</h3><p>${data.detail}</p></section>`:'',note(extra)]);
  if (key==='cache' || key==='trash'){
    const scan=$('[data-cmd="refresh"]');
    if (scan){render(scan,html`${icon('reload',16)}Scan again`);scan.classList.remove('primary');scan.title='Scan again';scan.setAttribute('aria-label','Scan again')}
  }
  let detail='';
  if(key==='services') detail=num(list.filter(r=>r.primary==='active').length)+' active · '+num(list.filter(r=>r.primary==='failed').length)+' failed';
  if(key==='packages') detail='Sizes are estimates · Protected items are locked';
  if(key==='sources') detail='Protected sources are read-only';
  if(key==='finder')detail=bytes(list.reduce((n,row)=>n+row.bytes,0))+' in matched files';
  if(key==='boot')detail='Measured by systemd-analyze';
  if(key==='journal') detail='Current boot · 250 latest entries per filter';
  if(key==='cache'||key==='trash') detail=html`<b id="chosen" class="mint"></b>`;
  if(key!=='maintenance') render($('#meta'),html`<span>${num(list.length)} of ${num(data.rows.length)} ${page==='cleaner'?'items':key==='journal'?'entries':key==='startup'?'entries':key==='boot'?'units':key==='finder'?'files':key}
    ${page==='cleaner'?' · '+bytes(list.reduce((total,r)=>total+r.bytes,0)):''}</span>${detail}`);
  const fn={services:serviceTable,startup:startupTab==='boot'?bootTable:startupTable,finder:finderTable,cleaner:cleanTable,packages:packageTable,sources:sourcesTable,journal:logTable}[page];
  updateList(fn(list));
  if(page==='cleaner') selectionTools();
}
function storagePage() {
  return html`<div class="toolbar"><h2>Local filesystems</h2>${button('refresh','Refresh','reload')}</div>
    <div class="volumes" id="volumes"></div>
    <section class="panel drive-panel"><div class="panel-title"><h2>Physical drives</h2><span class="muted">Current throughput</span></div>
      <div id="drive-rates"></div></section>
    <div class="toolbar storage-tools"><h2>Space analyzer</h2>
      <div class="tools">${button('home-folder','Home','folder')}${button('rescan','Calculate sizes','search','primary')}</div></div>
    <div id="folder-filter">${searchBox('Filter this folder')}</div>
    <div id="analyzer-meta"></div><div id="analyzer" class="panel table-panel"></div>`;
}
function driveRates(){
  if(!current) return;
  render($('#drive-rates'),current.drives.length?current.drives.map(d=>html`<div class="drive">
    <strong>${icon('drive')}${d.name}</strong><span>Read <b class="gold">${speed(d.incoming)}</b></span>
    <span>Write <b class="rose">${speed(d.outgoing)}</b></span></div>`):empty('No supported block devices detected','','drive'));
}
function updateStorage() {
  if(!$('#volumes'))return;
  render($('#volumes'),busy.volumes?spinning('Checking volumes…'):problems.volumes?note(problems.volumes,'danger'):
    db.volumes?.rows.map(r=>{
      const n=diskPercent(r.bytes,r.free),reserve=Math.max(0,r.total-r.bytes-r.free);
      return html`<section class="panel volume"><div class="panel-title"><h3 title="${r.name}">${icon('drive')}${r.name==='/'?'Root · /':r.name.split('/').pop()}</h3>
        <strong class="${n>=90?'rose':n>=80?'gold':'mint'}">${n}%</strong></div>
        <small title="${r.name}">${r.primary} · ${r.secondary}</small>${meter(n,n>=90?'rose':n>=80?'gold':'mint')}
        <span>${bytes(r.free)} available · ${bytes(r.total)} total</span>
        <small class="reserve">${bytes(r.bytes)} used${reserve?' · '+bytes(reserve)+' reserved':''}</small></section>`;
    }));
  driveRates();
  render($('#analyzer-meta'),'');
  const el=$('#analyzer'), measured=db.analyze?.title===folder;
  const data=measured?db.analyze:db.browse;
  const calc=$('[data-cmd="rescan"]');
  calc.disabled=!!busy.analyze||!!busy.browse||!data;
  const label=busy.analyze?'Calculating…':measured?'Recalculate':'Calculate sizes';
  render(calc,html`${icon(busy.analyze?'time':'search',15)}${label}`);
  calc.title=busy.analyze?'Scanning '+measuring:label;calc.setAttribute('aria-label',label);
  if(busy.browse||!data&&!problems.browse){render(el,spinning('Listing this folder…'));return}
  if(problems.browse){render(el,empty('Folder unavailable',problems.browse,'alert',button('home-folder','Browse home','folder')));return}
  const path=data.title, home=data.check, total=Number(data.detail)||0;
  const trail=[{name:'Home',path:home}];
  for(const name of path.substring(home.length).split('/').filter(Boolean)) trail.push({name,path:trail.at(-1).path+'/'+name});
  const message=busy.analyze?'Calculating sizes for '+measuring+'. You can continue browsing.':problems.analyze||data.notice;
  render($('#analyzer-meta'),html`${note(message)}<div class="meta-row">
      <div class="breadcrumbs">${trail.map((r,i)=>html`${i?icon('right',13):''}<button class="text-link" data-cmd="folder" data-value="${r.path}">${r.name}</button>`)}</div>
      <b>${measured?bytes(total)+' · ':''}${num(data.rows.length)} items</b></div>`);
  const matches=data.rows.filter(r=>r.name.toLowerCase().includes(viewState.query.toLowerCase()));
  const list=sortedPage(matches,measured?'bytes':'');
  render(el,tableView([sortHead('Name','name'),sortHead('Size','bytes','number'),html`<th>${measured?'Share':'Type'}</th>`],
    list.map(r=>html`<tr><td class="flexible">${r.primary==='Folder'?button('folder',r.name,'folder','folder-btn',r.name,r.id):
      html`<span class="file">${icon('file',15)}${r.name}</span>`}</td><td class="number">${measured||r.primary==='File'?bytes(r.bytes):'—'}</td>
      <td class="bar-cell">${measured?meter(pct(r.bytes,total),r.primary==='Folder'?'mint':'blue'):r.primary}</td></tr>`),matches.length,viewState.query?'No matches':'This folder is empty'));
}
async function applyChange(op,params,refresh) {
  if(changing)return;
  changing=true;
  document.body.classList.add('changing');
  const originalPage=page;
  try{
    const result=await request(op,params);
    if(result.kind==='done'){
      recordAction(result.notice);
      if(dialog.open)closeDialog();
      if(refresh) {
        if(originalPage===page)load(refresh,true);
        else delete db[refresh];
      }
      if(op==='cleanup') {selected.clear();delete db.trash;delete db.cache}
      if(op==='uninstall') delete db.updates;
      if(op==='startup-change') delete db.apps;
    }
    toast(result.notice);
  }catch(e){
    if(dialog.open) {
      const box=$('.dialog-body',dialog);
      let feedback=$('.action-error',box);
      if(!feedback){feedback=document.createElement('div');feedback.className='action-error';box.append(feedback)}
      render(feedback,note(e.message,'danger'));
      feedback.scrollIntoView({block:'nearest'});
    } else toast(e.message,true);
    if(refresh && originalPage===page)load(refresh,true);
  }finally{changing=false;document.body.classList.remove('changing')}
}
function handleManagement(cmd,value) {
  const row=['unit','toggle-startup','remove-startup','uninstall','source-toggle','system-cleanup'].includes(cmd)?which(db[keyFor()]?.rows,value):null;
  const modify=(action)=>applyChange('startup-change',{target:row.id,action},'startup');
  switch(cmd) {
    case 'unit':openUnit(row);break;
    case 'boot-logs':journalScope=bootScope;journalUnit=value;severity='all';navigate('journal');break;
    case 'boot-unit':navigate('services');viewState.filter=bootScope;viewState.query=value;renderPage();break;
    case 'find':runFinder();break;
    case 'preset':{
      $('#filename').value='';
      $('[data-select="size"]').value=value==='recent'?'0':value;
      $('[data-select="mtime"]').value=value==='recent'?'7':'0';
      runFinder();break;
    }
    case 'open-folder':request('open-folder',{target:value}).then(r=>toast(r.notice)).catch(e=>toast(e.message,true));break;
    case 'inspect-folder':folder=value;navigate('storage');break;
    case 'unit-change':{
      const r=choices.unit;
      applyChange('service',{target:r.id,scope:r.secondary,action:value},'services');break;
    }
    case 'unit-logs':
      journalScope=choices.unit.secondary;journalUnit=choices.unit.id;severity='all';closeDialog();navigate('journal');break;
    case 'all-logs':journalUnit='';navigate('journal');break;
    case 'add-app':appPicker();break;
    case 'add-startup':applyChange('startup-change',{target:value,action:'Add'},'startup');break;
    case 'toggle-startup':if(row)modify(row.primary==='Disabled'?'Enable':'Disable');break;
    case 'remove-startup':if(row)modify('Remove');break;
    case 'uninstall':if(row)applyChange('uninstall',{scope:row.secondary,target:row.id},'packages');break;
    case 'source-toggle':if(row)applyChange('source-change',{target:row.id,action:row.primary==='Enabled'?'Disable':'Enable'},'sources');break;
    case 'open-sources':case 'open-trash':applyChange('open',{target:cmd==='open-sources'?'sources':'trash'});break;
    case 'clear-selection':selected.clear();updateManager();break;
    case 'cleanup':applyChange('cleanup',{scope:cleanerTab,action:value,items:[...selected]},keyFor());break;
    case 'system-cleanup':if(row)applyChange('system-cleanup',{target:row.id},'maintenance');break;
    case 'rescan':load('analyze');break;
    case 'folder':case 'home-folder':
      folder=cmd==='folder'?value:cmd==='home-folder'?'':folder;
      clearFilters();$('#search').value='';load('browse',true);break;
  }
}

function bootTable(list) {
  const max=Math.max(1,...list.map(row=>row.bytes));
  const cols=[sortHead('Unit','name'),sortHead('Duration','bytes','number'),html`<th>Relative time</th><th></th>`];
  const rows=sortedPage(list,'bytes').map(r=>html`<tr>
    <td class="flexible">${r.state==='service'?button('boot-unit',r.name,'services','folder-btn','Find this service',r.name):r.name}</td>
    <td class="number">${r.primary}</td><td class="bar-cell">${meter(100*r.bytes/max,'blue')}</td>
    <td class="actions">${r.state==='service'?button('boot-logs','Journal','logs','small','View logs for '+r.name,r.name):''}</td></tr>`);
  return tableView(cols,rows,list.length,'No matching boot timings');
}
function finderForm() {
  return html`<div class="toolbar">
    <label class="search">${icon('search',16)}<input id="filename" type="search" maxlength="240" value="${finder.target}" placeholder="Filename contains…" aria-label="Filename contains"></label>
    <div class="tools">${select('size','Minimum size',[['0','Any size'],['10','Over 10 MiB'],['100','Over 100 MiB'],['500','Over 500 MiB'],['1024','Over 1 GiB'],['4096','Over 4 GiB']],finder.scope)}
    ${select('mtime','Last modified',[['0','Any time'],['1','Last 24 hours'],['7','Last 7 days'],['30','Last 30 days']],finder.action)}
    ${button('find','Search','search','primary')}</div></div>
    <div class="tools preset-row"><span class="muted">Quick searches</span>${button('preset','Over 100 MiB','','small','','100')}
      ${button('preset','Over 1 GiB','','small','','1024')}${button('preset','Last 7 days','','small','','recent')}</div>`;
}
function runFinder() {
  if(busy.finder){toast('The file search is still running.');return}
  finder={target:$('#filename').value.trim(),scope:$('[data-select="size"]').value,action:$('[data-select="mtime"]').value};
  if(finder.scope==='0' && finder.action==='0' && finder.target.length<2){
    toast('Enter at least two characters or select a filter.',true);$('#filename').focus();return;
  }
  clearFilters('bytes');load('finder');
}
function finderTable(list) {
  const cols=[sortHead('File','name'),sortHead('Modified','total'),sortHead('Size','bytes','number'),html`<th></th>`];
  return tableView(cols,sortedPage(list,'bytes').map(r=>html`<tr>
    <td class="flexible"><strong>${r.name}</strong><small>${r.primary}</small></td>
    <td class="nowrap">${r.total?new Date(r.total*1000).toLocaleDateString('en-GB'):'—'}</td>
    <td class="number">${bytes(r.bytes)}</td><td class="actions">
      ${button('inspect-folder','','drive','plain','Analyze containing folder',r.primary)}
      ${button('open-folder','','folder','plain','Open containing folder',r.primary)}</td>
    </tr>`),list.length,'No matching files');
}
