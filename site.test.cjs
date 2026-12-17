// Run after python3 serve.py --build. Exercise the actual artifact with no directory index.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const site = path.join(__dirname,'_site');
const source = path.join(__dirname,'vocabs');
const read = file=>fs.readFileSync(path.join(site,file),'utf8');
const manifest = JSON.parse(read('files.json'));
const expected = fs.readdirSync(source,{withFileTypes:true})
  .filter(f=>f.isFile() && /^[^.].*\.(md|markdown)$/i.test(f.name))
  .map(f=>f.name).sort();

test('publish only the site, with all original Markdown files and a current index',()=>{
  assert.deepEqual([...manifest].sort(),expected);
  assert.deepEqual(fs.readdirSync(path.join(site,'vocabs')).sort(),expected);
  for (const file of expected) {
    assert.deepEqual(fs.readFileSync(path.join(site,'vocabs',file)),fs.readFileSync(path.join(source,file)));
  }
  const html=read('index.html');
  for (const [,name] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    assert.ok(fs.existsSync(path.join(site,name)),name);
  }
  for (const file of ['.git','.github','.DS_Store','serve.py','vocab.test.cjs','README.md','手机刷词.command']) {
    assert.ok(!fs.existsSync(path.join(site,file)),file);
  }
  const workers={};
  const scope='https://example.invalid/my-repo/';
  vm.runInNewContext(read('sw.js'),{
    URL, self:{location:scope+'sw.js',registration:{scope},addEventListener:(e,cb)=>workers[e]=cb}
  });
  assert.ok(workers.install && workers.fetch);
  for (const file of ['app.js','vocab.js','library.js']) new vm.Script(read(file),{filename:file});
});

for (const prefix of ['/','/my-repo/']) {
  test('GitHub Pages '+prefix+' loads from files.json, updates and reopens offline',async()=>{
    const location = new URL('https://example.invalid'+prefix+'#practice');
    const store = new Map(), requested = new Set();
    let offline=false;
    const overrides = new Map();
    const context=vm.createContext({
      URL,location,AbortController,setTimeout,clearTimeout,
      localStorage:{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)},
      async fetch(target){
        if(offline)throw Error('offline');
        const url=new URL(target,location);
        const file=decodeURIComponent(url.pathname.slice(prefix.length));
        requested.add(url.pathname);
        if(url.origin!==location.origin || !url.pathname.startsWith(prefix) || file.endsWith('/')) {
          return new Response('',{status:404});
        }
        return new Response(overrides.get(file) ?? read(file));
      }
    });
    const lib=vm.runInContext(read('vocab.js')+'\n'+read('library.js')+'\nLibrary',context);
    const initial=await lib.load();
    assert.deepEqual(Object.keys(initial.files).sort(),expected);
    assert.equal(initial.issues.length,0);
    assert.equal(requested.size,1+expected.length);
    assert.equal(lib.combine(initial).groups.length,expected.length);
    lib.write(lib.cacheKey,initial);

    const added='新 词组#新.md';
    overrides.set('files.json',JSON.stringify([added]));
    overrides.set('vocabs/'+added,'| 日语 | 假名 | 中文 |\n| --- | --- | --- |\n| 雲 | くも | 云 |');
    const update=await lib.load();
    assert.deepEqual(Object.keys(update.files),[added]);
    assert.equal(lib.combine(update).groups[0].words[0].cn,'云');
    lib.write(lib.cacheKey,update);
    offline=true;
    const cached=await lib.load();
    assert.equal(cached.offline,true);
    assert.equal(lib.combine(cached).groups[0].words[0].kana,'くも');
  });
}
