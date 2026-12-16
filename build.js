const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');

const sources = ['rules.js', 'plugin.js'];
function writeChanged(file, content) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return false;
  const temp = file + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, content, {flag: 'wx'});
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, {force: true});
  }
  return true;
}
function build(outDir) {
  const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
  const code = sources.map(read).join('\n');
  // Parse without executing the plugin. A failed save leaves the last build intact.
  new Script(code, {filename:'main.js'});
  const manifest = read('manifest.json');
  if (JSON.parse(manifest).id !== 'obsidian-syntax-aliases') throw Error('插件 ID 不匹配');
  const changed = writeChanged(path.join(__dirname,'main.js'),code);
  if (!outDir) return changed;
  fs.mkdirSync(outDir,{recursive:true});
  writeChanged(path.join(outDir,'manifest.json'),manifest);
  const stylesChanged = writeChanged(path.join(outDir,'styles.css'),read('styles.css'));
  writeChanged(path.join(outDir,'.hotreload'),'');
  return writeChanged(path.join(outDir,'main.js'),code) || stylesChanged;
}
if (require.main === module) build();
module.exports = {build, sources};
