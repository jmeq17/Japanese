// Shared by the browser and the parser tests. A group ID is always the file stem.
const Vocab = (() => {
  const lesson = name => /^初级1第(\d+)课$/.exec(name)?.[1];
  const label = name => lesson(name) ? '第 ' + Number(lesson(name)) + ' 课' : name;
  const collator = new Intl.Collator('zh-CN', { numeric: true });
  const sort = (a, b) => Number(!!lesson(b.name)) - Number(!!lesson(a.name))
    || collator.compare(a.name, b.name);

  function clean(text) {
    return text.replace(/<br\s*\/?>/gi, ' ').replace(/\\([|~])/g, '$1')
      .replace(/\*\*/g, '').replace(/^[ー~〜]/, '～').replace(/[~〜]/g,'～').trim();
  }
  const compact = text => clean(text).replace(/[\s。]+/g, '');
  function key(group, jp, kana) {
    return JSON.stringify([group, compact(jp || kana), compact(kana)]);
  }
  function japanese(raw, kana) {
    if (!raw) return kana;
    if (!/[a-z]/.test(raw)) return raw;
    // Keep the original foreign-language mnemonic on the answer, never as the question.
    if (raw.startsWith('ABC ')) return 'ABC' + kana.replace(/^エービーシー/, '');
    if (/[一-龯]/.test(raw)) {
      const loan = kana.match(/[ァ-ヺー・]+/);
      if (loan) return raw.replace(/[A-Za-z]+/, loan[0]);
    }
    return kana;
  }
  function card(group, jp, kana, cn, note = '', line = 0) {
    jp = clean(jp); kana = clean(kana || jp); cn = clean(cn);
    const display = japanese(jp, kana);
    const hint = jp && jp !== display ? jp.replace(/^～?-/,'') : '';
    return { group, jp:display, kana, cn, note:clean(note), hint, line,
      id:key(group, jp, kana) };
  }

  const split = line => line.trim().replace(/^\|/,'').replace(/\|$/,'')
    .split(/(?<!\\)\|/).map(cell => cell.trim());
  const divider = cells => cells.length >= 2 && cells.every(s => /^:?-+:?$/.test(s));
  const digits = '〇一二三四五六七八九十';
  const counters = {つ:'个',個:'个（小件物品）',冊:'册',本:'支（细长物品）',人:'个人',枚:'张',台:'台',回:'次'};
  function counter(number, unit) {
    const howMany = number === '几';
    let jp = (howMany ? '何' : digits[number] || number) + unit;
    if (unit === 'つ') {
      if (howMany) jp = '幾つ';
      else if (number === '10') jp = '十';
    }
    const qty = howMany ? '几' : number==='2' ? '两' : digits[number] || number;
    return [jp, qty + (counters[unit] || unit)];
  }
  function parse(filename, text) {
    const name = filename.replace(/\.(md|markdown)$/i,'').normalize('NFC');
    const words = new Map(), warnings = [], comparisons = [];
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    let header, type, row = 0, skipped = 0, section='';
    function add(jp, kana, cn, note) {
      if (!kana || !cn) {
        warnings.push('第 ' + row + ' 行缺少假名或中文'); return;
      }
      const word = card(name,jp,kana,cn,note,row);
      word.section = section;
      const existing = words.get(word.id);
      if (existing && compact(existing.cn) === compact(word.cn)) {
        skipped++; return;
      }
      if (existing) word.id = JSON.stringify([name,compact(jp || kana),compact(kana),compact(cn)]);
      words.set(word.id,word);
    }
    for (let i=0; i<lines.length; i++) {
      row = i + 1;
      const line = lines[i].trim();
      if (!line.includes('|')) {
        if (line && !line.startsWith('[[')) section=line.replace(/^#+\s*/,'');
        header = null; continue;
      }
      const cells = split(line);
      if (!cells.some(Boolean) || divider(cells)) continue;
      if (divider(split(lines[i+1] || ''))) {
        header = cells;
        if (/^日[语文]$/.test(header[0])) type = 'word';
        else if (header[1] === 'こ系列') type = 'pointer';
        else if (header[0] === '数量' && header[2] === '顺序') type = 'order';
        else if (header[0] === '数量') type = 'counter';
        else if (header[0] === '使用场景') type = 'comparison';
        else { type='unknown'; warnings.push('第 ' + row + ' 行的表头无法识别'); }
        i++;
        continue;
      }
      if (!header || type==='unknown') continue;
      if (cells.length!==header.length) {
        warnings.push('第 ' + row + ' 行与表头列数不一致'); continue;
      }
      const [a,b,c,d] = cells;
      switch(type) {
        case 'word': {
          const index = header.findIndex(h=>/^(中文|含义|汉语|释义)$/.test(h));
          if (index<0) { warnings.push('第 ' + row + ' 行没有中文列'); break; }
          const note = cells.map((s,j)=>j>=2 && j!==index && s ? header[j]+' · '+s : '').filter(Boolean).join('　');
          add(a,b,cells[index],note); break;
        }
        case 'pointer': {
          // Each column names a different demonstrative. Keep the class as a hint.
          const patterns = [
            ['这个','那个（近听者）','那个（离双方都远）','哪个'],
            ['这个～','那个～（近听者）','那个～（离双方都远）','哪个～'],
            ['这里','那里（近听者）','那里（离双方都远）','哪里'],
            ['这边','那边（近听者）','那边（离双方都远）','哪边']
          ];
          const p = a.includes('人') ? 1 : a.includes('方向') ? 3 : a.includes('场所') ? 2 : 0;
          cells.slice(1).forEach((kana,j)=>{
            if (kana) add(kana,kana,patterns[p][j]+' · '+a,header[j+1]+(p===1?'，后接名词':''));
          });
          break;
        }
        case 'counter':
          cells.slice(1).forEach((kana,j)=>{
            const unit = header[j+1].replace(/^[～〜~]/,'');
            const [jp,cn] = counter(a,unit);
            add(jp,kana,cn);
          });
          break;
        case 'order':
          for (const [form,meaning] of [[a,b],[c,d]]) {
            const match = form.match(/^(.+?)[（(](.+)[）)]$/);
            if (match) add(match[1],match[2],meaning);
            else warnings.push('第 ' + row + ' 行的数词无读音');
          }
          break;
        case 'comparison': comparisons.push({header, cells}); break;
      }
    }
    // Usage tables are explanatory material, not Japanese/reading/translation triples.
    for (const word of words.values()) {
      const examples = comparisons.filter(r=>r.header.slice(1).some(h=>word.jp.startsWith(h)));
      if (examples.length) {
        const cols = examples[0].header.slice(1);
        word.note = cols.map((h,i)=>h+' 可用于'+examples.filter(r=>r.cells[i+1]==='可以')
          .map(r=>r.cells[0]).join('、')).join('。');
      }
    }
    if (!words.size) warnings.push('未找到可练习的词条');
    return {name, words:[...words.values()], skipped, warnings};
  }
  function legacyName(name) {
    const n = String(name).trim().match(/^(?:第\s*)?(\d+)(?:\s*课)?$/);
    return n ? '初级1第'+Number(n[1])+'课' : String(name).trim();
  }
  function parseText(input) {
    const lines = input.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const fields = s=>s.split(s.includes('\t')?'\t':',').map(x=>x.trim());
    const first = fields(lines[0]||'');
    const old = first.length>=4 && lesson(legacyName(first[0]));
    if (!lines.length || (!old && (first.length!==1 || lines.length<2))) throw Error('首行填组名，下一行起填日语、假名和中文。');
    const target = old ? '' : legacyName(lines.shift());
    return lines.map((line,i)=>{
      const parts = fields(line);
      const group = old ? legacyName(parts.shift()) : target;
      if (parts.length===2) parts.splice(1,0,parts[0]);
      const [jp,kana,...cn] = parts;
      if (!group || !jp || !cn.join(',')) throw Error('第 '+(i+(old?1:2))+' 行不完整');
      return [group,jp,kana||jp,cn.join(',')];
    });
  }
  function speech(word) {
    return word.kana.split(/[／/]/)[0].replace(/[（(][^）)]*[）)]/g,'')
      .replace(/[「」～〜~\s]/g,'').replace(/^ー/,'');
  }
  return {parse,parseText,card,key,lesson,label,sort,legacyName,speech};
})();
if (typeof module!=='undefined') module.exports=Vocab;
