const fs = require('node:fs');
fs.writeFileSync('main.js', ['rules.js','plugin.js'].map(file=>fs.readFileSync(file,'utf8')).join('\n'));
