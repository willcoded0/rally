// Fails if the inline frontend script has a syntax error (deploy runs npm test, not the browser e2e).
const h = require('fs').readFileSync(require('path').join(__dirname, '../public/index.html'), 'utf8');
new Function([...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n'));
for (const file of ['usability.js', 'theme.js', 'sw.js']) new Function(require('fs').readFileSync(require('path').join(__dirname, '../public', file), 'utf8'));
console.log('frontend syntax ok');
