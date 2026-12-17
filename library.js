const Library = (() => {
  const folder = new URL('./vocabs/',location.href);
  const isFile = location.protocol === 'file:';
  const cacheKey='nihongo:source:1';
  const md = name => typeof name==='string' && /^[^./\\][^/\\]*\.(md|markdown)$/i.test(name);
  const read = (key, fallback=null) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  };
  function write(key,value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  }
  async function request(url) {
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(), 8000);
    try {
      const res = await fetch(url,{cache:'no-store',signal:controller.signal});
      if (!res.ok) throw Error('HTTP ' + res.status);
      return await res.text();
    } finally { clearTimeout(timer); }
  }
  async function filenames() {
    // Pages publishes an explicit file list. Keep directory discovery for simple
    // local servers that don't run the build.
    try {
      const list = JSON.parse(await request('files.json'));
      if (Array.isArray(list) && list.length && list.every(md)) return [...new Set(list)];
    } catch { /* No manifest on a basic directory server. */ }
    try {
      const listing = new DOMParser().parseFromString(await request(folder),'text/html');
      const names = [];
      for (const link of listing.querySelectorAll('a[href]')) {
        const url = new URL(link.getAttribute('href'), folder);
        if (url.origin!==folder.origin || !url.pathname.startsWith(folder.pathname)) continue;
        const name = decodeURIComponent(url.pathname.slice(folder.pathname.length));
        if (md(name)) names.push(name);
      }
      if (names.length) return [...new Set(names)];
    } catch { /* No directory index on GitHub Pages. */ }
    throw Error('文件清单不可用');
  }
  async function fromServer(cache) {
    const names = await filenames();
    const pending = [...names], files = Object.create(null), issues = [];
    async function worker() {
      while (pending.length) {
        const name = pending.shift();
        try {
          const text = await request(new URL(encodeURIComponent(name),folder));
          if (/^\s*<(?:!doctype|html)/i.test(text)) throw Error('收到网页');
          files[name]=text;
        } catch {
          const saved = cache?.mode==='server' && cache.files[name];
          if (saved) files[name]=saved;
          issues.push(name+(saved ? ' 读取失败，暂用缓存' : ' 读取失败'));
        }
      }
    }
    await Promise.all(Array.from({length:6},worker));
    if (!Object.keys(files).length) throw Error('没有可用的 Markdown 文件');
    return {mode:'server',files,issues};
  }
  async function load(force=false) {
    const cache=read(cacheKey);
    if (isFile || (!force && cache?.mode==='folder')) {
      return cache || {mode:'folder',files:{},issues:[]};
    }
    try {
      const result = await fromServer(cache);
      if (!force && cache?.mode==='server') result.local=cache.local;
      return result;
    } catch {
      if (cache && !force) return {...cache,offline:true};
      throw Error('无法读取 ./vocabs/，请检查静态服务或选择本地词表。');
    }
  }
  async function fromFiles(input, current, replace) {
    const entries = [...input].filter(f=>md(f.name) &&
      (!replace || !f.webkitRelativePath || f.webkitRelativePath.split('/').length===2));
    if (!entries.length) throw Error('没有找到 Markdown 文件。');
    const files = Object.fromEntries(await Promise.all(entries.map(async f=>[f.name,await f.text()])));
    for (const [name,text] of Object.entries(files)) {
      if (!Vocab.parse(name,text).words.length) throw Error(name+' 没有可用词条，已保留当前词库。');
    }
    return replace ? {mode:'folder',files,issues:[]} :
      {...current,local:{...current.local,...files}};
  }
  function combine(source, extras=[]) {
    const warnings=[...(source.issues||[])], byName=new Map();
    for (const [filename,text] of Object.entries({...source.files,...source.local})) {
      if (!md(filename) || typeof text!=='string') throw Error('无效的词表');
      const g=Vocab.parse(filename,text);
      byName.set(g.name,g);
      warnings.push(...g.warnings.map(w=>filename+' · '+w));
    }
    for (const [name,jp,kana,cn] of extras) {
      if (!byName.has(name)) byName.set(name,{name,words:[],skipped:0,warnings:[]});
      const list=byName.get(name).words, word=Vocab.card(name,jp,kana,cn);
      if (!list.some(w=>w.id===word.id)) list.push(word);
    }
    return {groups:[...byName.values()].sort(Vocab.sort),warnings};
  }
  return {load,combine,fromFiles,read,write,isFile,cacheKey};
})();
