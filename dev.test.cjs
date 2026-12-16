const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:sleep}=require('node:timers/promises');

test('开发监听、错误恢复及目录软链接',{timeout:12000},async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'obsidian-dev-'));
  const vault=path.join(root,'test-vault'), plugins=path.join(vault,'.obsidian','plugins');
  fs.mkdirSync(plugins,{recursive:true});
  for(const file of ['rules.js','plugin.js','styles.css','manifest.json','build.js','dev.js'])
    fs.copyFileSync(path.join(__dirname,file),path.join(root,file));
  const worker=spawn(process.execPath,['dev.js'],{cwd:root,stdio:['ignore','pipe','pipe']});
  t.after(async()=>{
    if(worker.exitCode===null && worker.signalCode===null) {
      const done=once(worker,'exit');
      worker.kill();
      await done;
    }
    fs.rmSync(root,{recursive:true,force:true});
  });
  let log='';
  for(const pipe of [worker.stdout,worker.stderr]) pipe.on('data',s=>{log+=s});
  async function waitFor(condition) {
    for(let i=0;i<80;i++) {if(condition())return;await sleep(40);}
    assert.fail(log);
  }
  await waitFor(()=>log.includes('正在监听'));
  const {setup,dist}=require(path.join(root,'dev.js'));
  const link=path.join(plugins,'obsidian-syntax-aliases');
  fs.mkdirSync(link);
  assert.throws(()=>setup(vault),/未覆盖/);
  fs.rmdirSync(link);
  const cache=path.join(__dirname,'.dev-cache','hot-reload');
  if(fs.existsSync(cache)) fs.cpSync(cache,path.join(root,'.dev-cache','hot-reload'),{recursive:true});
  else {
    const hot=path.join(plugins,'hot-reload');
    fs.mkdirSync(hot);
    fs.writeFileSync(path.join(hot,'manifest.json'),'{"id":"hot-reload"}');
    fs.writeFileSync(path.join(hot,'main.js'),'');
  }
  setup(vault);
  assert.equal(fs.realpathSync(link),fs.realpathSync(dist));
  assert.deepEqual(fs.readdirSync(link).sort(),['.hotreload','main.js','manifest.json','styles.css']);
  fs.writeFileSync(path.join(link,'data.json'),'{"delay":55}');
  setup(vault);
  fs.appendFileSync(path.join(root,'styles.css'),'\n/* css test */');
  await waitFor(()=>fs.readFileSync(path.join(link,'styles.css'),'utf8').includes('css test'));
  const read=()=>fs.readFileSync(path.join(link,'main.js'),'utf8');
  const original=read();
  const src=path.join(root,'rules.js');
  const source=fs.readFileSync(src,'utf8');
  fs.appendFileSync(src,'\nconst = ;');
  await waitFor(()=>log.includes('保留上一版'));
  assert.equal(read(),original);
  fs.writeFileSync(src,source+'\n// smoke-test\n');
  await waitFor(()=>read().includes('smoke-test'));
  assert.equal(fs.readFileSync(path.join(link,'data.json'),'utf8'),'{"delay":55}');
  assert.equal(read(),fs.readFileSync(path.join(root,'main.js'),'utf8'));
});
