// Run with node --test vocab.test.cjs. No external modules required.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Vocab = require('./vocab.js');

const dir = path.join(__dirname,'vocabs');
const names = fs.readdirSync(dir,{withFileTypes:true})
  .filter(f=>f.isFile() && /^[^.].*\.m(?:d|arkdown)$/i.test(f.name)).map(f=>f.name);
const groups = names.map(n=>Vocab.parse(n,fs.readFileSync(path.join(dir,n),'utf8'))).sort(Vocab.sort);
test('every source has a group, valid cards and independent IDs',()=>{
  assert.ok(names.length,'没有找到任何词表');
  assert.equal(new Set(groups.map(g=>g.name)).size,names.length,'存在同名词组');
  for (const g of groups) {
    assert.deepEqual(g.warnings,[],g.name+' · '+g.warnings.join('，'));
    assert.ok(g.words.length>0,g.name);
    for (const w of g.words) {
      assert.ok(w.jp && w.cn && w.kana && Vocab.speech(w),g.name+':'+w.line);
      assert.equal(w.group,g.name);
    }
  }
  const words=groups.flatMap(g=>g.words);
  assert.equal(new Set(words.map(w=>w.id)).size,words.length);
  console.log(groups.length+' files, '+words.length+' cards, '+groups.reduce((n,g)=>n+g.skipped,0)+' duplicate rows');
});
// The remaining examples must not depend on the user keeping specific lessons or entries.
test('lesson numbers sort numerically and topics remain distinct',()=>{
  const result=['初级1第10课','初级1第2课','形容词','第1课'].map(name=>({name})).sort(Vocab.sort);
  assert.equal(result[0].name,'初级1第2课');
  assert.equal(result[1].name,'初级1第10课');
  assert.equal(Vocab.lesson('第1课'),undefined);
});
test('standard tables, optional fields, language hints and later tables',()=>{
  const {words,warnings}=Vocab.parse('示例.md',`
| 日语 | 假名 | 中文 | 备注 |
| --- | --- | --- | --- |
| coffee | コーヒー | 咖啡 | |
| 東京DisneyLand | とうきょうディズニーランド | 东京迪士尼乐园 | |
| 600 | ろっぴゃく | 六百 | 促音 |
| 直します | なおします | 修正 | |

| 使用场景 | 直します | 修理します |
| --- | --- | --- |
| 纠正发音 | 可以 | 不可以 |

固定句式

| 日语 | 发音 | 含义 |
| --- | --- | --- |
| 何 | なん | 什么 |

| 日语 | 假名（日常月份） | 和风月名 | 中文 |
| --- | --- | --- | --- |
| 一月 | いちがつ | むつき | 一月 |`);
  assert.deepEqual(warnings,[]);
  assert.equal(words.length,6);
  assert.equal(words[0].jp,'コーヒー');
  assert.equal(words[1].jp,'東京ディズニーランド');
  assert.match(words[2].note,/促音/);
  assert.match(words[3].note,/纠正发音/);
  assert.equal(words[4].section,'固定句式');
  assert.equal(words[4].cn,'什么');
  const month=words[5];
  assert.equal(month.cn,'一月'); assert.match(month.note,/むつき/);
});
test('matrix and ordinal tables are fully expanded without duplicates',()=>{
  const {words:list}=Vocab.parse('示例.md',`
| | こ系列 | そ系列 | あ系列 | ど系列 |
| --- | --- | --- | --- | --- |
| 物、人 | この | その | あの | どの |

| 数量 | ～つ | ～本 | ～人 |
| --- | --- | --- | --- |
| 2 | ふたつ | にほん | ふたり |
| 6 | むっつ | ろっぽん | ろくにん |
| 10 | とお | じゅっぽん | じゅうにん |
| 几 | いくつ | なんぼん | なんにん |

| 数量 | 含义 | 顺序 | 含义 |
| --- | --- | --- | --- |
| 二つ（ふたつ） | 两个 | 二回目（にかいめ） | 第二次 |`);
  assert.ok(list.some(w=>w.jp==='この'&&w.note.includes('后接名词')));
  assert.deepEqual(list.filter(w=>w.jp==='二つ').map(w=>w.cn),['两个']);
  for (const [jp,kana] of [['六本','ろっぽん'],['何人','なんにん'],['二回目','にかいめ'],['十','とお']]) {
    assert.ok(list.some(w=>w.jp===jp && w.kana===kana),jp);
  }
});
test('new Markdown files work without any lesson list, with malformed rows reported',()=>{
  const g=Vocab.parse('追加.md','| 日文 | 假名 | 汉语 |\n|:---|---|---:|\n| | ことば | 词语 |\n| |  | |\n| 水 | みず | |\n');
  assert.equal(g.name,'追加');
  assert.equal(g.words[0].jp,'ことば');
  assert.equal(g.warnings.length,1);
  assert.equal(Vocab.speech({kana:'～よみます（よむ）／よみます（よむ）'}),'よみます');
  assert.equal(Vocab.parseText('1,雨,あめ,雨')[0][0],'初级1第1课');
  assert.deepEqual(Vocab.parseText('自选\nあめ,雨'),[['自选','あめ','あめ','雨']]);
});
