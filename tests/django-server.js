// Node tests drive the real Django HTTP server. This is test orchestration only.
const { spawn, spawnSync, execFileSync } = require('child_process');
const net = require('net'), path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..');
const python = process.env.PYTHON || path.join(root, '.venv/bin/python');
const db = (process.env.DB_FILE || '/tmp/pb-test.json') + '.sqlite3';
process.env.SQLITE_FILE = db;
let child, port;
function runCode(code) { return execFileSync(python, ['-c', `import os;os.environ.setdefault('DJANGO_SETTINGS_MODULE','rally.settings');import django;django.setup();${code}`], { cwd: root, env: { ...process.env, SQLITE_FILE: db } }).toString(); }
const server = {
  listen(p, cb) {
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(db + suffix, { force: true });
    const setup = spawnSync(python, ['manage.py', 'migrate', '--noinput'], { cwd: root, env: process.env });
    if (setup.status) throw new Error(setup.stderr.toString());
    const sock = net.createServer();sock.listen(p, '127.0.0.1', () => {port = sock.address().port;sock.close(async () => {
      child = spawn(python, ['manage.py', 'runserver', `127.0.0.1:${port}`, '--noreload'], { cwd: root, env: process.env, stdio: ['ignore', 'ignore', 'pipe'] });
      child.stderr.on('data', b => { const s=b.toString();if (/Traceback|Error:/.test(s))console.error(s); });
      process.on('exit', () => child.kill());
      for(let i=0;i<100;i++){try{await fetch(`http://127.0.0.1:${port}/healthz`);cb();return}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Django did not start');
    });});
  },
  address() { return { port }; }, close() { if(child)child.kill(); }
};
const ageScore = (lid, mid) => { runCode(`from league.models import League;from league.domain import now;x=League.objects.get(pk=${JSON.stringify(lid)});m=next(m for s in x.data['sessions'] for m in s['matches'] if m['id']==${JSON.stringify(mid)});m['firstEnteredAt']=now()-7200000;x.save()`);return true; };
const getDb = () => JSON.parse(runCode('from league.store import load;import json;print(json.dumps(load()))'));
module.exports = {server, ageScore, getDb};
