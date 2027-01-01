// Keep bounded, timestamped samples. Process lists never enter the history.
let chartMode = 'usage', linkFilter='', diskFilter='', hover=null;
function addSample(data, now=Date.now()) {
  const load=data.load.split(/\s+/).map(Number);
  const reads = list => Object.fromEntries(list.slice(0,128).map(d=>[d.name,[d.incoming,d.outgoing]]));
  const point={
    at:now, cpu:data.cpu, memory:pct(data.memory,data.memory_total), swap:pct(data.swap,data.swap_total),
    disk:diskPercent(data.disk,data.disk_free), rx:data.rx, tx:data.tx, read:data.read, written:data.written,
    load1:load[0],load5:load[1],load15:load[2], cores:data.cores.slice(), temp:cpuTemp(),
    links:reads(data.links), drives:reads(data.drives), tasks:data.processes.length,
    cpuStall:data.pressure_cpu===''?null:Number(data.pressure_cpu),
    memStall:data.pressure_mem===''?null:Number(data.pressure_mem),
    ioStall:data.pressure_io===''?null:Number(data.pressure_io),
    gap:samples.length>0 && now-samples.at(-1).at > prefs.interval*1800+500,
  };
  if (samples.length && now<=samples.at(-1).at) samples=[];
  samples.push(point);
  while (samples.length>901 || now-samples[0].at>900000) samples.shift();
}
const plots={
  usage: [['CPU','cpu','mint'],['Memory','memory','purple']],
  network: [['Download','rx','blue'],['Upload','tx','mint']],
  io: [['Read','read','gold'],['Write','written','rose']],
  load: [['1 min','load1','mint'],['5 min','load5','purple'],['15 min','load15','gold']],
  pressure: [['CPU','cpuStall','mint'],['Memory','memStall','purple'],['I/O','ioStall','gold']],
  capacity: [['Root disk','disk','gold'],['Swap','swap','blue']],
  thermal: [['CPU temperature','temp','gold']],
};
function plotValue(s,metric,all=false) {
  if(metric.startsWith('core-')) return s.cores[Number(metric.slice(5))];
  if (!all && linkFilter && (metric==='rx' || metric==='tx'))
    return s.links[linkFilter]?.[metric==='rx'?0:1];
  if (!all && diskFilter && (metric==='read' || metric==='written'))
    return s.drives[diskFilter]?.[metric==='read'?0:1];
  return s[metric];
}
function plotLabel(key,value,short=false) {
  if (!Number.isFinite(value)) return '—';
  if (key==='network' || key==='io') return short?bytes(value,value>=1024 && value<10240?1:0):speed(value);
  if (key==='load') return value.toFixed(short?1:2);
  if (key==='thermal') return Math.round(value)+'°C';
  return (key==='pressure' && !short ? value.toFixed(2) : Math.round(value)) + '%';
}
function plot(key,small=false) {
  const series=plots[key];
  const labels=series.map(([title])=>title).join(' and ');
  return html`<div class="plot ${small?'spark':''}" data-plot="${key}">
    <canvas role="img" aria-label="${labels} history"></canvas><div class="hoverbox" hidden></div>
    ${small?'':html`<div class="legend">${series.map(([title,metric,color])=>html`<span class="${color}">
      <i class="dot"></i>${title} <b data-latest="${metric}">—</b></span>`)}</div>`}
  </div>`;
}
function cssColor(key) {
  return getComputedStyle(document.documentElement).getPropertyValue('--'+key).trim();
}
function niceUpper(v) {
  if (!v) return 1;
  const scale=10 ** Math.floor(Math.log10(v));
  return ([1,1.5,2,2.5,3,4,5,6,8,10].find(x=>x*scale>=v)||10)*scale;
}
function drawPlot(box) {
  if (!samples.length || !box.isConnected) return;
  const key=box.dataset.plot, curves=plots[key], small=box.classList.contains('spark');
  const canvas=$('canvas',box), w=canvas.clientWidth, h=canvas.clientHeight;
  if (!w || !h) return;
  const scale=window.devicePixelRatio||1;
  if (canvas.width!==Math.round(w*scale) || canvas.height!==Math.round(h*scale)) {
    canvas.width=Math.round(w*scale);
    canvas.height=Math.round(h*scale);
  }
  const ctx=canvas.getContext('2d');
  ctx.setTransform(scale,0,0,scale,0,0);
  ctx.clearRect(0,0,w,h);
  const end=samples.at(-1).at, range=(small?60:prefs.range)*1000;
  const data=samples.filter(s=>s.at>=end-range);
  const span=Math.max(1000,end-data[0].at);
  const x0=small?3:(key==='io'||key==='network'?64:key==='pressure'?49:43), x1=w-(small?3:8);
  const y0=small?4:10, y1=h-(small?5:24);
  if (x1<=x0 || y1<=y0) return;
  const x=s=>x1-((end-s.at)/span)*(x1-x0);
  const sets=curves.map(([name,metric,color])=>({
    name,metric,color:cssColor(color), values:data.map(s=>plotValue(s,metric,small || page==='overview')),
  }));
  const peak=Math.max(0,...sets.flatMap(d=>d.values.filter(Number.isFinite)));
  const max=key==='usage'||key==='capacity'||key.startsWith('core-')?100:key==='thermal'?Math.max(100,niceUpper(peak)):
    key==='network'||key==='io'?Math.max(1024,niceUpper(peak*1.16)):niceUpper(Math.max(1,peak*1.1));
  const y=v=>y1-(v/max)*(y1-y0);
  if (!small) {
    ctx.fillStyle=cssColor('sub');
    ctx.font='11px system-ui, sans-serif';
    ctx.textAlign='right';
    ctx.textBaseline='middle';
    const steps=h>=158?4:2;
    for(let i=0;i<=steps;i++) {
      const value=max*i/steps, yy=Math.floor(y(value))+.5;
      ctx.beginPath();
      ctx.strokeStyle=cssColor('grid');
      ctx.lineWidth=1;
      ctx.setLineDash(i?[3,4]:[]);
      ctx.moveTo(x0,yy); ctx.lineTo(x1,yy); ctx.stroke();
      const label=key==='pressure' && max<4 && value>0?value.toFixed(2)+'%':plotLabel(key,value,true);
      ctx.fillText(label,x0-9,yy);
    }
    ctx.setLineDash([]);
    ctx.textBaseline='bottom';
    const columns=Math.max(1,Math.min(w<360?2:4,Math.floor(span/1000)));
    for(let i=0;i<=columns;i++) {
      ctx.textAlign=i===0?'left':i===columns?'right':'center';
      const sec=Math.round(span*(1-i/columns)/1000);
      const label=i===columns?(paused?'Paused':'Now'):sec>=60?Math.floor(sec/60)+'m '+(sec%60?sec%60+'s':''):sec+'s';
      if (data.length>1 || i===columns) ctx.fillText(label,x0+(x1-x0)*i/columns,h);
    }
  }
  ctx.lineJoin='round';ctx.lineCap='round';
  for (const set of sets) {
    const gradient=ctx.createLinearGradient(0,y0,0,y1);
    gradient.addColorStop(0,set.color+'44');
    gradient.addColorStop(1,set.color+'02');
    let line=[];
    function flush() {
      if (!line.length) return;
      ctx.beginPath();
      line.forEach(([xx,yy],i)=>i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy));
      ctx.lineWidth=small?1.6:2.1;
      ctx.strokeStyle=set.color;ctx.stroke();
      ctx.lineTo(line.at(-1)[0],y1);
      ctx.lineTo(line[0][0],y1);
      ctx.closePath();ctx.fillStyle=gradient;ctx.fill();
      if(line.length===1 || line.at(-1)[0]===x1) {
        const [xx,yy]=line.at(-1);
        ctx.beginPath();ctx.arc(xx,yy,small?2:3.4,0,2*Math.PI);
        ctx.fillStyle=set.color;ctx.fill();
      }
      line=[];
    }
    data.forEach((s,i)=>{
      const value=set.values[i];
      if (s.gap || !Number.isFinite(value)) flush();
      if (Number.isFinite(value)) line.push([x(s),y(value)]);
    });
    flush();
    putLegend(box,set.metric,plotLabel(key,set.values.at(-1)));
  }
  const tip=$('.hoverbox',box);
  if (!small && hover?.box===box) {
    let ix=0;
    for(let i=1;i<data.length;i++) if(Math.abs(x(data[i])-hover.x)<Math.abs(x(data[ix])-hover.x)) ix=i;
    const xx=x(data[ix]);
    ctx.beginPath();ctx.strokeStyle=cssColor('sub');ctx.lineWidth=1;ctx.setLineDash([2,3]);
    ctx.moveTo(xx,y0);ctx.lineTo(xx,y1);ctx.stroke();
    for (const set of sets) if(Number.isFinite(set.values[ix])) {
      ctx.beginPath();ctx.arc(xx,y(set.values[ix]),3.5,0,Math.PI*2);ctx.fillStyle=set.color;ctx.fill();
    }
    render(tip,html`<b>${formatTime(data[ix].at)}</b>${sets.map(set=>html`<div><span>${set.name}</span><strong>${plotLabel(key,set.values[ix])}</strong></div>`)}`);
    tip.hidden=false;
    tip.style.left=clamp(xx+(xx>w*.56?-tip.offsetWidth-12:12),0,w-tip.offsetWidth)+'px';
  } else tip.hidden=true;
}
function putLegend(box,key,text) {
  const el=$('[data-latest="'+key+'"]',box);
  if (el) el.textContent=text;
}
let drawFrame;
function redraw() {
  cancelAnimationFrame(drawFrame);
  drawFrame=requestAnimationFrame(()=>{
    if(dialog.open && dialogMode==='chart') {
      $$('.plot',dialog).forEach(drawPlot);updateChartStats();
    } else $$('#view .plot').forEach(drawPlot);
  });
}
document.addEventListener('pointermove',e=>{
  const box=e.target.closest('.plot:not(.spark)');
  if (box && e.target.tagName==='CANVAS') {
    hover={box,x:e.clientX-box.getBoundingClientRect().left}; redraw();
  } else if (hover) { hover=null; redraw(); }
});
document.addEventListener('pointerleave',()=>{hover=null;redraw()});
new ResizeObserver(redraw).observe($('#view'));

