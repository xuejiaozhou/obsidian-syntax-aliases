const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const dom=new JSDOM('<body></body>',{pretendToBeVisual:true});
for(const key of ['window','document','Window','MutationObserver','HTMLElement','Node']) global[key]=dom.window[key];
const {EditorView}=require('@codemirror/view');
const {history,undo,redo}=require('@codemirror/commands');
const {markdown}=require('@codemirror/lang-markdown');
const read=file=>require('fs').readFileSync(__dirname+'/'+file,'utf8');
class Stub {
  loadData(){return {delay:10}}
  registerEditorExtension(ext){this.ext=ext}
  addCommand(){}
  addSettingTab(){}
}
const Plugin=new Function('module','require',read('main.js')+'\nreturn module.exports;')({},name=>name==='obsidian'?{Plugin:Stub,PluginSettingTab:class{}}:require(name));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(f,initial='') {
  const plugin=new Plugin(); await plugin.onload();
  const view=new EditorView({doc:initial,selection:{anchor:initial.length},extensions:[history(),markdown(),plugin.ext]});
  function type(text,event='input.type',offset=text.length) {
    const from=view.state.selection.main.head;
    view.dispatch({changes:{from,insert:text},selection:{anchor:from+offset},userEvent:event});
  }
  const write=s=>{for(const c of s)type(c)};
  const flush=()=>{const c=view.plugin(plugin.ext);while(c.pending.length)c.flush()};
  try {await f({view,plugin,type,write,flush,doc:()=>view.state.doc.toString(),controller:view.plugin(plugin.ext)})}
  finally {view.destroy()}
}
after(()=>dom.window.close());
for(const [input,output] of [
  ['》引用','>引用'],['《三体》','《三体》'],['  12。 清单','  12. 清单'],['价格3。','价格3。'],
  ['＃＃ 标题','## 标题'],['－ 任务','- 任务'],['【注释】（网址）','[注释](网址)'],
  ['【注释】','【注释】'],['这是（括号）','这是（括号）'],['！【图】（https://example.org）','![图](https://example.org)'],
  ['￥x￥','$x$'],['价格￥100','价格￥100'],['卡尔·马克思','卡尔·马克思'],
  ['·a＊b·','`a＊b`'],['```js\n》x\n```\n》y','```js\n》x\n```\n>y'],
  ['---\na: ＊\n---\n》','---\na: ＊\n---\n>'],['【＾1】','[^1]'],['～～删除～～','~~删除~~'],
  ['＝＝高亮＝＝','==高亮=='],['｜ A ｜','| A |'],['\\＊','\\＊'],['1。 甲\n2。 乙','1. 甲\n2. 乙']
]) test(input,()=>run(({write,doc,flush})=>{write(input);flush();assert.equal(doc(),output)}));
test('paste, drop, completion, multiple characters',()=>run(({type,flush,doc})=>{
  for(const event of ['input.paste','input.drop','input.complete'])type('＊',event);
  type('＊＊');flush();assert.equal(doc(),'＊＊＊＊＊')
}));
test('delayed IME commit',()=>run(async({view,doc,type})=>{
  const event=(name,data)=>view.contentDOM.dispatchEvent(new window.CompositionEvent(name,{data}));
  event('compositionstart','');type('》','input.type.compose');await sleep(25);assert.equal(doc(),'》');
  event('compositionend','》');await sleep(35);assert.equal(doc(),'>');
}));
test('single undo and redo',()=>run(({view,type,flush,doc})=>{
  type('》');flush();undo(view);assert.equal(doc(),'》');redo(view);assert.equal(doc(),'>')
}));
test('independent restore',()=>run(({write,flush,doc,controller})=>{
  write('》');flush();write('继续输入');assert.ok(controller.restore());assert.equal(doc(),'》继续输入')
}));
test('paired link cursor',()=>run(({type,view,flush,doc})=>{
  type('（）','input.type',1);flush();assert.equal(doc(),'[链接]()');assert.equal(view.state.selection.main.head,5)
},'【链接】'));
test('paired wiki',()=>run(({type,flush,doc,write})=>{
  type('【】','input.type',1);type('【】','input.type',1);flush();write('笔记');assert.equal(doc(),'[[笔记]]')
}));
test('embed',()=>run(({write,flush,doc})=>{write('！【【');flush();write('图');assert.equal(doc(),'![[图]]')}));
test('disabled',()=>run(({plugin,type,flush,doc})=>{plugin.cfg.enabled=false;type('》');flush();assert.equal(doc(),'》')}));
for(const [input,expected] of [['【【笔记】】','[[笔记]]'],['－ 【 】 任务','- [ ] 任务'],['》 【！note】','> [!note]'],['－ 【x】 完成','- [x] 完成']])
 test(input,()=>run(({write,flush,doc})=>{write(input);flush();assert.equal(doc(),expected)}));
test('wiki manual closing skips paired brackets',()=>run(({write,flush,doc})=>{
  write('【【');flush();write('笔记】');flush();write('】');flush();assert.equal(doc(),'[[笔记]]')
}));
test('preserve changed conversion',()=>run(({write,flush,controller,view,doc})=>{
  write('》');flush();view.dispatch({changes:{from:0,to:1,insert:'a'}});assert.ok(!controller.restore());assert.equal(doc(),'a')
}));
test('long note block cache after edit',()=>run(({write,flush,view,doc})=>{
  write('》');flush();view.dispatch({changes:{from:0,to:3,insert:'abc'}});write('\n》');flush();assert.ok(doc().endsWith('》\n>'))
},'```\n'+'x\n'.repeat(1000)));
