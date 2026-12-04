process.env.DB_FILE='/tmp/pb-test.json'; require('fs').rmSync('/tmp/pb-test.json',{force:true});
const {server}=require('./tests/django-server'); const assert=require('assert');
server.listen(0, async()=>{
 const base=`http://localhost:${server.address().port}/api/`;
 const call=async(p,m='GET',b,t)=>{const r=await fetch(base+p,{method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});return {s:r.status,j:await r.json().catch(()=>null)}};
 const A=(await call('setup','POST',{username:'Sue',password:'secret1'})).j.token;
 await call('admins','POST',{username:'co',password:'secret2'},A);
 const C=(await call('login','POST',{username:'co',password:'secret2'})).j.token; assert(C);
 // 4 mens teams, 16 games, 2 courts, 4 weeks
 let {j:{id}}=await call('leagues','POST',{name:'Mens',division:'mens',level:'advanced',courts:2,gamesPerSession:16,numSessions:4,startDate:'2026-12-01',teamNames:['A','B','C','D']},C);
 await call(`leagues/${id}/schedule`,'POST',{},A);
 let L=(await call('leagues/'+id,'GET',null,A)).j;
 assert.equal(L.sessions.length,4); assert.equal(L.sessions[0].matches.length,16);
 console.log('weeks', L.sessions.map(s=>s.date), 'code', L.joinCode);
 const order=s=>s.matches.map(m=>[...m.a,...m.b].sort().join()).join('|'); console.log('week orders differ:', order(L.sessions[0])!==order(L.sessions[1]));
 // 8 teams twice on 3 courts
 let r2=await call('leagues','POST',{division:'womens',level:'beginner',courts:3,meetings:2,teamNames:[1,2,3,4,5,6,7,8].map(String)},A);
 await call(`leagues/${r2.j.id}/schedule`,'POST',{},A);
 let L2=(await call('leagues/'+r2.j.id,'GET',null,A)).j; const ms=L2.sessions[0].matches;
 const rounds=Math.max(...ms.map(m=>m.round)); console.log('8 teams x2:',ms.length,'games,',rounds,'slots, max court',Math.max(...ms.map(m=>m.court)));
 assert(L2.joinCode!==L.joinCode);
 // join: player + spectator
 const P=(await call('join/'+L.joinCode,'POST',{name:'Bob',role:'player',entityId:L.teams[0].id})).j.token;
 const S=(await call('join/'+L.joinCode,'POST',{name:'Viewer',role:'spectator'})).j.token;
 const mine=L.sessions[0].matches.find(m=>[...m.a,...m.b].includes(L.teams[0].id));
 const notMine=L.sessions[0].matches.find(m=>![...m.a,...m.b].includes(L.teams[0].id));
 assert.equal((await call(`leagues/${id}/score`,'POST',{matchId:mine.id,scoreA:11,scoreB:7},P)).s,200);
 assert.equal((await call(`leagues/${id}/score`,'POST',{matchId:notMine.id,scoreA:11,scoreB:7},P)).s,403);
 assert.equal((await call(`leagues/${id}/score`,'POST',{matchId:mine.id,scoreA:1,scoreB:7},S)).s,403);
 assert.equal((await call(`leagues/${id}/schedule`,'POST',{},P)).s,401);
 for(const s of L.sessions) for(const m of s.matches) await call(`leagues/${id}/score`,'POST',{matchId:m.id,scoreA:11,scoreB:Math.floor(Math.random()*10)},A);
 L=(await call('leagues/'+id,'GET',null,S)).j; console.log(L.standings.map(r=>`${r.name} ${r.wins}-${r.losses} ${r.pf}`).join(' / '));
 await call(`leagues/${id}/bracket`,'POST',{size:4},A); L=(await call('leagues/'+id,'GET',null,A)).j;
 console.log('bracket R1', L.bracket.rounds[0].map(m=>`${m.a.seed}v${m.b.seed}`));
 // scramble
 let r3=await call('leagues','POST',{format:'scramble',courts:3,gamesPerSession:6,playerNames:Array.from({length:13},(_,i)=>'P'+i)},A);
 await call(`leagues/${r3.j.id}/schedule`,'POST',{},A); const L3=(await call('leagues/'+r3.j.id,'GET',null,A)).j;
 console.log('scramble', L3.sessions[0].matches.length,'games, 4 per game:',L3.sessions[0].matches.every(m=>new Set([...m.a,...m.b]).size===4));
 const d=await call(`leagues/${id}/duplicate`,'POST',{name:'Mens Winter',keepRoster:true},A); assert.equal(d.s,200);
 console.log('suggest', JSON.stringify((await call('suggest','GET',null,A)).j));
 assert.equal((await call('qr/'+id)).s,200);
 console.log('ALL OK'); server.close();
});