const titles={usage:'CPU & memory',network:'Network activity',io:'Disk throughput',load:'Load average',thermal:'CPU temperature',pressure:'Resource stalls',capacity:'Root disk & swap'};
function chartName(key) {
  return titles[key] || 'CPU '+key.slice(5);
}
function zoomButton(key) {
  return button('expand','','expand','plain','Expand '+chartName(key),key);
}
let zoomed='';
function expandChart(key) {
  if(key.startsWith('core-')) plots[key]=[[chartName(key),key,'mint']];
  if(!Object.hasOwn(plots,key))return;
  zoomed=key;
  hover=null;
  const scope=page==='overview'?'':key==='network'?linkFilter:key==='io'?diskFilter:'';
  showDialog(chartName(key)+(scope?' · '+scope:''),html`
    <div class="toolbar"><span class="muted" id="sample-count"></span>${segment('range',ranges,prefs.range)}</div>
    ${plot(key)}
    <div class="zoom-stats"></div>`,'chart');
  redraw();
}
function updateChartStats() {
  if(!samples.length || !zoomed)return;
  const data=samples.filter(s=>s.at>=samples.at(-1).at-prefs.range*1000);
  put('#sample-count',num(data.length)+' readings · '+duration(Math.floor((data.at(-1).at-data[0].at)/1000)));
  render($('.zoom-stats',dialog),html`<table><thead><tr><th>Series</th><th class="number">Low</th><th class="number">Average</th><th class="number">Peak</th></tr></thead>
    <tbody>${plots[zoomed].map(([name,key,color])=>{
      const values=data.map(s=>plotValue(s,key,page==='overview')).filter(Number.isFinite);
      const avg=values.reduce((n,v)=>n+v,0)/values.length;
      return html`<tr><td class="${color}">${name}</td>
        ${[Math.min(...values),avg,Math.max(...values)].map(v=>html`<td class="number">${plotLabel(zoomed,v)}</td>`)}</tr>`;
    })}</tbody></table>`);
}
