
// Seed the same history model the desktop uses, without altering the browser clock.
const demoStart = Date.now();
let demoIndex = 900;
hardware = demoInventory.hardware;
for (let i=0;i<demoIndex;i++) {
  const data=demoSample(i);
  addSample(data,demoStart-(demoIndex-i)*1000);
  samples.at(-1).temp=Math.round(42+data.cpu*.42);
}
onSample(demoSample(demoIndex));
setInterval(()=>{
  demoIndex++;
  if(!document.hidden && !paused && demoIndex%prefs.interval===0)onSample(demoSample(demoIndex));
},1000);

const railNode=$('#rail'), menuNode=$('#menu'), drawer=matchMedia('(max-width: 660px)');
function toggleMenu(open=false) {
  open=drawer.matches&&open;
  document.body.classList.toggle('menu-open',open);
  $('#curtain').hidden=!open;
  menuNode.setAttribute('aria-expanded',String(open));
  menuNode.setAttribute('aria-label',open?'Close navigation':'Open navigation');
  railNode.inert=drawer.matches&&!open;
  $('#workspace').inert=open;
  if(open)($('.nav[aria-current]',railNode)||$('.nav',railNode)).focus();
}
toggleMenu();
menuNode.addEventListener('click',()=>toggleMenu($('#curtain').hidden));
$('#curtain').addEventListener('click',()=>toggleMenu());
railNode.addEventListener('click',e=>{if(e.target.closest('.nav'))toggleMenu()});
drawer.addEventListener('change',()=>toggleMenu());
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('#curtain').hidden){toggleMenu();menuNode.focus()}
});
$('#help').addEventListener('click',()=>{
  toggleMenu();
  showDialog('Explore HostScope',html`
    <p class="help">HostScope is an open-source Linux desktop monitor built with Blood. This preview runs in your browser with sample data. It cannot read files, change services or access your computer’s readings.</p>
    <h3>Try these views</h3>
    <div class="picker">${[
      ['resources','Resources','Select a CPU core for a closer look.'],
      ['processes','Processes','Switch to Tree and follow a parent process.'],
      ['storage','Storage','Calculate sizes, then open Downloads.'],
      ['startup','Startup apps','Compare boot timings for system services.']
    ].map(([key,name,detail])=>html`<button class="pick" data-page="${key}">${icon('arrow')}<span><strong>${name}</strong><small>${detail}</small></span></button>`)}</div>
    <p class="help">Download the desktop app for real monitoring. The first package targets Pop!_OS 24.04 on x86-64.</p>
  `,'about');
});
function followLink(){
  const key=location.hash.slice(1);
  if(destinations.some(r=>r[0]===key)&&key!==page)navigate(key);
}
window.addEventListener('hashchange',followLink);
followLink();
new MutationObserver(()=>{
  if(location.protocol==='https:' && location.hash!==(page==='overview'?'':'#'+page))
    history.replaceState(null,'',location.pathname+(page==='overview'?'':'#'+page));
}).observe($('#title'),{childList:true});
