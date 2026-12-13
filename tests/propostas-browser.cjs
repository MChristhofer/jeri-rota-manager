const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'proposal-review');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true});const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.hostname!=='jeri.test'){
 if(url.href.includes('jspdf'))return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(require.resolve('jspdf/dist/jspdf.umd.min.js'))});
 return route.fulfill({contentType:'text/javascript',body:''});
 }
 const name=url.pathname.slice(1);
 if(name==='supabase-config.js')return route.fulfill({contentType:'text/javascript',body:"window.jeriSupabase={auth:{getUser:async()=>({data:{user:{id:'00000000-0000-4000-8000-000000000001',email:'teste@example.com'}}})},from(){let row;const q={select(){return q},eq(){return q},order(){return q},limit(){return Promise.resolve({data:window.testSaved?[window.testSaved]:[],error:null})},insert(v){row=v;return q},update(v){row=v;return q},single(){window.testSaved={...window.testSaved,...row,id:'12345678-1234-4234-8234-123456789abc'};return Promise.resolve({data:window.testSaved,error:null})}};return q}};"});
 if(name==='auth-guard.js')return route.fulfill({contentType:'text/javascript',body:"document.body.style.visibility='visible';"});
 const file=path.join(root,name);if(!file.startsWith(root)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
 return route.fulfill({body:fs.readFileSync(file),contentType:name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':'text/javascript'});
 });
 await page.goto('http://jeri.test/propostas.html');
 await page.waitForFunction(()=>window.jspdf&&document.querySelectorAll('#serviceList .service').length===1);
 const fill=(name,v)=>page.locator('[name="'+name+'"]').fill(v);
 const set=(i,field,v)=>page.locator('#serviceList .service').nth(i).locator('[data-field="'+field+'"]').fill(v);
 await fill('client','Markus — demonstração');await fill('phone','5585999990000');await fill('validUntil','2030-01-10');await fill('discount','100');
 for(const i of [0,1]){
 if(i)await page.locator('#addService').click();
 await set(i,'title',i?'Transfer de retorno':'Transfer de ida');
 await set(i,'date',i?'2030-01-20':'2030-01-15');await set(i,'people','4');
 await set(i,'origin',i?'Vila de Jericoacoara':'Aeroporto de Fortaleza');await set(i,'destination',i?'Aeroporto de Fortaleza':'Vila de Jericoacoara');
 await set(i,'time',i?'08h00':'10h45 · voo a confirmar');await set(i,'luggage','2 malas grandes e 2 mochilas');await set(i,'amount','950');await set(i,'cost','700');
 const service=page.locator('#serviceList .service').nth(i);
 for(const b of ['Veículo exclusivo','Veículo climatizado','Horário personalizado','Suporte da agência'])await service.locator('input[type=checkbox]').all().then(async inputs=>{for(const input of inputs){if(await input.getAttribute('value')===b)await input.check();}});
 }
 assert.match(await page.locator('#total').innerText(),/1\.800,00/);assert.match(await page.locator('#deposit').innerText(),/900,00/);assert.match(await page.locator('#margin').innerText(),/400,00/);
 await page.locator('#preview').click();await page.locator('#pdfDialog').waitFor({state:'visible'});await page.locator('#closePreview').click();
 const downloadPromise=page.waitForEvent('download');await page.locator('#download').click();const download=await downloadPromise;await download.saveAs(path.join(out,'Jeri_Rota_Proposta_Demonstracao.pdf'));
 await page.waitForFunction(()=>window.testSaved?.payload?.items.length===2);
 const saved=await page.evaluate(()=>window.testSaved);assert.equal(saved.payload.total,180000);assert.equal(saved.payload.depositValue,90000);assert.equal(saved.payload.margin,40000);
 await page.screenshot({path:path.join(out,'formulario-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(out,'formulario-mobile.png'),fullPage:true});
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
