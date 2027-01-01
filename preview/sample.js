// This module replaces web/desktop.js only in the public demo. All responses
// are generated in memory. No browser storage, fetch or native operations.
const MiB = 1024 * 1024, GiB = MiB * 1024, demoHome = '/home/demo';
const demoRow = (name, id, fields={}) => ({
  name, id, primary:'', secondary:'', state:'', detail:'', bytes:0, total:0, free:0, locked:false, ...fields
});
const demoFiles = [
  ['Downloads','linux-desktop.iso',4200,2],['Downloads','field-notes.pdf',27,14],
  ['Downloads','fonts.zip',51,3],['Videos','mountains.webm',2180,.3],
  ['Videos','timelapse.mp4',1260,20],['Pictures','panorama.tif',280,.8],
  ['Documents','prototype.odp',19,7],['Projects','archive.tar.gz',740,4],
  ['Projects','demo.blend',326,1.4],['Music','session.flac',157,13]
].map(([folder,name,mb,age]) => demoRow(name,demoHome+'/'+folder+'/'+name,{
  primary:demoHome+'/'+folder, bytes:mb*MiB, total:Math.round(Date.now()/1000-age*86400)
}));
const demoUnits = [
  ['bluetooth','Bluetooth radio','System',264],['cups','Print spooler','System',93],
  ['dbus','System message bus','System',205],['NetworkManager','Network manager','System',1450],
  ['pipewire','Media service','User',220],['power-profiles-daemon','Power profiles','System',153],
  ['syncthing','Folder synchronization','User',815],['systemd-resolved','Network name resolution','System',470],
  ['wireplumber','Multimedia session manager','User',147]
];
const demoDisk={disk:145*1024*1024,disk_total:256*1024*1024,disk_free:99*1024*1024};
const demoInventory = {
  services:demoUnits.map(([name,detail,secondary])=>demoRow(name+'.service',name+'.service',{
    primary:name==='cups'?'inactive':'active',secondary,detail,state:name==='cups'?'disabled':'enabled',
    locked:['dbus','NetworkManager','systemd-resolved'].includes(name)
  })),
  hardware:[
    demoRow('Pop!_OS 24.04 LTS','os',{primary:'System',secondary:'COSMIC',detail:'6.18.0-generic',state:'Demo workstation'}),
    demoRow('AMD Ryzen 7 7840U','cpu',{primary:'Processor',secondary:'powersave',bytes:3300000}),
    demoRow('CPU package','temp',{primary:'Temperature',secondary:'k10temp',state:'CPU',bytes:56000}),
    demoRow('Graphics','gpu',{primary:'Temperature',secondary:'amdgpu',state:'GPU',bytes:45000}),
    demoRow('NVMe','nvme',{primary:'Temperature',secondary:'nvme',state:'Disk',bytes:37000}),
    demoRow('BAT0','battery',{primary:'Battery',secondary:'Charging',bytes:78,total:42780000,detail:'97%',state:'82'}),
    demoRow('CPU fan','fan',{primary:'Fan',bytes:2240}),
    demoRow('AMD Radeon · card0','card0',{primary:'Graphics',state:'23',bytes:451*MiB,total:2*GiB,secondary:'active'}),
    demoRow('wlan0','wlan0',{primary:'Network',secondary:'up',state:'Wireless',bytes:866,total:1500})
  ],
  volumes:[demoRow('/','root',{primary:'/dev/nvme0n1p2',secondary:'ext4',bytes:demoDisk.disk*1024,
      total:demoDisk.disk_total*1024,free:demoDisk.disk_free*1024}),
    demoRow('/mnt/Archive','archive',{primary:'/dev/sda1',secondary:'ext4',bytes:812*GiB,total:990*GiB,free:178*GiB})],
  startup:['Calendar','Files','Mail','Music','Syncthing'].map((name,i)=>demoRow(name,name.toLowerCase()+'.desktop',{
    primary:i===1||i===3?'Disabled':'Configured',secondary:i===1?'System':'User'
  })),
  apps:['Calculator','Editor','Terminal'].map(name=>demoRow(name,name.toLowerCase()+'.desktop')),
  cache:['Browser','Thumbnails','Media previews','Font cache','Editor logs'].map((name,i)=>
    demoRow(name,demoHome+(i===4?'/.local/state/editor/old.log':'/.cache/'+name.toLowerCase()),{
      primary:['App cache','Thumbnails','App cache','App cache','Old logs'][i],bytes:[670,327,98,14,6][i]*MiB})),
  trash:[demoRow('Old previews',demoHome+'/.local/share/Trash/files/Old previews',{
    primary:'Trash',detail:demoHome+'/.cache/Old previews',bytes:277*MiB})],
  maintenance:[demoRow('APT downloads','apt',{primary:'6 packages',bytes:183*MiB,detail:'Remove downloaded package archives.'}),
    demoRow('Archived journal','journal',{primary:'584 MiB total',detail:'Remove archived entries older than 30 days.'})],
  packages:[
    ['Blender','4.3','Flatpak · User',392],['GIMP','3.0','Flatpak · System',248],['Inkscape','1.4','Snap',186],
    ['libreoffice-core','24.2','APT',135],['git','2.43','APT',44],['systemd','255.4','APT',14],
    ['hostscope','0.3.0','APT',1.1]
  ].map(([name,primary,secondary,mb])=>demoRow(name,name,{primary,secondary,bytes:mb*MiB,locked:['systemd','hostscope'].includes(name)})),
  updates:[demoRow('example-editor','example-editor',{primary:'2.4',secondary:'amd64',detail:'2.3'})],
  sources:[demoRow('System archives','system',{primary:'Enabled',secondary:'https://archive.ubuntu.com/ubuntu',state:'noble',locked:true}),
    demoRow('Editor','editor',{primary:'Enabled',secondary:'https://packages.example.org/editor',state:'stable'})]
};

