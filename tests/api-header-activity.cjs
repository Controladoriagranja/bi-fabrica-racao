// Pass the local jsdom package path; no real API calls.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {JSDOM}=require(path.resolve(process.argv[2]));
const root=path.resolve(__dirname,'..');
(async()=>{
  for(const page of fs.readdirSync(root).filter(f=>f.endsWith('.html'))){
    const html=fs.readFileSync(path.join(root,page),'utf8');
    if(!html.includes('assets/js/api.js'))continue;
    const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true});
    const ctx=dom.getInternalVMContext(),w=dom.window;
    vm.runInContext(fs.readFileSync(path.join(root,'assets/js/api.js'),'utf8'),ctx);
    assert.equal(w.document.querySelector('#apiFilterProgress').classList.contains('hidden'),true,'space reserved before first request: '+page);
    vm.runInContext(`
      const finishes=[];
      requestApi=(endpoint,params,options)=>new Promise((resolve,reject)=>{
        finishes.push({resolve,reject});
        const abort=()=>reject(new DOMException('Cancelled','AbortError'));
        options.signal?.addEventListener('abort',abort,{once:true});
        if(options.signal?.aborted)abort();
      });
      window.first=apiGet('/test'); window.second=apiGet('/test');
      window.failSecond=second.catch(error=>error.message);
      window.tasks=finishes;
    `,ctx);
    const notice=w.document.querySelector('#apiFilterProgress');
    assert.equal(notice.nextElementSibling,w.document.querySelector('.update-meta'),page);
    assert.equal(notice.closest('.page-header')!==null,true,page);
    assert.equal(notice.classList.contains('hidden'),false,page);
    w.tasks[0].resolve({ok:true});await w.first;
    assert.equal(notice.classList.contains('hidden'),false,page);
    w.tasks[1].reject(Error('simulated failure'));assert.equal(await w.failSecond,'simulated failure');
    assert.equal(notice.classList.contains('hidden'),true,page);
    assert.equal(w.document.querySelectorAll('#apiFilterProgress').length,1,page);
    vm.runInContext('const done=ApiActivity.begin();done();done();',ctx);
    assert.equal(notice.classList.contains('hidden'),true,page);
    vm.runInContext(`
      window.abortController=new AbortController();
      window.cancelled=apiGet('/cancel',{}, {signal:abortController.signal}).catch(error=>error.name);
      window.other=apiGet('/other');
      abortController.abort();
    `,ctx);
    assert.equal(await w.cancelled,'AbortError');
    assert.equal(notice.classList.contains('hidden'),false,'peer still pending: '+page);
    w.tasks[3].resolve({ok:true});await w.other;
    assert.equal(notice.classList.contains('hidden'),true,page);
    vm.runInContext(`
      window.alreadyCancelled=apiGet('/pre-aborted',{}, {signal:abortController.signal}).catch(error=>error.name);
    `,ctx);
    assert.equal(await w.alreadyCancelled,'AbortError');
    assert.equal(notice.classList.contains('hidden'),true,page);
    vm.runInContext('window.dispatchEvent(new Event("resize"))',ctx);
    assert.equal(w.document.querySelectorAll('#apiFilterProgress').length,1,page);
    dom.window.close();
  }
  console.log('PASS: seven pages; initial space reservation, concurrent requests, errors, cancellation, pre-aborted requests, resize and idempotent completion.');
})().catch(error=>{console.error(error);process.exitCode=1;});
