'use strict';
const $ = id => document.getElementById(id);
const icons = {
  cards:'M5 17 2 6l11-3 1 3M9 7h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM11 12h7m-7 4h4',
  book:'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
  bookmark:'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4z',
  chart:'M3 21V12h4v9ZM10 21V3h4v18ZM17 21V8h4v13Z',
  settings:'M10 2h4l.7 2.5 2.2 1.2 2.6-.6 2 3.6-1.9 1.9v2.8l1.9 1.9-2 3.6-2.6-.6-2.2 1.2L14 22h-4l-.7-2.5-2.2-1.2-2.6.6-2-3.6 1.9-1.9v-2.8L2.5 8.7l2-3.6 2.6.6 2.2-1.2zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  layers:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  down:'m6 9 6 6 6-6',shuffle:'M3 6h2q3 0 5 3l4 6q2 3 5 3h2m-3-3 3 3-3 3M3 18h2q3 0 5-3m4-6q2-3 5-3h2m-3-3 3 3-3 3',
  order:'M8 6h13M8 12h13M8 18h13M3 6h.2M3 12h.2M3 18h.2',
  headphones:'M3 14v-2a9 9 0 1 1 18 0v2M3 14q0-1 1-1h3v8H5q-2 0-2-2zM21 14q0-1-1-1h-3v8h2q2 0 2-2z',
  volume:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  undo:'M9 5 3 11l6 6M3 11h11q7 0 7 8',skip:'M5 5v14l11-7zM19 5v14',
  eye:'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  x:'M5 5l14 14M19 5 5 19',dash:'M5 12h14',check:'m4 12 5 5L20 6',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',refresh:'M20 4v6h-6M4 20v-6h6m10-4A8 8 0 0 0 5 7m-1 7a8 8 0 0 0 15 3',
  folder:'M3 19V5h7l2 3h9v11z'
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('class','symbol'); svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',icons[name]); svg.append(path);
  return svg;
}
document.querySelectorAll('i[data-icon]').forEach(el=>el.append(icon(el.dataset.icon)));
function node(tag, cls='', value) {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (value!==undefined) el.textContent=value;
  return el;
}
function btn(label,fn,cls='secondary',symbol) {
  const el=node('button',cls,label);
  if (symbol) el.prepend(icon(symbol));
  el.onclick=fn; return el;
}
function iconBtn(name,title,fn) {
  const b=btn('',fn,'icon',name);
  b.title=title; b.setAttribute('aria-label',title); return b;
}
function pressed(el,on) { el.setAttribute('aria-pressed',String(on)); }
let toastTimer;
function toast(msg) {
  const el=$('toast');
  (document.querySelector('dialog[open]')||document.body).append(el);
  el.hidden=false; el.textContent=msg;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.hidden=true,3100);
}
const storage='nihongo:practice:2';
function defaults() {
  return {mode:'jp',auto:false,rate:.8,filter:'all',random:true,selection:null,stats:{},stars:[],extras:[],round:null};
}
function legacy(data,includeWords=false) {
  const s=defaults();
  s.auto=!!data.audioPrefs?.auto;
  s.rate=Number(data.audioPrefs?.rate)||.8;
  if (Array.isArray(data.selected)) s.selection=data.selected.map(Vocab.legacyName);
  for (const [key,val] of Object.entries(data.stats||{})) {
    try {
      const [group,jp,kana]=JSON.parse(key);
      s.stats[Vocab.key(Vocab.legacyName(group),jp,kana)]=val;
    } catch { /* Ignore malformed legacy entries. */ }
  }
  if (includeWords && Array.isArray(data.words)) s.extras=data.words.map(([name,...rest])=>[Vocab.legacyName(name),...rest]);
  return s;
}
let state=Library.read(storage) || legacy(Library.read('mn-v1',{}));
let source, groups=[], allWords=[], wordsById=new Map(), byName=new Map(), warnings=[];
let round, shown=false, undoStack=[], tab='wrong', ready=false, currentView='practice', draft;
let persistError=false;
function save() {
  state.round=round;
  if(!Library.write(storage,state)) {
    persistError=true; showSource();
  }
}
function showSource() {
  const mode=source.mode==='folder'?'本地文件':source.offline?'离线缓存':'vocabs 目录';
  const summary=groups.length+' 个词组 · '+allWords.length+' 张卡片';
  $('source').textContent=summary;
  $('sourceInfo').textContent=mode+' · '+summary+(source.local?' · 含本地文件':'');
  $('warnings').hidden=!warnings.length;
  $('warningList').textContent=warnings.join('\n');
  const notice=[persistError?'当前浏览器无法保存全部数据，请及时导出备份。':'',
    source.offline?'暂时无法连接词表，正在使用上次的缓存。':'',
    warnings.length?'有 '+warnings.length+' 条读取提示，可在设置中查看。':''].filter(Boolean).join(' ');
  $('notice').hidden=!notice; $('notice').textContent=notice;
}
function install(data, resume=false) {
  const parsed=Library.combine(data,state.extras);
  source=data;
  groups=parsed.groups;warnings=parsed.warnings;
  allWords=groups.flatMap(g=>g.words);
  wordsById=new Map(allWords.map(w=>[w.id,w]));
  byName=new Map(groups.map(g=>[g.name,g]));
  if (Object.keys(data.files).length || data.local) {
    if (!Library.write(Library.cacheKey,data)) persistError=true;
  }
  const eligible=groups.filter(g=>g.words.length);
  state.selection=(state.selection||[]).filter(n=>byName.has(n));
  if (!state.selection.length && eligible.length) state.selection=[eligible[0].name];
  const previous=state.round;
  const pool=selectedWords();
  const allowed = new Set(pool.map(w=>w.id));
  // A changed file can add or remove cards. Resume only if this deck still matches.
  if (resume && previous?.ids?.length && previous.index<=previous.ids.length &&
      previous.ids.every((id,i)=>wordsById.has(id) && (i<previous.index || allowed.has(id))) &&
      [...allowed].every(id=>previous.ids.includes(id))) {
    round=previous;shown=false;undoStack=[];
  } else newRound(!state.round);
  showSource();
  $('autoSpeak').checked=state.auto; $('speechRate').value=String(state.rate);
  ready=true; $('loading').hidden=true;
  save(); navigate();
}
async function reload(force=false) {
  $('reload').disabled=true;
  try {
    const data=await Library.load(force);
    install(data,true);
    if(force) toast('已读取 '+groups.length+' 个词组');
  } catch(e) {
    if (!ready) install({mode:'server',files:{},issues:[e.message]},true);
    else toast(e.message);
  } finally { $('reload').disabled=Library.isFile; }
}

