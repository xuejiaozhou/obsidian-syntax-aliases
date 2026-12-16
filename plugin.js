
const {Plugin,PluginSettingTab,Setting,Notice}=require('obsidian');
const {ViewPlugin}=require('@codemirror/view');
const {Transaction,Annotation}=require('@codemirror/state');
const {isolateHistory}=require('@codemirror/commands');
const {syntaxTree}=require('@codemirror/language');
const own=Annotation.define();
function protectedNode(state,pos) {
  for(let node=syntaxTree(state).resolveInner(pos,-1);node;node=node.parent) {
    if(/(?:codeblock|inline-code|InlineCode|FencedCode|frontmatter|hmd-comment)/i.test(node.name)) return true;
  }
  return false;
}
class Controller {
  constructor(view,plugin) {
    this.view=view; this.plugin=plugin; this.blocks=new Blocks(); this.pending=[];
    this.start=()=>{ this.composing=true; this.candidate=null; };
    this.end=e=>{
      this.composing=false;
      if(this.candidate && (!e.data || e.data===this.candidate.ch)) this.enqueue(this.candidate);
      this.candidate=null; this.schedule();
    };
    view.contentDOM.addEventListener('compositionstart',this.start,true);
    view.contentDOM.addEventListener('compositionend',this.end,true);
  }
  destroy() {
    clearTimeout(this.timer);
    this.view.contentDOM.removeEventListener('compositionstart',this.start,true);
    this.view.contentDOM.removeEventListener('compositionend',this.end,true);
  }
  enqueue(item) {
    if(this.plugin.map.has(item.ch)) this.pending.push({...item,due:Date.now()+this.plugin.cfg.delay});
  }
  schedule() {
    clearTimeout(this.timer);
    if(!this.pending.length || this.composing) return;
    this.timer=setTimeout(()=>this.flush(),Math.max(0,this.pending[0].due-Date.now()));
  }
  update(update) {
    for(const tr of update.transactions) {
      if (!tr.docChanged) continue;
      let fragment, count=0;
      tr.changes.iterChanges((a,b,c,d,text)=>{
        if(!count++) this.blocks.invalidate(tr.startState.doc.lineAt(a).number);
        fragment={pos:c,text:text.toString()};
      });
      // Keep a pending alias attached to its character, even if the user
      // types the remainder of the line before the delay expires.
      this.pending=this.pending.filter(item=>{
        const end=tr.changes.mapPos(item.pos+item.ch.length,-1);
        item.pos=tr.changes.mapPos(item.pos,1);
        return end-item.pos===item.ch.length;
      });
      if(this.last) {
        const last=this.last;
        if(tr.changes.touchesRange(last.from,last.to)==='cover') this.last=null;
        else {
          last.from=tr.changes.mapPos(last.from,1);
          last.to=tr.changes.mapPos(last.to,-1);
          if(last.to-last.from!==last.insert.length || tr.newDoc.sliceString(last.from,last.to)!==last.insert) this.last=null;
        }
      }
      if(tr.annotation(own)) continue;
      if(!this.plugin.cfg.enabled || tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
        this.pending=[]; this.last=null; this.candidate=null; continue;
      }
      if(this.composing) this.candidate=null;
      if(!tr.isUserEvent('input.type') || count!==1 || tr.newSelection.ranges.length!==1 ||
         !tr.newSelection.main.empty || !tr.startState.selection.main.empty) continue;
      const {pos,text}=fragment, chars=Array.from(text);
      const pair=chars.length===2 && tr.newSelection.main.head===pos+chars[0].length &&
        ['[]','()'].includes(chars.map(c=>this.plugin.map.get(c)||c).join(''));
      if(chars.length!==1 && !pair) continue;
      const item={pos,ch:chars[0]};
      for(const prev of this.pending) prev.due=0;
      if(this.composing) this.candidate=item;
      else this.enqueue(item);
    }
    this.schedule();
  }
  flush() {
    if(this.composing || !this.plugin.cfg.enabled) { this.pending=[]; return; }
    if(this.view.composing) { this.timer=setTimeout(()=>this.flush(),30); return; }
    const item=this.pending.shift();
    if(!item) return;
    const {pos,ch}=item, state=this.view.state;
    if(state.doc.sliceString(pos,pos+ch.length)===ch && state.selection.ranges.length===1 && state.selection.main.empty) {
      const line=state.doc.lineAt(pos), i=pos-line.from;
      const m=match(line.text.slice(0,i),ch,line.text.slice(i+ch.length),this.plugin.map,
        this.plugin.cfg,this.blocks.at(state.doc,line.number),protectedNode(state,pos),state.selection.main.head>pos+ch.length);
      if(m) {
        const from=line.from+m.from,to=line.from+m.to;
        const original=state.doc.sliceString(from,to);
        const spec={changes:{from,to,insert:m.insert}};
        if(state.selection.main.head===pos+ch.length) spec.selection={anchor:from+m.caret};
        this.dispatch(spec);
        this.last={from,to:from+m.insert.length,insert:m.insert,original};
      }
    }
    this.schedule();
  }
  dispatch(spec) {
    this.view.dispatch({...spec,annotations:[own.of(true),isolateHistory.of('full'),Transaction.userEvent.of('input.alias')]});
  }
  restore() {
    const last=this.last;
    if(!last || this.view.state.doc.sliceString(last.from,last.to)!==last.insert) return false;
    this.last=null;
    this.dispatch({changes:{from:last.from,to:last.to,insert:last.original}});
    return true;
  }
}
class AliasSettings extends PluginSettingTab {
  constructor(app,plugin) { super(app,plugin); this.plugin=plugin; }
  display() {
    const el=this.containerEl, plugin=this.plugin, cfg=plugin.cfg;
    el.empty();
    for(const [field,name] of [['enabled','启用语法别名'],['wiki','双链与嵌入 · 【【 → [[]]'],['math','数学公式 · ￥ → $']]) {
      new Setting(el).setName(name).addToggle(t=>t.setValue(cfg[field]).onChange(v=>{cfg[field]=v;return plugin.save();}));
    }
    new Setting(el).setName('替换延迟（毫秒）').setDesc('输入下一个字符时提前处理上一个符号。')
      .addSlider(s=>s.setLimits(0,500,10).setValue(cfg.delay).setDynamicTooltip().onChange(v=>{cfg.delay=v;return plugin.save();}));
    new Setting(el).setName('符号别名').setDesc('滚动查看全部规则。多个别名用逗号分隔，留空停用。重复时以靠前的规则为准。')
      .addButton(b=>b.setButtonText('恢复默认符号').onClick(async()=>{
        cfg.aliases={...defaults};
        for (const [key,input] of inputs) input.value=cfg.aliases[key];
        await plugin.save();
      }));
    const inputs=new Map();
    const scroll=el.ownerDocument.createElement('div');
    scroll.className='syntax-aliases-scroll';
    scroll.tabIndex=0;
    scroll.setAttribute('role','region');
    scroll.setAttribute('aria-label','符号别名');
    const table=scroll.appendChild(el.ownerDocument.createElement('table'));
    const header=table.createTHead().insertRow();
    for (const title of ['输入符号（可编辑）','替换为']) {
      const th=header.appendChild(el.ownerDocument.createElement('th'));
      th.scope='col';
      th.textContent=title;
    }
    const body=table.createTBody();
    for (const key of Object.keys(defaults)) {
      const row=body.insertRow();
      const input=row.insertCell().appendChild(el.ownerDocument.createElement('input'));
      input.type='text';
      input.spellcheck=false;
      input.placeholder='已停用';
      input.setAttribute('aria-label','替换为 '+key+' 的输入符号');
      input.value=cfg.aliases[key];
      input.addEventListener('input',()=>{
        cfg.aliases[key]=input.value;
        plugin.save();
      });
      inputs.set(key,input);
      const target=row.appendChild(el.ownerDocument.createElement('th'));
      target.scope='row';
      target.textContent=key;
    }
    el.appendChild(scroll);
  }
}
module.exports=class SyntaxAliases extends Plugin {
  async onload() {
    const data=await this.loadData();
    this.cfg={enabled:true,wiki:true,math:true,delay:100,...data,aliases:{...defaults,...data?.aliases}};
    this.map=compile(this.cfg.aliases);
    this.ext=ViewPlugin.define(view=>new Controller(view,this));
    this.registerEditorExtension(this.ext);
    this.addSettingTab(new AliasSettings(this.app,this));
    this.addCommand({id:'toggle',name:'切换语法别名',callback:async()=>{
      this.cfg.enabled=!this.cfg.enabled;await this.save();
      new Notice(this.cfg.enabled?'语法别名已开启':'语法别名已暂停');
    }});
    this.addCommand({id:'restore',name:'撤销上次符号转换',editorCallback:editor=>{
      if(!editor.cm?.plugin(this.ext)?.restore()) new Notice('没有可恢复的转换');
    }});
  }
  save() {this.map=compile(this.cfg.aliases);return this.saveData(this.cfg);}
};