function demoFolder(op, target) {
  const title=target||demoHome;
  const rows=title===demoHome ? Array.from(new Set(demoFiles.map(f=>f.primary))).sort().map(id=>
    demoRow(id.split('/').pop(),id,{primary:'Folder',bytes:demoFiles.filter(f=>f.primary===id).reduce((s,f)=>s+f.bytes,0)}))
    : demoFiles.filter(f=>f.primary===title).map(f=>({...f,primary:'File'}));
  return {kind:op,rows,title,check:demoHome,detail:String(rows.reduce((s,f)=>s+f.bytes,0)),notice:''};
}

async function request(op,{target,action,scope}={}) {
  if(op==='settings')return {kind:op,notice:'{}'};
  if(op==='interval')return {kind:'done'};
  if(op==='browse'||op==='analyze')return demoFolder(op,target);
  let rows=Object.hasOwn(demoInventory,op)?demoInventory[op]:null;
  if(op==='cache'&&scope==='Trash')rows=demoInventory.trash;
  if(op==='boot')rows=demoUnits.filter(u=>u[2]===scope).map(([name,,,ms])=>
    demoRow(name+'.service',name+'.service',{bytes:ms,primary:ms+'ms',state:'service'}));
  if(op==='journal'){
    const units=demoInventory.services.filter(s=>scope==='Kernel'||s.secondary===scope);
    rows=units.filter(s=>!target||s.id===target).map((s,i)=>demoRow(
      action==='all'?'Started '+s.detail+'.':'Delayed response during startup. Retrying.',
      String(i),{primary:new Date(Date.now()-1000*(90+i*358)).toISOString().slice(0,19),secondary:scope==='Kernel'?'kernel':s.id}
    ));
  }
  if(op==='finder')rows=demoFiles.filter(f=>f.name.toLowerCase().includes(target.toLowerCase()) &&
    f.bytes>=Number(scope)*MiB && (!Number(action)||Date.now()/1000-f.total<Number(action)*86400));
  if(rows)return {kind:op,rows,notice:''};
  const info='This demo uses sample data. Only the Linux app can perform that action.';
  if(op==='tray')throw new Error(info);
  if(dialog.open)closeDialog();
  return {kind:'cancelled',notice:info};
}

const demoTasks = [
  [1,'systemd',0,0,12],[814,'pipewire',1,1000,48],[1082,'cosmic-comp',1,1000,246],
  [1223,'firefox',1,1000,685],[1291,'Web Content',1223,1000,281],[1294,'Web Content',1223,1000,176],
  [1318,'Web Content',1223,1000,277],[1502,'blender',1,1000,1603],[1614,'code',1,1000,498],
  [1631,'code',1614,1000,206],[1677,'rust-analyzer',1614,1000,517],[1909,'cosmic-term',1,1000,84],
  [1992,'bash',1909,1000,8],[2362,'hostscope',1992,1000,41],[2596,'WebKitWebProcess',2362,1000,172],
  [2844,'nautilus',1,1000,110],[3190,'syncthing',1,1000,86],[4512,'ffmpeg',1992,1000,333]
];
function demoSample(i) {
  const wave=(n,a,phase=0)=>Math.sin(i/n+phase)*a;
  const cpu=Math.round(32+wave(7,12)+wave(2.1,6)+wave(.72,4)+(i%23<3?19:0));
  const rx=Math.round((4.3+wave(4,2.9)+wave(1,1))*MiB),tx=Math.round((.67+wave(3,.42))*MiB);
  const read=Math.round((19+wave(2,11)+wave(.5,6))*MiB),written=Math.round((3.6+wave(2.8,3))*MiB);
  return {kind:'snapshot',cpu,cores:Array.from({length:16},(_,j)=>clamp(Math.round(cpu+wave(3,24,j)+wave(1,8,j*2)),1,100)),
    memory:Math.round((10.8+wave(11,.9)+wave(3,.25))*MiB),memory_total:16*MiB,swap:1.5*MiB,swap_total:8*MiB,
    ...demoDisk,rx,tx,read,written,load:[3+wave(17,1.3),2.73+wave(49,.44),2.1+wave(180,.22)].map(n=>n.toFixed(2)).join(' '),
    uid:1000,uptime:163702+i,ticks:100,pressure_cpu:(cpu*.07).toFixed(2),pressure_mem:'0.04',pressure_io:'0.34',
    links:[{name:'wlan0',incoming:rx,outgoing:tx,received:28*GiB,sent:6*GiB}],
    drives:[{name:'nvme0n1',incoming:read,outgoing:written,received:42*GiB,sent:14*GiB}],
    processes:demoTasks.map(([pid,name,parent,uid,mb],j)=>{
      const share=[0,1,9,22,8,4,1,41,12,3,2,1,0,1,2,0,2,36][j];
      return {pid,name,parent,uid,rss:mb*1024,threads:3+j%9,nice:0,started:200+pid*31,
        virtual_kib:mb*2100,cpu:Math.round(share*cpu/26),state:share>30?'R':'S'};
    })};
}
