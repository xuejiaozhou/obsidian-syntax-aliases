const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {build, sources} = require('./build');
const id = 'obsidian-syntax-aliases';
const dist = path.join(__dirname,'.dev',id);
const hashes = {
  'main.js':'41e1aa3841c08fe789160fae73f24b723d30e18f9ed5cda55c49110ce02d7601',
  'manifest.json':'62bab306528e1ba54382417f1cb6b78ae1e4e9a00e3169b812818949273d32f8'
};
const stat = file => fs.lstatSync(file, {throwIfNoEntry:false});
function installHotReload(folder) {
  if (stat(folder)) {
    if (JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8')).id !== 'hot-reload' ||
        !fs.existsSync(path.join(folder,'main.js'))) throw Error('现有 Hot Reload 目录不完整，未覆盖。');
    return;
  }
  const cache = path.join(__dirname,'.dev-cache','hot-reload');
  fs.mkdirSync(cache,{recursive:true});
  for (const [name,digest] of Object.entries(hashes)) {
    const file = path.join(cache,name);
    if (!stat(file)) {
      const url = 'https://github.com/pjeby/hot-reload/releases/download/0.3.1/' + name;
      const bytes = execFileSync('curl',['-fsSL','--max-time','45',url]);
      if (crypto.createHash('sha256').update(bytes).digest('hex')!==digest) throw Error('下载校验失败 '+name);
      fs.writeFileSync(file,bytes,{flag:'wx'});
    }
    const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (sha!==digest) throw Error('Hot Reload 缓存校验失败 '+name);
  }
  fs.mkdirSync(folder);
  try {
    for (const name of Object.keys(hashes))
      fs.copyFileSync(path.join(cache,name),path.join(folder,name),fs.constants.COPYFILE_EXCL);
  } catch (error) {
    fs.rmSync(folder,{recursive:true,force:true});
    throw error;
  }
}
function setup(vault) {
  const config=path.resolve(vault,'.obsidian');
  if(!stat(config)?.isDirectory()) throw Error('找不到笔记库配置目录 '+config);
  const plugins=path.join(config,'plugins');
  fs.mkdirSync(plugins,{recursive:true});
  const link=path.join(plugins,id), existing=stat(link);
  if(existing && (!existing.isSymbolicLink() || fs.realpathSync(link)!==fs.realpathSync(dist)))
    throw Error('插件位置已被占用，未覆盖 '+link);
  installHotReload(path.join(plugins,'hot-reload'));
  if(!existing) fs.symlinkSync(dist,link,'dir');
  console.log('插件软链接已验证',fs.realpathSync(link));
  return config;
}
function enable(vault,config) {
  const cli='/Applications/Obsidian.app/Contents/MacOS/obsidian';
  const enabled=()=>{
    const file=path.join(config,'community-plugins.json');
    return stat(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : [];
  };
  for (const name of [id,'hot-reload']) {
    if (enabled().includes(name)) continue;
    try {
      execFileSync(cli,['vault='+path.basename(vault),'plugin:enable','id='+name,'filter=community'],
        {timeout:12000,stdio:'pipe'});
    } catch { break; }
  }
  if (![id,'hot-reload'].every(name=>enabled().includes(name)))
    console.warn('请重新加载 Obsidian，在第三方插件中开启 Markdown Syntax Aliases 与 Hot Reload。');
  else console.log('两个插件均已启用。');
}
function watch() {
  let timer;
  // Polling also survives editor save-by-rename and unavailable FSEvents.
  for (const name of [...sources,'manifest.json','styles.css']) fs.watchFile(path.join(__dirname,name),{interval:200},()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>{
      try { if(build(dist)) console.log(new Date().toLocaleTimeString(),'已更新插件构建'); }
      catch(e) { console.error('构建未生效，保留上一版。',e.message); }
    },120);
  });
  console.log('正在监听 rules.js、plugin.js、styles.css、manifest.json。按 Ctrl+C 停止。');
}
if(require.main===module) {
  try {
    build(dist);
    if(process.argv[2]==='--vault') {
      const vault=path.resolve(process.argv[3]);
      enable(vault,setup(vault));
    }
    watch();
  } catch(e) { console.error(e.message);process.exitCode=1; }
}
module.exports={setup,dist};