// A round has no duplicate draws. Weak cards move toward the front of the next shuffle.
const debt = w => state.stats[w.id]?.debt || 0;
function filterWords(words, filter) {
  if (filter==='wrong') return words.filter(w=>debt(w)>0);
  if (filter==='stars') {
    const ids=new Set(state.stars);
    return words.filter(w=>ids.has(w.id));
  }
  return words;
}
function selectedWords() {
  return filterWords(state.selection.flatMap(name=>byName.get(name)?.words||[]),state.filter);
}
function direction() { return state.mode==='mix' ? (Math.random()<.5?'jp':'cn') : state.mode; }
function newRound(initial=false) {
  const pool=selectedWords();
  let ids=pool.map(w=>w.id);
  if (state.random) {
    // Use the opening greeting from the first lesson as a first-visit card.
    const first=initial && !Object.keys(state.stats).length && groups[0]?.name===pool[0]?.group
       && pool.find(w=>w.group===pool[0].group && w.section==='固定句式');
    ids=pool.map(w=>({id:w.id,rank:w===first?-1:-Math.log(1-Math.random())/(1+Math.min(12,debt(w))*3)}))
      .sort((a,b)=>a.rank-b.rank).map(w=>w.id);
  }
  round={ids,index:0,dir:direction(),counts:{good:0,hard:0,bad:0,skip:0}};
  shown=false;undoStack=[];
}
const current = () => wordsById.get(round?.ids[round.index]);
function start(selection=state.selection,filter=state.filter) {
  state.selection=selection;
  state.filter=filter;
  newRound();save();
  if(location.hash!=='#practice') location.hash='practice';
  else navigate();
}
function advance(score) {
  const w=current();
  if (!w || (score!=='skip'&&!shown)) return;
  stop();
  const prior=state.stats[w.id];
  undoStack.push({prior,score,id:w.id,dir:round.dir});
  if (score!=='skip') {
    const rec=prior?{...prior}:{good:0,hard:0,bad:0,debt:0};
    rec[score]++;
    rec.debt=Math.max(0,rec.debt+{bad:3,hard:1,good:-2}[score]);
    state.stats[w.id]=rec;
  }
  round.counts[score]++;round.index++;round.dir=direction();shown=false;
  save();showCard(true);
}
function undo() {
  const item=undoStack.pop();if(!item)return;
  if (item.prior) state.stats[item.id]=item.prior;
  else delete state.stats[item.id];
  round.index--; round.counts[item.score]--; round.dir=item.dir;
  shown=item.score!=='skip'; save(); showCard();
}
function toggleStar(w,button) {
  const had=state.stars.includes(w.id);
  state.stars=had ? state.stars.filter(id=>id!==w.id) : [...state.stars,w.id];
  pressed(button,!had); save();
  toast(had?'已取消收藏':'已加入「复习 · 我的收藏」');
}
function empty(title,text,actions) {
  $('empty').hidden=false;$('deck').hidden=true;
  $('emptyTitle').textContent=title;$('emptyText').textContent=text;
  $('emptyBtns').replaceChildren(...actions);
}
function showCard(play=false) {
  stop();
  const w=current(), n=round.ids.length;
  $('wrong').checked=state.filter==='wrong';
  $('shuffle').replaceChildren(icon(state.random?'shuffle':'order'),node('span','',state.random?'随机顺序':'顺序练习'));
  $('groupLabel').textContent=state.filter==='stars'?'我的收藏':state.selection.length===1?
    Vocab.label(state.selection[0]):state.selection.length ? '已选 '+state.selection.length+' 组':'选择词组';
  document.querySelectorAll('[data-mode]').forEach(b=>pressed(b,b.dataset.mode===state.mode));
  if (!allWords.length) {
    return empty('从你的词表开始',Library.isFile?'请选择 vocabs 文件夹，或一次选中多个 Markdown 文件。浏览器会记住你选过的词表。':'暂未读取到词表，可以重新读取或选择本地文件。',
      [btn('选择文件夹',()=>$('dir').click(),'primary','folder'),btn('选择 .md 文件',()=>$('files').click()),...(!Library.isFile?[btn('重新读取',()=>reload(true))]:[])]);
  }
  if (!n) {
    const message=state.filter==='stars'?'还没有收藏':state.filter==='wrong'?'当前范围没有错词':'请选择词组';
    return empty(message,'可以切换练习范围，或回到普通练习。',[btn('普通练习',()=>start(state.selection,'all'),'primary'),btn('选择词组',picker)]);
  }
  if (!w) {
    const c=round.counts;
    const actions=[btn('再来一轮',()=>start(),'primary'),btn('更换词组',picker)];
    if (state.filter!=='all') actions.push(btn('普通练习',()=>start(state.selection,'all')));
    if (undoStack.length) actions.push(btn('撤销',undo,'plain','undo'));
    return empty('本轮已完成','认识 '+c.good+'　模糊 '+c.hard+'　不认识 '+c.bad+'　跳过 '+c.skip,actions);
  }
  $('empty').hidden=true;$('deck').hidden=false;
  $('counter').textContent=round.index+1;
  $('total').textContent=n;
  $('progress').max=n;$('progress').value=round.index+1;
  $('sourceGroup').hidden=state.selection.length===1 && state.filter==='all' && state.mode!=='mix';
  $('sourceGroup').textContent=[Vocab.label(w.group),state.filter==='wrong'?'错词复习':'',state.mode==='mix'?(round.dir==='jp'?'日译中':'中译日'):''].filter(Boolean).join(' · ');
  $('undo').disabled=!undoStack.length;
  pressed($('star'),state.stars.includes(w.id));
  const listen=round.dir==='listen', cn=round.dir==='cn';
  const prompt=cn?w.cn:w.jp;
  $('prompt').textContent=listen&&!shown?'':prompt;
  $('prompt').lang=cn?'zh-CN':'ja';
  $('prompt').classList.toggle('long',prompt.length>9);
  const mobile=matchMedia('(max-width:640px)').matches;
  const max=mobile?60:78;
  const length=Math.ceil(Array.from(prompt).reduce((n,c)=>n+(/[ -~]/.test(c)?.55:1),0));
  const area=Math.min(innerWidth-(mobile?32:64),840)*.8;
  const size=Math.max(mobile?21:25,Math.min(cn?max*.7:max,Math.floor(area/(Math.min(length,mobile?12:23)*1.08))));
  $('prompt').style.setProperty('--size',size+'px');
  $('listen').hidden=!listen||shown;
  $('speakWord').disabled=!canSpeak||(cn&&!shown);
  $('speakWord').title=cn&&!shown?'显示答案后可朗读':'朗读日语';
  $('card').classList.toggle('open',shown);
  $('solution').hidden=!shown;$('reveal').hidden=shown;$('ratings').hidden=!shown;
  $('reading').textContent=shown&&w.jp!==w.kana?w.kana:'';
  $('translation').lang=cn?'ja':'zh-CN';
  $('translation').textContent=shown?(cn?w.jp:w.cn):'';
  $('notes').textContent=shown?[w.hint,w.note].filter(Boolean).join('\n'):'';
  if (play && (listen || state.auto && !cn)) speak(w,true);
}
function reveal() {
  if (shown||!current()) return;
  shown=true;showCard();
  if (state.auto&&round.dir==='cn') speak(current(),true);
}

