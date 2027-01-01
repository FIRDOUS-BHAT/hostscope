const ranges=[[60,'1 min'],[300,'5 min'],[900,'15 min']];
const chartTabs=[['usage','CPU & RAM'],['network','Network'],['io','Disk I/O'],['load','Load']];
const processStates={R:'Running',S:'Sleeping',D:'Waiting',T:'Stopped',t:'Tracing',Z:'Zombie',I:'Idle',X:'Exited'};
function pageLink(name,label,cls='text-link') {
  return html`<button class="${cls}" data-page="${name}">${label}${icon('arrow',15)}</button>`;
}
function ring(label,value,detail,color,symbol,to,hint='') {
  return html`<button class="panel gauge ${color}" data-page="${to}" title="${hint||'Inspect '+label}">
    <span class="gauge-top"><span>${label}</span>${icon('outgoing',14)}</span>
    <span class="gauge-body"><b>${value==null?'—':value+'%'}</b><span class="dial">
      <svg viewBox="0 0 48 48" width="50" height="50" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="none" stroke="var(--track)" stroke-width="4"/>
        <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"
          transform="rotate(-90 24 24)" stroke-dasharray="${(value||0)*1.25664} 126"/>
      </svg>${icon(symbol,19)}</span></span>
    <span class="gauge-foot">${detail}</span></button>`;
}
function gauges(d) {
  const root=d.disk_total?diskPercent(d.disk,d.disk_free):null;
  const reserve=Math.max(0,d.disk_total-d.disk-d.disk_free);
  const diskHint=kib(d.disk)+' used · '+kib(d.disk_free)+' available'+(reserve?' · '+kib(reserve)+' reserved':'');
  return [
    ring('CPU',d.cpu,d.cores.length+' logical cores','mint','cpu','resources'),
    ring('Memory',pct(d.memory,d.memory_total),kib(d.memory)+' / '+kib(d.memory_total),'purple','memory','resources'),
    ring('Root disk',root,kib(d.disk_free)+' available',root>=prefs.disk?'rose':'gold','drive','storage',diskHint),
    ring('Swap',d.swap_total?pct(d.swap,d.swap_total):null,d.swap_total?kib(d.swap)+' / '+kib(d.swap_total):'No swap configured','blue','swap','resources')
  ];
}
function information(title,value,symbol='',color='') {
  return html`<div class="pair"><span>${symbol?icon(symbol,16):''}${title}</span><strong class="${color}">${value||'—'}</strong></div>`;
}
function overview() {
  return html`<div class="dashboard">
    <div id="gauges" class="gauges"></div>
    <section class="panel history">
      <div class="panel-title"><h2>Activity</h2><div class="tools">${segment('range',ranges,prefs.range)}${zoomButton(chartMode)}</div></div>
      <div class="chart-tabs">${chartTabs.map(([k,v])=>html`<button data-cmd="chart" data-value="${k}" aria-pressed="${k===chartMode?'true':'false'}">${v}</button>`)}</div>
      <div id="overview-plot">${plot(chartMode)}</div>
    </section>
    <section class="panel transfer">
      ${[['network','Network','network'],['io','Disk I/O','drive']].map(([key,title,symbol])=>html`<div class="transfer-group">
        <div class="panel-title"><h3>${icon(symbol,17)}${title}</h3>${plot(key,true)}</div>
        <div class="transfer-figures">${plots[key].map(([name,id,color],i)=>html`<div>
          <span class="${color}">${icon(i?'outgoing':'incoming',15)}${name}</span>
          <strong id="rate-${id}">—</strong></div>`)}</div>
      </div>`)}
    </section>
    <section class="panel top-tasks">
      <div class="panel-title"><h2>Top processes</h2>${pageLink('processes','View all')}</div>
      <table class="mini"><thead><tr><th>Process</th><th class="number">PID</th><th class="number">CPU</th><th class="number">Memory</th></tr></thead><tbody id="top-list"></tbody></table>
    </section>
    <section class="panel device-overview">
      <div class="panel-title"><h2>System</h2>${pageLink('hardware','Details')}</div>
      <div id="machine-summary"></div>
    </section>
  </div>`;
}
function taskName(r) {
  return html`<button class="task" data-cmd="process-detail" data-value="${r.pid}:${r.started}" title="Inspect ${r.name} (PID ${r.pid})">
    <span class="state-light ${r.state==='R'?'running':r.state==='Z'?'zombie':''}"></span><strong>${r.name}</strong></button>`;
}
function updateOverview(d) {
  render($('#gauges'),gauges(d));
  for (const i of ['rx','tx','read','written']) put('#rate-'+i,speed(d[i]));
  const rows=d.processes.slice().sort((a,b)=>b.cpu-a.cpu||b.rss-a.rss).slice(0,5);
  render($('#top-list'),rows.map(r=>html`<tr><td>${taskName(r)}</td><td class="number muted">${r.pid}</td>
      <td class="number mint">${r.cpu}%</td><td class="number">${kib(r.rss,0)}</td></tr>`));
  const battery=resource('Battery'), os=resource('System'), temp=cpuTemp();
  render($('#machine-summary'),html`
    <div class="machine-name">${os?.state || resource('Processor')?.name || 'Linux workstation'}</div>
    ${information('Uptime',duration(d.uptime),'time')}
    ${information('Load avg.',d.load,'pulse')}
    ${information('Processes',num(d.processes.length),'processes')}
    ${temp!==null?information('CPU temp.',tempText(temp),'temp',temp>=prefs.temperature?'rose':''):''}
    ${battery?information('Battery',battery.bytes+'% · '+battery.secondary,'battery'):''}`);
}
function chartPanel(key,title,controls='') {
  return html`<section class="panel big-plot"><div class="panel-title"><h2>${title}</h2><div class="tools">${controls}${zoomButton(key)}</div></div>${plot(key)}</section>`;
}
function resourcePage() {
  const links=current?.links.map(i=>i.name)||[], drives=current?.drives.map(i=>i.name)||[];
  if(!links.includes(linkFilter)) linkFilter='';
  if(!drives.includes(diskFilter)) diskFilter='';
  return html`<div class="toolbar"><div class="muted">Hover over a chart for exact readings</div>${segment('range',ranges,prefs.range)}</div>
    <div class="two">
      ${chartPanel('usage','Processor & memory')}
      ${chartPanel('load','Load average')}
      <section class="panel wide"><div class="panel-title"><h2>Logical cores</h2><span id="core-summary" class="muted"></span></div><div id="cores" class="cores"></div></section>
      ${chartPanel('network','Network',select('link','Network interface',[['','All physical'],...links],linkFilter))}
      ${chartPanel('io','Disk I/O',select('drive','Block device',[['','All drives'],...drives],diskFilter))}
      ${chartPanel('pressure','Resource stalls')}
      <section class="panel"><div class="panel-title"><h2>Memory allocation</h2>${button('expand','Disk & swap history','expand','plain','','capacity')}</div><div id="ram-bars"></div>
        <p class="muted help">Stalls show the share of the last 10 seconds when at least one task was waiting for CPU, memory, or I/O.</p></section>
      <section class="panel wide"><div class="panel-title"><h2>Network interfaces</h2><span class="muted">Totals since link creation</span></div><div id="links"></div></section>
    </div>`;
}
function allocation(label,used,total,color) {
  return html`<div class="allocation">${information(label,total?kib(used)+' / '+kib(total):'Disabled')}${meter(pct(used,total),color)}</div>`;
}
function updateResources(d) {
  put('#core-summary',d.cores.length+' cores · '+d.cpu+'% total');
  render($('#cores'),d.cores.map((n,i)=>html`<button data-cmd="expand" data-value="core-${i}" title="Show history for CPU ${i}"><span>CPU ${i}<strong>${n}%</strong></span>${meter(n,n>=90?'rose':n>=70?'gold':'mint')}</button>`));
  render($('#ram-bars'),[allocation('Physical',d.memory,d.memory_total,'purple'),allocation('Swap',d.swap,d.swap_total,'blue')]);
  const byName=new Map(sensors('Network').map(e=>[e.id,e]));
  const list=d.links.slice().sort((a,b)=>Number(byName.get(a.name)?.state==='Virtual')-Number(byName.get(b.name)?.state==='Virtual')||
    b.incoming+b.outgoing-a.incoming-a.outgoing);
  render($('#links'),list.length?html`<div class="table-wrap"><table><thead><tr>
    <th>Interface</th><th>Status</th><th class="number">Down</th><th class="number">Up</th><th class="number">Received</th><th class="number">Sent</th>
    </tr></thead><tbody>${list.map(r=>{
    const item=byName.get(r.name);
    return html`<tr><td><strong>${r.name}</strong><small>${item?.state || ''} ${item?.bytes?' · '+item.bytes+' Mbps':''}</small></td>
      <td>${item?pill(item.secondary,statusColor(item.secondary)):'—'}</td>
      <td class="number blue">${speed(r.incoming)}</td><td class="number mint">${speed(r.outgoing)}</td>
      <td class="number">${bytes(r.received)}</td><td class="number">${bytes(r.sent)}</td></tr>`;
  })}</tbody></table></div>`:empty('No network interfaces','Loopback traffic is excluded.','network'));
}
function hardwarePage() {
  return html`<div class="toolbar"><span id="sensor-time" class="muted"></span>${button('refresh','Refresh','reload')}</div>
    <div id="sensor-notice"></div>
    <div class="two">
      <div id="machine" class="panel"></div>
      ${chartPanel('thermal','CPU temperature')}
      <div id="thermal" class="panel"></div>
      <div class="stack" id="power"></div>
    </div>`;
}
function updateHardware() {
  const cpu=resource('Processor'), os=resource('System');
  put('#sensor-time',lastSensorTime?'Last sensor reading at '+formatTime(lastSensorTime):'Reading available sensors…');
  render($('#sensor-notice'),note(problems.hardware,'danger'));
  render($('#machine'),html`<h2>Device information</h2>
    <div class="model">${cpu?.name||'Linux processor'}</div>
    ${information('Model',os?.state)}
    ${information('Operating system',os?.name)}
    ${information('Kernel',os?.detail)}
    ${information('Desktop',os?.secondary)}
    ${information('CPU policy',cpu?.secondary)}
    ${cpu?.bytes?information('Core 0 frequency',(cpu.bytes/1e6).toFixed(2)+' GHz'):''}`);
  const temps=sensors('Temperature'), fans=sensors('Fan');
  render($('#thermal'),html`<div class="panel-title"><h2>Temperatures</h2>${icon('temp',19)}</div>
    ${temps.map(r=>html`<div class="sensor"><div><strong>${r.state} · ${r.name}</strong><small>${r.secondary}${r.total?' · Critical at '+tempText(r.total/1000):''}</small></div>
      <b class="${r.bytes>=(r.total||90000)?'rose':'mint'}">${(r.bytes/1000).toFixed(1)} °C</b></div>`)}
    ${!temps.length?empty('No readings','No supported temperature sensors are exposed by the kernel.','temp'):''}
    ${fans.length?html`<h3 class="separated">Fan speed</h3>${fans.map(f=>information(f.name.replaceAll('_',' '),num(f.bytes)+' rpm','fan'))}`:''}`);
  const graphics=sensors('Graphics'), batteries=sensors('Battery');
  render($('#power'),html`${batteries.map(r=>html`<section class="panel"><div class="panel-title"><h2>Battery · ${r.name}</h2>${icon('battery',20)}</div>
      <div class="big-value">${r.bytes}% <small>${r.secondary}</small></div>${meter(r.bytes,'mint')}
      ${r.detail?information('Full vs. design capacity',r.detail):''}
      ${r.total?information('Current power',(r.total/1e6).toFixed(1)+' W'):''}
      ${r.state&&r.state!=='0'?information('Charge cycles',r.state):''}</section>`)}
    <section class="panel"><h2>Graphics</h2>
      ${graphics.map(r=>html`<div class="gpu">${information(r.name,r.secondary||'Detected')}
        ${r.state?information('GPU use',r.state+'%'):' ' }
        ${r.total?allocation('Video memory',r.bytes/1024,r.total/1024,'purple'):''}</div>`)}
      ${!graphics.length?empty('No graphics readings','The driver has not exposed device counters.','hardware'):''}
      <p class="help muted">Availability depends on the driver. Sleeping graphics devices are left idle.</p>
    </section>`);
}

