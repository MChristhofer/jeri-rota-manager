const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'..','atendimento.js'),'utf8');
const code = source.slice(source.indexOf('  // Documentos são recuperados sob demanda.'),
                          source.indexOf('  // Respostas citadas usam apenas'));
function harness(fetch) {
  const elements = new Map(), revoked = [], created = [];
  const get = id => {
    if (!elements.has(id)) elements.set(id, {hidden:true,open:false,
      addEventListener(){},removeAttribute(key){delete this[key]},
      showModal(){this.open=true},close(){this.open=false}});
    return elements.get(id);
  };
  const ctx = vm.createContext({
    $, fetch, api:'https://example.invalid', Blob, console,
    URL:{createObjectURL(blob){created.push(blob);return 'blob:mock'},revokeObjectURL(url){revoked.push(url)}},
    supabase:{auth:{getSession:async()=>({data:{session:{access_token:'fake-session'}}})}},
  });
  function $(id){return get(id);}
  vm.runInContext('let selected="5588999999999";\n'+code+
    '\nglobalThis.openDoc=openDocumentViewer;globalThis.closeDoc=closeDocumentViewer;globalThis.openImage=openImageViewer;',ctx);
  return {ctx,get,revoked,created};
}
const doc = {id:'uuid',documento_disponivel:true,documento_nome:'voucher.pdf'};
const phone = '5588999999999';
const response = (type,name) => ({ok:true,blob:async()=>new Blob(['test'],{type}),
  headers:{get:()=> "inline; filename*=UTF-8''"+encodeURIComponent(name)}});
test('PDF is authenticated and has preview, open and download controls', async()=>{
  const h = harness(async (url,opts)=>{
    assert.equal(url,'https://example.invalid/central/conversas/'+phone+'/documentos/uuid');
    assert.equal(opts.headers.Authorization,'Bearer fake-session');
    assert.equal(opts.cache,'no-store');
    return response('application/pdf','voucher.pdf');
  });
  await h.ctx.openDoc(doc,phone);
  assert.equal(h.get('documentViewerFrame').src,'blob:mock');
  assert.equal(h.get('documentViewerFrame').hidden,false);
  assert.equal(h.get('documentDownloadLink').download,'voucher.pdf');
  assert.equal(h.get('documentOpenLink').hidden,false);
  h.ctx.closeDoc();
  assert.equal(h.get('documentViewerFrame').src,undefined);
  assert.deepEqual(h.revoked,['blob:mock']);
});
test('Office and text documents are downloaded and never rendered in iframe',async()=>{
  const h = harness(async()=>response('application/octet-stream','arquivo.docx'));
  await h.ctx.openDoc(doc,phone);
  assert.equal(h.get('documentViewerFrame').hidden,true);
  assert.equal(h.get('documentOpenLink').hidden,true);
  assert.equal(h.get('documentDownloadLink').download,'arquivo.docx');
});
test('late response after closing does not leak object URLs',async()=>{
  let complete;
  const h = harness(()=>new Promise(resolve=>{complete=resolve}));
  const pending = h.ctx.openDoc(doc,phone);
  await new Promise(resolve=>setImmediate(resolve));
  h.ctx.closeDoc();
  complete(response('application/pdf','voucher.pdf'));
  await pending;
  assert.equal(h.created.length,0);
  assert.equal(h.get('documentViewer').open,false);
});
test('legacy and unrelated conversation do not fetch',async()=>{
  const h = harness(async()=>{throw Error('unexpected fetch')});
  await h.ctx.openDoc({...doc,documento_disponivel:false},phone);
  await h.ctx.openDoc(doc,'other');
  assert.equal(h.get('documentViewer').open,false);
});
test('expired media displays actionable error, without a preview or download',async()=>{
  const h = harness(async()=>({ok:false,json:async()=>({detail:'Documento expirado. Solicite o reenvio.'})}));
  await h.ctx.openDoc(doc,phone);
  assert.match(h.get('documentViewerStatus').textContent,/Solicite o reenvio/);
  assert.equal(h.get('documentViewerFrame').hidden,true);
  assert.equal(h.get('documentDownloadLink').hidden,true);
});

const image = {id:'image-uuid',imagem_disponivel:true};
test('image viewer uses authenticated route and shows only a safe blob',async()=>{
  const h=harness(async(url,opts)=>{
    assert.equal(url,'https://example.invalid/central/conversas/'+phone+'/imagens/image-uuid');
    assert.equal(opts.headers.Authorization,'Bearer fake-session');
    assert.equal(opts.cache,'no-store');
    return response('image/png','ignored.png');
  });
  await h.ctx.openImage(image,phone);
  assert.equal(h.get('documentViewerImage').src,'blob:mock');
  assert.equal(h.get('documentViewerImage').hidden,false);
  assert.equal(h.get('documentViewerFrame').hidden,true);
  assert.equal(h.get('documentDownloadLink').download,'imagem-jeri-rota.png');
  h.ctx.closeDoc();
  assert.equal(h.get('documentViewerImage').src,undefined);
  assert.deepEqual(h.revoked,['blob:mock']);
});
test('legacy image or other conversation never fetches',async()=>{
  const h=harness(async()=>{throw Error('unexpected fetch')});
  await h.ctx.openImage({...image,imagem_disponivel:false},phone);
  await h.ctx.openImage(image,'other');
  assert.equal(h.get('documentViewer').open,false);
});
test('image errors and unsupported MIME never create an object URL',async()=>{
  for(const res of [
    {ok:false,json:async()=>({detail:'Imagem expirada. Solicite o reenvio.'})},
    response('image/svg+xml','unsafe.svg')]){
    const h=harness(async()=>res);
    await h.ctx.openImage(image,phone);
    assert.equal(h.created.length,0);
    assert.equal(h.get('documentViewerImage').hidden,true);
    assert.equal(h.get('documentDownloadLink').hidden,true);
    assert.ok(h.get('documentViewerStatus').textContent);
  }
});
test('late image response cannot appear after closing, or replace a PDF',async()=>{
  let complete;
  const h=harness(url=>url.includes('/imagens/')?
    new Promise(resolve=>{complete=resolve}):Promise.resolve(response('application/pdf','voucher.pdf')));
  const pending=h.ctx.openImage(image,phone);
  await new Promise(resolve=>setImmediate(resolve));
  await h.ctx.openDoc(doc,phone);
  complete(response('image/png','ignored.png'));
  await pending;
  assert.equal(h.created.length,1);
  assert.equal(h.get('documentViewerImage').hidden,true);
  assert.equal(h.get('documentViewerFrame').hidden,false);
  assert.equal(h.get('documentDownloadLink').download,'voucher.pdf');
});
