// Synthetic, deterministic data served to the HTML in a separate test browser.
const testEntry=(name,id='',extra={})=>({name,id,primary:'',secondary:'',state:'',detail:'',bytes:0,total:0,free:0,locked:false,...extra});
const nasty='<img src=x onerror=alert(9)>';
const fixtures={
  boot:[testEntry('example.service','example.service',{state:'service',primary:'1.200s',bytes:1200})],
  finder:[testEntry('record.mp4','/fake/home/record.mp4',{primary:'/fake/home',bytes:524288000,total:1700000000})],
  services:[testEntry('example.service','example.service',{primary:'active',secondary:'User',state:'enabled',detail:'Safe example service'}),
    testEntry('dbus.service','dbus.service',{primary:'active',secondary:'System',state:'static',locked:true}),
    testEntry('a-very-long-service-unit-name-that-spans-multiple-columns.service','fail.service',{primary:'failed',secondary:'System',state:'disabled',detail:nasty})],
  startup:[testEntry('Example app','example.desktop',{primary:'Configured',secondary:'User'}),testEntry('A system application','sys.desktop',{primary:'Disabled',secondary:'System'})],
  apps:[testEntry('Demo editor','editor.desktop'),testEntry(nasty,'test.desktop')],
  cache:Array.from({length:62},(_,n)=>testEntry('Package '+n,'/fake/cache/'+n,{bytes:(n+1)*9876512,primary:n%2?'App cache':'Old logs'})),
  trash:[testEntry('Old item','/fake/trash/Old item',{primary:'Trash',detail:'/fake/cache/Old%20item',bytes:9000000})],
  maintenance:[testEntry('APT downloads','apt',{primary:'3 downloaded packages',bytes:234231123,detail:'Removes downloaded archives.'}),testEntry('Archived journal','journal',{primary:'800 MiB total',detail:'Removes archived logs over 30 days old.'})],
  packages:Array.from({length:102},(_,i)=>testEntry(i?'local-package-'+i:nasty,'package'+i,{primary:'1.0.3-055local-version',secondary:i%3?'APT':'Flatpak · User',bytes:(102-i)*10002313,locked:i===0})),
  sources:[testEntry('Example source','example',{secondary:'https://packages.example.com/stable',state:'stable',primary:'Enabled'}),testEntry('System','system',{primary:'Enabled',secondary:'https://packages.example.com/system',state:'noble noble-security noble-updates noble-backports',locked:true})],
  updates:[testEntry('example','example',{primary:'1.2',secondary:'amd64',detail:'1.0'})],
  journal:[testEntry(nasty,'',{primary:'2026-01-02T13:20:01+05:30',secondary:'example.service'}),testEntry('Test event '+'x'.repeat(480),'',{primary:'2026-01-02T12:21:02',secondary:'another.service'})],
  volumes:['/','/media/projects','/mnt/backup','/efi'].map((name,i)=>testEntry(name,'',{primary:'/dev/nvme0n1p'+i,secondary:'ext4',bytes:(i+1)*6e10,total:3e11,free:3e11-(i+1)*6e10})),
  analyze:[testEntry('Downloads','/fake/home/Downloads',{primary:'Folder',bytes:5e9}),testEntry('example-file','/fake/home/example-file',{primary:'File',bytes:2e7})],
  hardware:[
    testEntry('Pop!_OS 24.04 LTS','os',{primary:'System',secondary:'COSMIC',state:'Example Laptop 16',detail:'6.18.0-generic'}),
    testEntry('AMD Ryzen 7 4800H with Radeon Graphics','cpu',{primary:'Processor',secondary:'powersave',bytes:3800000}),
    testEntry('Package','temp',{primary:'Temperature',secondary:'k10temp',state:'CPU',bytes:62000}),
    testEntry('Graphics','gpu',{primary:'Temperature',secondary:'amdgpu',state:'GPU',bytes:57000}),
    testEntry('BAT0','bat',{primary:'Battery',secondary:'Charging',bytes:72,total:23580000,detail:'83%',state:'179'}),
    testEntry('CPU fan','fan1',{primary:'Fan',bytes:2100}),testEntry('AMD · card0','card0',{primary:'Graphics',state:'18',bytes:236543142,total:510000000,secondary:'active'}),
    testEntry('wlan0','wlan0',{primary:'Network',secondary:'up',state:'Wireless',bytes:150,total:1500})],
};
window.calls=[];
window.webkit={messageHandlers:{station:{postMessage(raw){
  const req=JSON.parse(raw);window.calls.push(req);
  const key=req.op==='cache'&&req.scope==='Trash'?'trash':req.op;
  const rows=key==='browse'?fixtures.analyze:fixtures[key];
  let out=rows?{kind:req.op,rows,notice:''}:{kind:'cancelled',notice:'Cancelled by test'};
  if(key==='settings')out={kind:'settings',notice:'{}'};
  if(key==='tray')out={kind:'done',notice:''};
  if(key==='interval')out={kind:'done'};
  if(key==='analyze'||key==='browse')Object.assign(out,{title:req.target||'/fake/home',check:'/fake/home',detail:'5020000000'});
  if(window.failOnce===key){out={kind:'error',notice:'Test failure <script>bad</script>'};window.failOnce=null}
  setTimeout(()=>window.stationReceive(out,req.id),5);
}}}};
window.mockSample=(i=0,override={})=>{
  const cpu=Math.round(24+10*Math.sin(i/5)+5*Math.cos(i/2)+(i%13===2?28:0));
  const rx=Math.round(1580300+1145100*Math.cos(i/3)+80400*(i%4)), tx=Math.round(200002+174303*Math.sin(i/4)+40000*(i%6));
  const read=(i%7)*2000000, written=(i%5)*737351;
  return {kind:'snapshot',cpu,cores:Array.from({length:16},(_,n)=>(cpu+9*n)%87),
    memory:10680000+Math.round(Math.cos(i/7)*860000),memory_total:15767792,swap:3072756,swap_total:32544244,
    disk:173212845,disk_total:212274680,disk_free:35824714,rx,tx,read,written,load:'2.38 1.94 1.71',
    uid:1000,uptime:164916,ticks:100,pressure_cpu:'2.08',pressure_mem:'0.10',pressure_io:'0.70',
    links:[{name:'wlan0',incoming:rx,outgoing:tx,received:22e9,sent:4e9}],
    drives:[{name:'nvme0n1',incoming:read,outgoing:written,received:4000000000,sent:6000000000}],
    processes:Array.from({length:105},(_,j)=>({pid:4500+j,uid:j===1?0:1000,parent:j>=2&&j<=7?4500:1,threads:3,nice:0,
    name:['editor','systemd','browser','hostscope','local-worker',nasty][j]||(j===8?'browser':'task-'+j),started:200,
    rss:453281-j*4000,cpu:[41,26,23,5,2][j]||0,state:j%9?'S':'R',virtual_kib:865340})),...override};
};
window.populate=()=>{
  const now=Date.now;
  const t=now();
  for(let i=0;i<=60;i++){Date.now=()=>t-(60-i)*1000;window.stationReceive(window.mockSample(i))}
  Date.now=now;
};