function searchBox(hint) {
  return html`<label class="search">${icon('search',16)}<input type="search" id="search" placeholder="${hint}"
    aria-label="${hint}" value="${viewState.query}" autocomplete="off" spellcheck="false"></label>`;
}
let processMode='list', exactName='';
const collapsedTasks=new Set();
function processPage() {
  return html`<div class="toolbar"><div class="tools grow">${searchBox('Find a process or PID')}
      ${select('filter','Process owner',[['','All owners'],['mine','My processes'],['root','Root'],['other','Other users']],viewState.filter)}
      ${select('state','Process state',[['','All states'],['R','Running'],['S','Sleeping'],['T','Stopped'],['D','Waiting'],['Z','Zombie'],['I','Idle']],viewState.state)}
    </div></div>
    <div class="toolbar process-tools">
      ${segment('process-mode',[['list','Processes'],['group','By name'],['tree','Process tree']],processMode)}
      <span id="process-extra" class="muted"></span>
    </div>
    <div id="process-info" class="meta-row"></div>
    <div class="panel table-panel" id="result"></div>`;
}
const batchSize=50;
function sortedPage(list, fallback, descending=true) {
  const key=viewState.sort||fallback;
  const direction=(viewState.sort?viewState.desc:descending)?-1:1;
  const result=list.slice();
  if (key) result.sort((a,b)=>{
    const x=a[key]??'',y=b[key]??'';
    const cmp=typeof x==='number'?x-y:String(x).localeCompare(String(y));
    return cmp*direction || (a.pid||0)-(b.pid||0);
  });
  viewState.offset=Math.min(viewState.offset,Math.max(0,Math.floor((list.length-1)/batchSize)*batchSize));
  return result.slice(viewState.offset,viewState.offset+batchSize);
}
function sortHead(title,key,cls='') {
  const active=key===viewState.sort;
  return html`<th class="${cls}" aria-sort="${active?viewState.desc?'descending':'ascending':'none'}"><button class="column-sort ${active?'active':''}" data-cmd="sort" data-value="${key}">${title}${active?icon(viewState.desc?'down':'up',13):''}</button></th>`;
}
function tableView(headers,rows,count,emptyMessage='No matches',cls='') {
  const start=viewState.offset;
  if (!count) return empty(emptyMessage,viewState.query||viewState.filter||viewState.state?'Try another search or filter.':'','search');
  return html`<div class="table-wrap"><table class="${cls}"><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table></div>
    ${count>batchSize?html`<div class="pager">
      <span>${num(start+1)}–${num(Math.min(count,start+batchSize))} of ${num(count)}</span>
      <div class="tools"><button class="btn" data-cmd="prev" ${start?'':'disabled'}>${icon('left',14)}Previous</button>
      <button class="btn" data-cmd="next" ${start+batchSize>=count?'disabled':''}>Next${icon('right',14)}</button></div>
    </div>`:''}`;
}
function updateList(markup) {
  const el=$('#result');
  if(!el) return;
  const old=$('.table-wrap',el)?.scrollLeft||0;
  const focus=el.contains(document.activeElement)?document.activeElement:null;
  render(el,markup);
  if(old && $('.table-wrap',el)) $('.table-wrap',el).scrollLeft=old;
  if(focus?.dataset.cmd) {
    const target=$$('[data-cmd]',el).find(b=>b.dataset.cmd===focus.dataset.cmd && b.dataset.value===focus.dataset.value);
    target?.focus({preventScroll:true});
  }
}
function owner(p) { return p.uid===current.uid?'You':p.uid===0?'root':p.uid===4294967295?'—':'UID '+p.uid; }
function processKey(p) { return p.pid+':'+p.started; }
function findProcess(key) { return current?.processes.find(p=>processKey(p)===key); }
function updateProcesses() {
  const d=current;
  const {query,filter,state}=viewState;
  if (!$('#result')) return;
  const list=d.processes.filter(p=>
    (!exactName || p.name===exactName) &&
    (!query || p.name.toLowerCase().includes(query.toLowerCase()) || String(p.pid).includes(query)) &&
    (!filter || (filter==='mine'?p.uid===d.uid:filter==='root'?p.uid===0:p.uid!==0 && p.uid!==d.uid)) &&
    (!state || p.state===state));
  if(processMode==='group'){updateGroups(list);return}
  render($('#process-extra'),processMode==='tree'?
    html`${button('fold-all','Collapse all','minus','plain')}${button('unfold','Expand all','plus','plain')}`:
    exactName?button('clear-name','All process names','close','plain'):'');
  const visible=processMode==='tree'?taskTree(list):list;
  let rows;
  if(processMode==='tree'){
    viewState.offset=Math.min(viewState.offset,Math.max(0,Math.floor((visible.length-1)/batchSize)*batchSize));
    rows=visible.slice(viewState.offset,viewState.offset+batchSize);
  } else rows=sortedPage(list,'cpu');
  render($('#process-info'),html`<span><strong>${num(list.length)}</strong> of ${num(d.processes.length)} processes</span>
    <span>${num(list.reduce((n,p)=>n+p.threads,0))} threads · CPU per logical core</span>`);
  const headers=[sortHead('Process','name'),sortHead('PID','pid','number'),sortHead('Owner','uid'),
    sortHead('State','state'),sortHead('CPU','cpu','number'),sortHead('Memory','rss','number'),html`<th></th>`];
  updateList(tableView(headers,rows.map(p=>html`<tr>
    <td>${processMode==='tree'?treeName(p):taskName(p)}</td><td class="number muted">${p.pid}</td><td>${owner(p)}</td>
    <td>${pill(processStates[p.state]||p.state,p.state==='R'?'good':p.state==='Z'?'bad':'neutral')}</td>
    <td class="number"><strong class="${p.cpu>=90?'gold':p.cpu?'mint':''}">${p.cpu}%</strong></td>
    <td class="number">${kib(p.rss)}</td>
    <td class="actions">${button('process-detail','','more','plain','Inspect process '+p.pid,processKey(p))}</td>
    </tr>`),visible.length,'No processes match','processes'));
}
function openProcess(key) {
  const p=findProcess(key);
  if (!p) {toast('That process is no longer running.');return}
  activeProcess=key;
  showDialog(p.name,html`<div id="process-detail"></div><div id="process-controls"></div>`,'process');
  updateProcessDialog();
}
function updateProcessDialog() {
  const p=findProcess(activeProcess);
  if (!p) {
    render($('#process-detail'),note('This process has exited. The controls have been disabled.'));
    render($('#process-controls'),'');return;
  }
  const parent=current.processes.find(r=>r.pid===p.parent);
  render($('#process-detail'),html`<div class="meta-row"><strong>PID ${p.pid} · ${owner(p)}</strong>${pill(processStates[p.state]||p.state)}</div>
    <div class="detail-grid"><div>CPU<b>${p.cpu}%</b></div><div>Resident memory<b>${kib(p.rss)}</b></div><div>Threads<b>${num(p.threads)}</b></div></div>
    ${information('Parent',parent?button('process-detail',parent.name+' · '+parent.pid,'up','small plain','Inspect parent process',processKey(parent)):String(p.parent))}
    ${information('Direct children',String(current.processes.filter(row=>row.parent===p.pid).length))}
    ${information('Running for',duration(Math.max(0,current.uptime-p.started/current.ticks)))}
    ${information('Virtual memory',kib(p.virtual_kib))}
    ${information('Nice value',String(p.nice))}`);
  const disabled=p.pid<2||p.uid!==current.uid||p.state==='Z'||current.uid===0;
  const control=$('#process-controls');
  if(control.dataset.state===String(disabled)+p.state) return;
  control.dataset.state=String(disabled)+p.state;
  render(control,disabled?note('Controls are available for live processes owned by your account.'):
    html`<div class="dialog-actions">
      ${button('signal',p.state==='T'?'Resume':'Pause',p.state==='T'?'play':'pause','','',p.state==='T'?'Resume':'Pause')}
      ${button('signal','End process','power','','Request a graceful exit','End')}
      ${button('signal','Force quit','close','danger','Force this process to exit','Force quit')}
    </div><p class="help muted">Each signal requires confirmation. Force quit can discard unsaved changes.</p>`);
}

