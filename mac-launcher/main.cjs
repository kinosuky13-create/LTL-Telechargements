const {app,BrowserWindow,screen,ipcMain,Menu,shell,dialog}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const origin='https://ltl-connexion-test.kinosuky13.workers.dev', home=origin+'/?desktop=1';
const SIZE=56,GAP=6, sizes=[[320,620],[370,670],[424,710]];
let paw,panel,drag,full=false,mode=0,quitting=false,settings;
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
function placement(x,y,a,i,visible){
 const [w,h]=sizes[i], width=Math.min(w,a.width),height=Math.min(h,Math.max(1,a.height-SIZE-GAP));
 x=clamp(x,a.x,a.x+a.width-SIZE);y=clamp(y,a.y,a.y+a.height-SIZE);
 const right=x+SIZE/2>a.x+a.width/2;
 const left=clamp(right?x+SIZE-width:x,a.x,a.x+a.width-width), top=clamp(y+SIZE+GAP,a.y+SIZE+GAP,a.y+a.height-height);
 return {paw:[visible?(right?left+width-SIZE:left):x,visible?top-SIZE-GAP:y],panel:{x:left,y:top,width,height}};
}
function navigation(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&((u.origin===origin&&['/','/auth/discord','/auth/discord/callback','/auth/logout'].includes(u.pathname))||(u.origin==='https://discord.com'&&/^\/(oauth2\/authorize|login|register|verify|mfa|channels\/@me)(\/|$)/.test(u.pathname)));}catch{return false;}}
function external(s){try{const u=new URL(s); if(u.username||u.password)return false; if(u.origin===origin&&u.pathname==='/'&&u.searchParams.get('desktop')==='1'&&[...u.searchParams.keys()].every(k=>['desktop','view'].includes(k)))return true;return ((u.protocol==='discord:'&&u.hostname==='-')||u.origin==='https://discord.com')&&!u.search&&!u.hash&&/^\/channels\/\d{17,20}(\/\d{17,20})?$/.test(u.pathname);}catch{return false;}}
function place(x,y){const a=screen.getDisplayNearestPoint({x:x+28,y:y+28}).workArea;if(full){paw.setPosition(clamp(x,a.x,a.x+a.width-SIZE),clamp(y,a.y,a.y+a.height-SIZE));return;}const r=placement(x,y,a,mode,panel.isVisible());paw.setPosition(...r.paw);panel.setBounds(r.panel);}
function save(){try{fs.writeFileSync(settings,JSON.stringify({position:paw.getPosition(),mode}));}catch{}}
function raise(){if(!full&&panel.isVisible())panel.moveTop();paw.moveTop();}
function large(on){full=on;if(on){panel.setAlwaysOnTop(false);panel.setResizable(true);panel.setMaximizable(true);panel.show();panel.maximize();}else{if(panel.isMaximized())panel.unmaximize();panel.setResizable(false);panel.setMaximizable(false);panel.setAlwaysOnTop(true,'pop-up-menu');place(...paw.getPosition());}panel.webContents.send('ltl:large-state',full);raise();return {ok:true,large:full};}
function toggle(){if(panel.isVisible()){if(full)large(false);panel.hide();}else{panel.show();place(...paw.getPosition());panel.focus();}raise();}
function reset(){const a=screen.getPrimaryDisplay().workArea;place(a.x+a.width-76,a.y+Math.floor(a.height/2));}
function permitted(e,w){return e.sender===w.webContents&&e.senderFrame===w.webContents.mainFrame;}
function isGuild(e){try{return permitted(e,panel)&&new URL(e.senderFrame.url).origin===origin;}catch{return false;}}
function windowFor(opts,preload){const w=new BrowserWindow({show:false,alwaysOnTop:true,...opts,webPreferences:{preload:path.join(__dirname,preload),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});w.setAlwaysOnTop(true,'pop-up-menu');w.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true});w.webContents.setWindowOpenHandler(()=>({action:'deny'}));return w;}
async function start(){
 settings=path.join(app.getPath('userData'),'placement.json');
 let saved;try{saved=JSON.parse(fs.readFileSync(settings));if(Number.isInteger(saved.mode)&&saved.mode>=0&&saved.mode<3)mode=saved.mode;}catch{}
 panel=windowFor({title:'Les Toujours Là',backgroundColor:'#123a2d',resizable:false,maximizable:false,fullscreenable:false},'panel.cjs');
 paw=windowFor({title:'La Patte',width:SIZE,height:SIZE,frame:false,transparent:true,hasShadow:false,resizable:false,fullscreenable:false,skipTaskbar:true},'paw.cjs');
 const open=s=>{if(external(s))void shell.openExternal(s).catch(()=>{});};
 const nav=(e,s)=>{if(!navigation(s)){e.preventDefault();open(s);}};
 panel.webContents.on('will-navigate',nav);panel.webContents.on('will-redirect',nav);panel.webContents.setWindowOpenHandler(({url})=>{open(url);return {action:'deny'};});
 panel.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 paw.webContents.on('will-navigate',e=>e.preventDefault());
 panel.on('close',e=>{if(!quitting){e.preventDefault();if(full)large(false);panel.hide();}});
 panel.on('minimize',()=>{if(full)large(false);panel.hide();});panel.on('unmaximize',()=>{if(full)large(false);});
 panel.on('blur',()=>{if(!full&&panel.isVisible())raise();});
 panel.webContents.on('did-finish-load',()=>{if(panel.webContents.getURL().startsWith(origin+'/')){void panel.webContents.insertCSS('#floatBtn,#hint{display:none!important}');panel.webContents.send('ltl:large-state',full);}});
 panel.webContents.on('did-start-navigation',(_e,_u,_i,main)=>{if(main)paw.webContents.send('count',0);});
 ipcMain.handle('ltl:toggle-large',e=>isGuild(e)?large(!full):{ok:false});
 ipcMain.on('ltl:notifications-count',(e,n)=>{if(isGuild(e)&&Number.isInteger(n)&&n>=0&&n<=999)paw.webContents.send('count',n);});
 ipcMain.on('paw-pointer',(e,a)=>{if(!permitted(e,paw))return;const p=screen.getCursorScreenPoint();if(a==='down'){drag={p,xy:paw.getPosition(),moving:false};return;}if(!drag)return;const dx=p.x-drag.p.x,dy=p.y-drag.p.y;if(a==='move'&&Math.hypot(dx,dy)>10)drag.moving=true;if(drag.moving)place(drag.xy[0]+dx,drag.xy[1]+dy);if(a==='up'||a==='cancel'){if(drag.moving)save();else if(a==='up')toggle();drag=null;}});
 const load=()=>panel.loadURL(home).catch(()=>dialog.showErrorBox('Les Toujours Là','Connexion impossible. Clic droit sur la Patte pour actualiser.'));
 const menu=()=>Menu.buildFromTemplate([{label:'Ouvrir ou replier',click:toggle},{label:'Agrandir ou réduire',click:()=>large(!full)},{label:'Taille du panneau',submenu:sizes.map(([w],i)=>({label:['Compact','Standard','Large'][i]+' · '+w+' px',type:'radio',checked:mode===i,click:()=>{mode=i;place(...paw.getPosition());save();}}))},{label:'Actualiser',click:load},{label:'Ouvrir dans le navigateur',click:()=>open(home)},{label:'Recentrer',click:()=>{reset();save();}},{type:'separator'},{label:'Quitter',click:()=>app.quit()}]);
 paw.webContents.on('context-menu',()=>menu().popup({window:paw}));Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Les Toujours Là',submenu:[{role:'quit'}]},{label:'Édition',submenu:[{role:'undo'},{role:'redo'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]}]));
 reset();if(Array.isArray(saved?.position)&&saved.position.length===2&&saved.position.every(Number.isFinite))place(...saved.position);screen.on('display-removed',reset);screen.on('display-metrics-changed',()=>place(...paw.getPosition()));
 await paw.loadFile(path.join(__dirname,'paw.html'));paw.showInactive();
 if(process.argv.includes('--ltl-smoke')){await panel.loadFile(path.join(__dirname,'paw.html'));toggle();if(!panel.isVisible())throw Error('Panel did not open');toggle();if(panel.isVisible())throw Error('Panel did not hide');console.log('LTL_SMOKE_OK');app.exit(0);return;}
 void load();
}
if(process.argv.includes('--ltl-unit')){const assert=require('node:assert/strict');let n=0;for(let i=0;i<3;i++)for(let x=-1000;x<2000;x+=65)for(let y=-100;y<1000;y+=75){const a={x:-400,y:24,width:1000,height:720};const p=placement(x,y,a,i,true);assert(p.panel.x>=a.x&&p.panel.x+p.panel.width<=a.x+a.width&&p.panel.y+p.panel.height<=a.y+a.height&&p.paw[1]+SIZE+GAP===p.panel.y);n++;}assert(navigation(origin+'/auth/discord/callback?code=1'));assert(navigation('https://discord.com/login'));assert(!navigation('https://discord.com.evil.example/login'));assert(!external('file:///etc/passwd'));console.log('LTL_UNIT_OK',n);app.exit(0);}
else if(!app.requestSingleInstanceLock())app.quit();else{app.on('before-quit',()=>quitting=true);app.on('activate',()=>{if(paw){paw.showInactive();raise();}});app.on('second-instance',()=>{if(paw){paw.showInactive();raise();}});app.whenReady().then(start).catch(e=>{console.error(e);app.exit(1);});}
