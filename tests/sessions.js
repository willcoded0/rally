// Real concurrent HTTP requests against Django, not mocked attendance logic.
const assert = require('assert');
process.env.DB_FILE = '/tmp/pb-session-tools.json';
const {server} = require('./django-server');
(async()=>{
  await new Promise(r=>server.listen(0,r));const base='http://127.0.0.1:'+server.address().port+'/api/';
  const api=async(path,body,token,method=body?'POST':'GET')=>{const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()}};
  try{
    const admin=(await api('setup',{username:'sue',password:'secret1'})).body.token;
    const lid=(await api('leagues',{format:'scramble',playerNames:Array.from({length:30},(_,i)=>'Player '+i),courts:3,numSessions:2,startDate:'2027-01-05'},admin)).body.id;
    await api(`leagues/${lid}/schedule`,{},admin);const l=(await api(`leagues/${lid}`,null,admin)).body,sid=l.sessions[0].id;
    const members=await Promise.all(l.players.map(p=>api('join/'+l.joinCode,{name:p.name,entityId:p.id,role:'player'})));
    const path=`leagues/${lid}/sessions/${sid}`;
    assert.equal((await api(path+'/details',{capacity:5,timezone:'America/New_York'},admin,'PUT')).status,200);
    const responses=await Promise.all(members.map(m=>api(path+'/rsvp',{status:'going'},m.body.token,'PUT')));
    assert(responses.every(r=>r.status===200));assert.equal(responses.filter(r=>r.body.mine==='going').length,5);assert.equal(responses.filter(r=>r.body.mine==='waitlisted').length,25);
    const after=(await api(`leagues/${lid}`,null,admin)).body;assert.deepEqual(after.sessions[0].matches,l.sessions[0].matches);
    assert.equal(after.sessions[1].attendance.counts.unanswered,30);assert.equal(after.sessions[0].attendance.counts.going,5);
    let roster=(await api(path+'/attendance',null,admin)).body.people;
    assert.deepEqual(roster.filter(p=>p.status==='waitlisted').map(p=>p.position),Array.from({length:25},(_,i)=>i+1));
    const queued=roster.filter(p=>p.status==='waitlisted');
    const full=await api(path+'/promote',{memberId:queued[0].id},admin,'PUT');assert.equal(full.status,400);
    const going=roster.find(p=>p.status==='going');await api(path+'/rsvp',{memberId:going.id,status:'not-going'},admin,'PUT');
    // Two organizers race for one free place. Serialization must allow only one.
    const promotions=await Promise.all(queued.slice(0,2).map(p=>api(path+'/promote',{memberId:p.id},admin,'PUT')));
    assert.deepEqual(promotions.map(r=>r.status).sort(),[200,400]);
    roster=(await api(path+'/attendance',null,admin)).body.people;assert.equal(roster.filter(p=>p.status==='going').length,5);
    assert.equal(roster.filter(p=>p.status==='waitlisted').length,24);
    console.log('SESSION CONCURRENCY PASSED: 30 simultaneous RSVPs, capacity 5, ordered waitlist, two organizers racing for one place, unchanged matches');
  }finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