function updateGroups(list) {
  const groups=new Map();
  for(const p of list){
    const entry=groups.get(p.name)||{name:p.name,count:0,threads:0,cpu:0,rss:0};
    entry.count++;entry.threads+=p.threads;entry.cpu+=p.cpu;entry.rss+=p.rss;
    groups.set(p.name,entry);
  }
  const rows=sortedPage([...groups.values()],'cpu');
  put('#process-extra','Open a group to inspect its processes.');
  render($('#process-info'),html`<span>${num(groups.size)} names · ${num(list.length)} processes</span>
    <span>Summed RSS can include shared pages more than once</span>`);
  const cols=[sortHead('Name','name'),sortHead('Processes','count','number'),sortHead('Threads','threads','number'),
    sortHead('CPU','cpu','number'),sortHead('Total RSS','rss','number')];
  updateList(tableView(cols,rows.map(g=>html`<tr><td class="flexible">${button('group',g.name,'right','folder-btn','Inspect '+g.name,g.name)}</td>
    <td class="number">${g.count}</td><td class="number">${g.threads}</td>
    <td class="number mint">${g.cpu}%</td><td class="number">${kib(g.rss)}</td></tr>`),groups.size,'No processes match'));
}
function taskTree(list) {
  const nodes=new Map(list.map(p=>[p.pid,{...p,children:[]}]));
  const roots=[];
  for(const node of nodes.values()){
    const parent=nodes.get(node.parent);
    if(parent && parent!==node)parent.children.push(node);
    else roots.push(node);
  }
  const key=viewState.sort||'pid';
  const compare=(a,b)=>((typeof a[key]==='number'?a[key]-b[key]:String(a[key]).localeCompare(String(b[key])))*(viewState.desc?-1:1))||a.pid-b.pid;
  const rows=[],stack=roots.sort(compare).reverse().map(node=>[node,0]);
  while(stack.length) {
    const [node,depth]=stack.pop();
    rows.push({...node,depth,count:node.children.length});
    if(!collapsedTasks.has(processKey(node))){
      for(const child of node.children.sort(compare).reverse())stack.push([child,depth+1]);
    }
  }
  return rows;
}
function treeName(p) {
  const key=processKey(p),folded=collapsedTasks.has(key);
  return html`<div class="tree-name" style="padding-left:${Math.min(p.depth,6)*11}px">
    ${p.count?button('fold','',folded?'plus':'minus','plain',(folded?'Expand ':'Collapse ')+p.count+' child processes',key):html`<span class="twig"></span>`}
    ${taskName(p)}</div>`;
}
function switchProcessMode(mode) {
  processMode=mode;exactName='';
  viewState.sort=mode==='tree'?'pid':'cpu';viewState.desc=mode!=='tree';viewState.offset=0;
  renderPage();
}
