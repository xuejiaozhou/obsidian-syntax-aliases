'use strict';
const defaults = {
  '#':'＃', '>':'》', '-':'－', '+':'＋', '.':'。', '*':'＊', '_':'＿',
  '`':'｀,·,・', '~':'～', '=':'＝', '|':'｜', '\\':'＼', '$':'￥,¥',
  '!':'！', '[':'【', ']':'】', '(':'（', ')':'）', '^':'＾', ':':'：', '{':'', '}':''
};
function compile(aliases) {
  const map = new Map();
  for (const key of Object.keys(defaults)) {
    for (const ch of aliases[key].split(/[,，\s]+/u)) {
      if (Array.from(ch).length === 1 && !map.has(ch) && !Object.hasOwn(defaults,ch)) map.set(ch,key);
    }
  }
  return map;
}
// Cache the block state before each line. Edits invalidate only the suffix.
class Blocks {
  constructor() { this.before = [null,'']; }
  invalidate(line) { this.before.length = Math.min(this.before.length,line+1); }
  at(doc,n) {
    while (this.before.length <= n) {
      const i=this.before.length-1, line=doc.line(i).text;
      let mode=this.before[i];
      const fence=/^\s*(?:>\s*)*(`{3,}|~{3,})(.*)$/.exec(line);
      if (mode==='yaml') { if (/^(---|\.\.\.)\s*$/.test(line)) mode=''; }
      else if (mode) {
        if (fence && fence[1][0]===mode[0] && fence[1].length>=mode.length && !fence[2].trim()) mode='';
      } else if (i===1 && /^---\s*$/.test(line)) mode='yaml';
      else if (fence) mode=fence[1];
      this.before.push(mode);
    }
    return this.before[n];
  }
}
function inlineState(s) {
  let ticks=0, math=false;
  for(let i=0;i<s.length;i++) {
    if (!ticks && s[i]==='\\') { i++; continue; }
    if(s[i]==='`') {
      let j=i+1;
      while(s[j]==='`') j++;
      if(!ticks || ticks===j-i) ticks=ticks?0:j-i;
      i=j-1;
    } else if(!ticks && s[i]==='$') math=!math;
  }
  return {ticks,math};
}
// Return offsets relative to the current line. Include auto-paired closers
// in the same change so the caret can stay between the new delimiters.
function match(left,ch,right,map,opts,block='',protectedCode=false,continued=false) {
  const key=map.get(ch), n=left.length;
  if (!key || block==='yaml' || /(?:^|[^\\])(?:\\\\)*\\$/.test(left)) return;
  const edit=(insert,back=0,ahead=0,caret=insert.length)=>({from:n-back,to:n+ch.length+ahead,insert,caret});
  if (block) {
    if (key===block[0] && /^\s*(?:>\s*)*[`~]*$/.test(left) && !right.trim()) return edit(key);
    return;
  }
  const {ticks,math}=inlineState(left);
  if (key==='`') {
    if (ch==='｀'||ticks||!left||/[\s`]$/.test(left)) return edit(key);
    return;
  }
  if (ticks || protectedCode || (key!==')' && /(?:https?:\/\/|www\.)\S*$/i.test(left))) return;
  const sym=c=>map.get(c)||c;
  const closing=(s,k)=>sym(s[0])===k?1:0;
  const head=left.replace(/^\s*(?:>\s*)*/,'');
  if (key==='$') {
    if(opts.math && (math || !left || /[\s$]$/.test(left))) return edit('$');
    return;
  }
  if (math) {
    if(opts.math && '{}\\'.includes(key)) return edit(key);
    return;
  }
  if ('#>+-'.includes(key)) {
    if (head.split('').every(c=>c===key)) return edit(key);
    return;
  }
  if (key==='.') return /^\d{1,9}$/.test(head)?edit('.'):undefined;
  if (key==='~') {
    if(left.endsWith('~')) return edit('~');
    if(map.get(left.at(-1))==='~') return edit('~~',1);
    return;
  }
  if ('*_=|\\'.includes(key)) return edit(key);
  if (key===':') {
    if (left.endsWith(']') || /(?:^|\|)\s*-{3,}$/.test(left) || /^-{3,}/.test(right)) return edit(':');
    return;
  }
  if (key==='[' && opts.wiki && sym(left.at(-1))==='[') {
    const a=closing(right,']'), b=closing(right.slice(a),']');
    if (continued && !a) return edit('[[',1);
    return edit('[[]]',1,a+b,2);
  }
  if (key==='[' && map.get(left.at(-1))==='!' && /(?:^|\s)$/.test(left.slice(0,-1))) {
    const a=closing(right,']');
    return edit(a?'![]':'![',1,a,2);
  }
  if (key===']' && sym(left.at(-2))==='[' && /^(?:[-+*]|\d+\.)\s+$/.test(head.slice(0,-2)) && /^[ xX-]$/.test(left.at(-1))) {
    return edit('['+left.at(-1)+']',2,closing(right,']'));
  }
  if (key==='!' && /^\s*(?:>\s*)+$/.test(left.slice(0,-1)) && sym(left.at(-1))==='[') {
    const a=closing(right,']');
    return edit(a?'[!]':'[!',1,a,2);
  }
  if (key===']' && /(?:!\[|\[\[|\[!|\[\^)[^\[\]]*\]?$/.test(left)) return edit(']',0,right.startsWith(']')?1:0);
  if (key==='^' && sym(left.at(-1))==='[') {
    const a=closing(right,']');
    return edit(a?'[^]':'[^',1,a,2);
  }
  if (key==='(' && sym(left.at(-1))===']') {
    for(let i=n-2;i>=Math.max(0,n-202);i--) {
      const k=sym(left[i]);
      if(k===']') break;
      if(k==='[') {
        if(sym(left[i-1])==='[') break;
        const a=closing(right,')'), prefix='['+left.slice(i+1,-1)+'](';
        return edit(prefix+(a?')':''),n-i,a,prefix.length);
      }
    }
  }
  if(key===')' && /\[[^\[\]]{0,200}\]\([^)]*$/.test(left)) return edit(')',0,right.startsWith(')')?1:0);
}