// Audio is optional. Always speak a single kana form, not the whole note or a Chinese prompt.
const canSpeak='speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let voice, speech;
function voices() {
  if (!canSpeak) {
    $('speechStatus').textContent='此浏览器不支持语音朗读。';
    $('autoSpeak').disabled=$('speechRate').disabled=true;
    document.querySelector('[data-mode="listen"]').disabled=true;
    if (state.mode==='listen') state.mode='jp';
    return;
  }
  const japanese=speechSynthesis.getVoices().filter(v=>/^ja(-|_|$)/i.test(v.lang));
  voice=japanese.find(v=>v.localService)||japanese[0];
  $('speechStatus').textContent=voice?'日语语音 · '+voice.name:'将请求系统日语语音。如果没有声音，请安装日语语音包。';
}
function stop() {
  if (speech) { speech=null; speechSynthesis.cancel(); }
  $('speakWord').classList.remove('speaking');
}
function speak(w,automatic=false) {
  if (!canSpeak || !w) return toast('当前设备无法朗读');
  stop();
  const u=new SpeechSynthesisUtterance(Vocab.speech(w)); speech=u;
  u.lang='ja-JP';u.rate=state.rate;if(voice)u.voice=voice;
  u.onstart=()=>{if(speech===u)$('speakWord').classList.add('speaking');};
  u.onend=()=>{if(speech===u){speech=null;$('speakWord').classList.remove('speaking');}};
  u.onerror=()=>{if(speech===u){u.onend();toast(automatic?'请点击喇叭播放日语':'未能朗读，请检查日语语音包。');}};
  try { speechSynthesis.speak(u); } catch { u.onerror(); }
}
function modal(id) {
  stop();
  const dialog=$(id);
  dialog.showModal();
  dialog.querySelector('.scroll').scrollTop=0;
}
function partition(render) {
  const frag=document.createDocumentFragment();
  for (const lesson of [true,false]) {
    const list=groups.filter(g=>!!Vocab.lesson(g.name)===lesson);
    if (list.length) frag.append(...render(list,lesson,lesson?'初级 Ⅰ':'专项词汇'));
  }
  return frag;
}
function picker() {
  if (!groups.length) return settings(true);
  draft=new Set(state.selection);
  $('choices').replaceChildren(partition((list,lesson,title)=>{
    const grid=node('div',lesson?'grid':'grid topic');
    for(const group of list) {
      const name=group.name;
      const b=btn(lesson?String(Number(Vocab.lesson(name))):name,()=>{
        if(draft.has(name))draft.delete(name);else draft.add(name);
        updatePicker();
      },'choice');
      if (!lesson)b.append(node('small','',group.words.length));
      b.dataset.group=name;
      b.disabled=!group.words.length;
      b.title=b.ariaLabel=Vocab.label(name)+' · '+group.words.length+' 词';
      grid.append(b);
    }
    return [node('h3','',title),grid];
  }));
  updatePicker();modal('picker');
}
function updatePicker() {
  $('choices').querySelectorAll('button').forEach(b=>pressed(b,draft.has(b.dataset.group)));
  const size=[...draft].reduce((sum,name)=>sum+byName.get(name).words.length,0);
  $('selectionInfo').textContent='已选 '+draft.size+' 组 · '+size+' 词';
  $('apply').disabled=!size;
}
function progress(group) {
  const done=group.words.filter(w=>state.stats[w.id]).length;
  const el=node('progress');el.max=group.words.length||1;el.value=done;
  el.setAttribute('aria-label','已练 '+done+' 词');
  return {el,done};
}
function wordList(words,which='') {
  if(!words.length) return node('p','empty',which==='stars'?'点击卡片上的书签即可收藏。':which==='wrong'?'还没有需要复习的错词。':'没有匹配的词条。');
  const root=node('div',which==='detail'?'':'panel');
  let count=0;
  const more=btn('再显示 60 条',batch,'link');
  function batch(){
    more.remove();
    for (const w of words.slice(count,count+60)) {
      const el=node('div','wordRow'), info=node('div','wordInfo');
      const ja=node('b','',w.jp); ja.lang='ja';
      if (which!=='detail') info.append(node('small','meta',Vocab.label(w.group)));
      info.append(ja);
      if (w.jp!==w.kana) info.append(node('small','',w.kana));
      info.append(node('p','',w.cn));
      if(w.note||w.hint)info.append(node('small','',[w.hint,w.note].filter(Boolean).join(' · ')));
      if(which==='wrong') info.append(node('small','','待强化 · '+debt(w)));
      const play=iconBtn('volume','朗读 '+w.jp,()=>speak(w));play.disabled=!canSpeak;
      const star=iconBtn('bookmark','收藏 '+w.jp,()=>{
        toggleStar(w,star);
        if (which==='stars') review();
      });
      pressed(star,state.stars.includes(w.id));
      el.append(info,play,star);root.append(el);count++;
    }
    if(count<words.length) root.append(more);
  }
  batch();return root;
}
function detail(group) {
  $('detailTitle').textContent=Vocab.label(group.name)+' · '+group.words.length+' 词';
  $('detailList').replaceChildren(wordList(group.words,'detail'));
  $('practiceGroup').disabled=!group.words.length;
  $('practiceGroup').onclick=()=>{$('detail').close();start([group.name],'all');};
  modal('detail');
}
function library() {
  const q=$('search').value.trim().toLowerCase();
  if(q) {
    const result=allWords.filter(w=>[w.group,w.jp,w.kana,w.hint,w.cn].some(x=>x.toLowerCase().includes(q)));
    $('catalog').replaceChildren(node('h3','','找到 '+result.length+' 条'),wordList(result));return;
  }
  $('catalog').replaceChildren(partition((list,lesson,title)=>{
    const grid=node('div','grid');
    for (const g of list) {
      const b=btn(Vocab.label(g.name),()=>detail(g),'catalogGroup');
      const p=progress(g);
      b.append(node('small','','已练 '+p.done+' / '+g.words.length),p.el);grid.append(b);
    }
    return [node('h2','',title+' · '+list.length+' 组'),grid];
  }));
}
function review() {
  document.querySelectorAll('[data-filter]').forEach(b=>{
    pressed(b,b.dataset.filter===tab);
    b.textContent=(b.dataset.filter==='wrong'?'错词本':'我的收藏')+' '+filterWords(allWords,b.dataset.filter).length;
  });
  const words=filterWords(allWords,tab);
  if(tab==='wrong') words.sort((a,b)=>debt(b)-debt(a));
  $('reviewStart').disabled=!words.length;
  $('reviewHint').textContent=tab==='wrong'?'不认识 +3，模糊 +1，认识 −2。待强化分数归零后，单词会自动移出错词本。':'收藏的词可单独练习。点击书签即可取消收藏。';
  $('reviewList').replaceChildren(wordList(words,tab));
}
function stats() {
  const entries=allWords.map(w=>state.stats[w.id]).filter(Boolean);
  const sum=key=>entries.reduce((total,r)=>total+r[key],0);
  const good=sum('good'), n=good+sum('hard')+sum('bad');
  $('metrics').replaceChildren(...[['已练词汇',entries.length],['累计练习',n],['认识率',n?Math.round(100*good/n)+'%':'—'],['待强化',entries.filter(r=>r.debt>0).length]].map(([name,value])=>{
    const m=node('div','metric',name);m.append(node('strong','',value));return m;
  }));
  $('groupStats').replaceChildren(...groups.map(g=>{
    const row=node('div','stat'),p=progress(g);
    row.append(node('span','',Vocab.label(g.name)),node('span','spacer'),p.el,node('span','',p.done+' / '+g.words.length));return row;
  }));
}
function navigate() {
  if(!ready)return;
  stop();
  const hash=location.hash.slice(1);
  currentView=['library','review','stats'].includes(hash)?hash:'practice';
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+currentView) a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  document.querySelectorAll('.page').forEach(el=>el.hidden=el.id!==currentView);
  if(currentView==='practice') showCard(state.auto||round.dir==='listen');
  if(currentView==='library') library();
  if(currentView==='review') review();
  if(currentView==='stats') stats();
  window.scrollTo(0,0);
}
function settings(manage=false) {
  modal('options');
  if (manage) $('books').scrollIntoView({block:'start'});
}
function backup() {
  const blob=new Blob([JSON.stringify({version:2,source,state})],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url; a.download='日语刷词-'+new Date().toISOString().slice(0,10)+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function restore(data) {
  const old=data.version!==2;
  if (old && (!Array.isArray(data.words)|| !data.stats)) throw Error('无法识别备份。');
  const next=old ? legacy(data,true) : data.state;
  const dataSource=old?source:data.source;
  if (!dataSource?.files || !next?.stats || !Array.isArray(next.extras) ||
      !Array.isArray(next.stars) || !Array.isArray(next.selection) ||
      !next.extras.every(r=>Array.isArray(r)&&r.length===4&&r.every(v=>typeof v==='string')) ||
      !Object.values(next.stats).every(v=>['good','bad','hard','debt'].every(k=>Number.isFinite(v[k])))) {
    throw Error('备份内容不完整。');
  }
  const {groups:readGroups}=Library.combine(dataSource,next.extras);
  if (!readGroups.length)throw Error('备份为空。');
  if (!confirm('用备份恢复词库、收藏和学习进度？这会覆盖本机当前的记录。'))return;
  state={...defaults(),...next,round:null};
  // A server backup still follows the published vocabulary on the next visit.
  // Backups from an explicitly selected local folder keep using that folder.
  if (!old && (Library.isFile || dataSource.mode!=='server')) dataSource.mode='folder';
  $('options').close();install(dataSource);toast('已恢复备份');
}
function handleFile(id,fn) {
  $(id).onchange=async e=>{
    const input=e.target;
    try { if(input.files.length)await fn(input.files); }
    catch(err) { toast(err.message); }
    finally { input.value=''; }
  };
}

$('choose').onclick=picker;
$('all').onclick=()=>{draft=new Set(groups.filter(g=>g.words.length).map(g=>g.name));updatePicker();};
$('clear').onclick=()=>{draft.clear();updatePicker();};
$('apply').onclick=()=>{$('picker').close();start([...draft],'all');};
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').onclick=()=>dialog.close();
  dialog.onclick=e=>{
    if (e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  };
  dialog.onclose=stop;
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
  if (state.mode===b.dataset.mode)return;
  state.mode=b.dataset.mode;round.dir=direction();shown=false;save();showCard(true);
});
document.querySelectorAll('[data-score]').forEach(b=>b.onclick=()=>advance(b.dataset.score));
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{tab=b.dataset.filter;review();});
$('card').onclick=e=>{if(!e.target.closest('button'))reveal();};
$('reveal').onclick=reveal;
$('undo').onclick=undo;
$('skip').onclick=()=>advance('skip');
$('star').onclick=()=>toggleStar(current(),$('star'));
$('speakWord').onclick=$('listen').onclick=()=>speak(current());
$('autoSpeak').onchange=e=>{
  state.auto=e.target.checked;save();
  if (!state.auto)stop();
  else if(round.dir!=='cn'||shown) speak(current());
};
$('speechRate').onchange=e=>{stop();state.rate=Number(e.target.value);save();};
$('shuffle').onclick=()=>{
  state.random=!state.random;
  const before=round.ids.slice(0,round.index);
  const rest=round.ids.slice(round.index);
  if (state.random) {
    for (let i=rest.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));[rest[i],rest[j]]=[rest[j],rest[i]];
    }
  } else {
    const order=new Map(allWords.map((w,i)=>[w.id,i]));
    rest.sort((a,b)=>order.get(a)-order.get(b));
  }
  round.ids=before.concat(rest);round.dir=direction();shown=false;
  save();showCard(true);
};
$('wrong').onchange=e=>start(state.selection,e.target.checked?'wrong':'all');
$('reviewStart').onclick=()=>start(groups.map(g=>g.name),tab);
$('settings').onclick=()=>{if(ready)settings();};
$('manage').onclick=()=>settings(true);
$('search').oninput=library;
$('backup').onclick=$('export').onclick=backup;
$('restore').onclick=()=>$('backupFile').click();
$('reset').onclick=()=>{
  if(!confirm('确定清空本机的评分、错词本和练习进度？词表和收藏将保留。'))return;
  state.stats={};state.filter='all';newRound();save();navigate();toast('已清空练习记录');
};
$('reload').onclick=()=>{
  if ((source.mode==='folder'||source.local)&&!confirm('切换回 vocabs 目录？本地选取的词表将被替换，学习记录和追加的文本会保留。'))return;
  reload(true);
};
$('openDir').onclick=()=>$('dir').click();
$('openMD').onclick=()=>$('files').click();
$('pickText').onclick=()=>$('textFile').click();
handleFile('textFile',async files=>{$('data').value=await files[0].text();});
handleFile('backupFile',async files=>restore(JSON.parse(await files[0].text())));
for(const id of ['files','dir'])handleFile(id,async files=>{
  const result=await Library.fromFiles(files,source,id==='dir');
  const names=id==='dir'?Object.keys(result.files):[...files].map(f=>f.name).filter(n=>/\.(md|markdown)$/i.test(n));
  state.selection=id==='dir'?[]:[names[0].replace(/\.(md|markdown)$/i,'').normalize('NFC')];
  state.filter='all';
  $('options').close();install(result);
  toast('已载入 '+names.length+' 个本地文件');
});
$('importText').onclick=()=>{
  try {
    const list=Vocab.parseText($('data').value);
    const set=new Set(allWords.map(w=>w.id));let count=0;
    for (const row of list) {
      const id=Vocab.key(row[0],row[1],row[2]);
      if (!set.has(id)) {state.extras.push(row);set.add(id);count++;}
    }
    state.selection=[...new Set(list.map(r=>r[0]))];state.filter='all';
    $('data').value='';$('options').close();install(source);toast('已追加 '+count+' 条，跳过重复 '+(list.length-count)+' 条');
  } catch(e) { toast(e.message); }
};
window.addEventListener('hashchange',navigate);
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
document.addEventListener('keydown',e=>{
  if(!ready || currentView!=='practice'||document.querySelector('dialog[open]')||!current()||
    e.ctrlKey||e.altKey||e.metaKey||e.repeat||e.target.closest('input,textarea,select'))return;
  if (e.code==='Space' && e.target.matches('button:focus-visible'))return;
  const actions={Space:reveal,Digit1:()=>advance('bad'),Digit2:()=>advance('hard'),Digit3:()=>advance('good'),
    ArrowRight:()=>advance('skip'),ArrowLeft:undo,KeyR:()=>$('speakWord').click(),KeyS:()=>$('star').click()};
  if(actions[e.code]) {e.preventDefault();actions[e.code]();}
});
if(canSpeak) speechSynthesis.addEventListener('voiceschanged',voices);
voices();
reload();
if ('serviceWorker' in navigator && window.isSecureContext && !Library.isFile) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{ /* Usable without an offline shell. */ });
}
