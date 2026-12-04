// Real browser acceptance for adaptive organizer workspace. Disposable database only.
const {chromium}=require('playwright-core');
const assert=require('assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const DIR=path.join(process.env.JCODE_SCRATCH_DIR||os.tmpdir(),'rally-desktop-tests');fs.mkdirSync(DIR,{recursive:true});process.env.DB_FILE=path.join(DIR,'database');
const {server}=require('./django-server');const H='http://localhost:3137';let browser;
const api=async(p,b,token)=>{const r=await fetch(H+'/api/'+p,{method:b?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:b?JSON.stringify(b):undefined});assert.equal(r.status,200);return r.json()};
(async()=>{await new Promise(r=>server.listen(3137,r));try{
 const token=(await api('setup',{username:'desktop',password:'secret123'})).token;
 const id=(await api('leagues',{name:'Tuesday Pickleball',courts:2,startDate:'2027-01-01',startTime:'18:00',teamNames:['Dink Dynasty','Kitchen Crew','Net Ninjas','Paddle Pals']},token)).id;
 await api(`leagues/${id}/schedule`,{},token);const league=await api(`leagues/${id}`,null,token);
 const player=await api('join/'+league.joinCode,{name:'Amy',role:'player',entityId:league.teams[0].id});
 const cache=path.join(os.homedir(),'.cache/ms-playwright'),d=fs.readdirSync(cache).find(x=>/^chromium-\d+$/.test(x));browser=await chromium.launch({executablePath:path.join(cache,d,'chrome-linux64/chrome')});
 const ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});await ctx.addInitScript(token=>{localStorage.adminToken=token;localStorage.iosHint='1'},token);
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const games=async()=>{await p.goto(H+`/#/l/${id}/games`);await p.waitForSelector('.sb')};
 const settle=()=>p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))));
 const layout=async()=>{await settle();assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.workspace-nav,.desktop-controls,.game-workspace,.settings-section,.league-nav button,.bar>*')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.left< -1||r.right>innerWidth+1)}).map(e=>e.className)),[]);assert(await p.locator('.body').evaluate(e=>e.scrollWidth<=e.clientWidth+1))};
 await games();
 for(const width of [1024,1280,1440,1920]){await p.setViewportSize({width,height:1000});assert(await p.locator('.workspace-nav').isVisible());assert(await p.locator('.desktop-controls').isVisible());await layout()}
 await p.setViewportSize({width:1440,height:1000});await p.screenshot({path:path.join(DIR,'desktop-games-light.png')});
 await p.click('[data-theme-toggle]');await layout();await p.screenshot({path:path.join(DIR,'desktop-games-dark.png')});
 await p.click('[data-desktop-session-details]');await p.waitForSelector('#session-notes');await p.fill('#session-notes','Bring indoor shoes');await p.selectOption('#session-timezone','America/New_York');await p.click('#save-session-details');await p.waitForSelector('#sheetwrap',{state:'detached'});assert.equal((await api(`leagues/${id}`,null,token)).sessions[0].notes,'Bring indoor shoes');
 await p.click('[data-desktop-attendance]');await p.waitForSelector('#sheetwrap .sheet');await p.getByRole('button',{name:'Close',exact:false}).click();
 await p.click('[data-desktop-lock]');await p.waitForFunction(()=>document.querySelector('[data-desktop-lock]')?.textContent.includes('Unlock'));assert.equal((await api(`leagues/${id}`,null,token)).sessions[0].locked,true);
 await p.click('[data-desktop-settings]');await p.waitForSelector('#s_name');for(const width of [320,393,768,1024,1280,1440]){await p.setViewportSize({width,height:1000});await layout()}assert.equal(await p.locator('.settings-section').count(),4);
 await p.fill('#s_gamesPerSession','8');await p.click('#save-settings');await p.waitForSelector('#confirm-rebuild');await p.click('#keep-schedule');await p.waitForSelector('#sheetwrap',{state:'detached'});
 let updated=await api(`leagues/${id}`,null,token);assert.equal(updated.gamesPerSession,8);assert.equal(updated.scheduleNeedsRebuild,true);assert.equal(updated.sessions[0].matches.length,league.sessions[0].matches.length);
 await p.waitForSelector('.toast',{state:'detached'});await p.screenshot({path:path.join(DIR,'desktop-settings-dark.png')});
 await p.click('#settings-rebuild');await p.waitForSelector('#confirm-rebuild');await p.click('#confirm-rebuild');await p.waitForSelector('.sb');updated=await api(`leagues/${id}`,null,token);assert(!updated.scheduleNeedsRebuild);assert(updated.sessions[0].matches.length>league.sessions[0].matches.length);
 await p.click('[data-desktop-roster]');await p.waitForSelector('.body .list');assert((await p.locator('.body').innerText()).includes('Dink Dynasty'));await games();
 await p.click('[data-desktop-share]');await p.waitForSelector('.qr img');await games();
 const beforeAdd=(await api(`leagues/${id}`,null,token)).sessions.length;await p.click('[data-desktop-add-week]');await p.waitForFunction(n=>document.querySelectorAll('.wk').length===n,beforeAdd+1);assert.equal((await api(`leagues/${id}`,null,token)).sessions.length,beforeAdd+1);
 await p.locator('.wk').last().click();await p.waitForFunction(()=>document.querySelector('.wk:last-child')?.classList.contains('on'));await p.click('[data-desktop-session-details]');await p.waitForSelector('#session-notes');await p.fill('#session-notes','Second session instructions');await p.click('#save-session-details');await p.waitForSelector('#sheetwrap',{state:'detached'});assert.equal((await api(`leagues/${id}`,null,token)).sessions.at(-1).notes,'Second session instructions');
 for(const width of [320,393,768]){await p.setViewportSize({width,height:852});assert(!(await p.locator('.workspace-nav').isVisible()));assert(!(await p.locator('.desktop-controls').isVisible()));await layout()}
 await p.setViewportSize({width:393,height:852});await p.waitForSelector('.toast',{state:'detached'});await p.screenshot({path:path.join(DIR,'phone-games-dark.png')});
 // Responsive resize must not render a new screen or discard unsaved inputs.
 await p.goto(H+`/#/l/${id}/manage/settings`);await p.waitForSelector('#s_name');await p.fill('#s_name','Unsaved desktop draft');await p.setViewportSize({width:1440,height:1000});assert.equal(await p.inputValue('#s_name'),'Unsaved desktop draft');await layout();await p.fill('#s_name',league.name);
 const pc=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});await pc.addInitScript(({player,id})=>{localStorage.memberTokens=JSON.stringify({[id]:{token:player.token,name:'Tuesday',role:'player'}});localStorage.iosHint='1'}, {player,id});const pp=await pc.newPage();await pp.goto(H+`/#/l/${id}/games`);await pp.waitForSelector('.sb');assert.equal(await pp.locator('.workspace-nav,.desktop-controls').count(),0);assert.equal(await pp.locator('#league-tab-manage').count(),0);
 const spectator=await api('join/'+league.joinCode,{name:'Pat',role:'spectator'});const sc=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await sc.addInitScript(({spectator,id})=>{localStorage.memberTokens=JSON.stringify({[id]:{token:spectator.token,name:'Tuesday',role:'spectator'}});localStorage.iosHint='1'},{spectator,id});const sp=await sc.newPage();await sp.goto(H+`/#/l/${id}/games`);await sp.waitForSelector('.sb');assert.equal(await sp.locator('.workspace-nav,.desktop-controls,#league-tab-manage').count(),0);
 const swc=await browser.newContext({viewport:{width:1280,height:720}});await swc.addInitScript(token=>{localStorage.adminToken=token;localStorage.iosHint='1'},token);const swp=await swc.newPage();await swp.goto(H);await swp.evaluate(()=>navigator.serviceWorker.ready);await swp.waitForFunction(async()=>!!(await caches.match('/desktop.css')));assert(await swp.evaluate(async()=>(await caches.keys()).includes('rally-v6')));
 assert.deepEqual(errors,[]);console.log('DESKTOP PASS: 1024/1280/1440/1920 layouts, phone/tablet continuity, dark/light, real session edit and lock, settings postpone/rebuild, roster/invitations, draft-preserving resize and player permissions. Screens: '+DIR);
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
