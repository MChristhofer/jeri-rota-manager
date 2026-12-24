const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'atendimento.js'), 'utf8');
const pagination = source.slice(source.indexOf('  // Paginação do inbox:'), source.indexOf('  // Preserva controles de áudio'));
function harness(request) {
  const elements = new Map();
  const get = id => { if (!elements.has(id)) elements.set(id, {}); return elements.get(id); };
  const ctx = vm.createContext({request, URLSearchParams, $: get, setTimeout, clearTimeout,
    renderLeads() {}, document: {querySelector: () => ({})}});
  vm.runInContext(`
    let leads = [], selected = '', selectedContact = null;
    const INBOX_PAGE_SIZE = 100;
    let inboxCursor = null, inboxPageCount = 0, inboxPending = false, inboxGeneration = 0;
    let inboxSearch = '', inboxSearchTimer = null, inboxError = '', inboxLegacy = false;
    ${pagination}
    globalThis.state = () => ({leads, inboxCursor, inboxPending, inboxError, inboxLegacy});
    globalThis.changeSearch = value => { $('search').value = value; searchInbox(); };
    globalThis.refresh = refreshLeads;
  `, ctx);
  return ctx;
}
const row = n => ({telefone_whatsapp: String(n), nome: 'Cliente ' + n});
const cursor = {id: 'cursor', ultima_mensagem_em: '2026-12-12T12:00:00+00:00'};
test('carrega mais de 100, preserva contatos nas atualizações e elimina duplicados', async () => {
  let requests = 0;
  const h = harness(async url => {
    requests++;
    if (url.includes('apos_id=')) return {conversas: [row(100), row(101)], proximo_cursor: null};
    return {conversas: Array.from({length: 100}, (_, i) => row(i + 1)), proximo_cursor: cursor};
  });
  await h.refresh();
  await h.refresh({append: true});
  assert.equal(h.state().leads.length, 101);
  assert.equal(h.state().inboxCursor, null);
  await h.refresh();
  assert.equal(h.state().leads.length, 101);
  assert.equal(requests, 3);
});
test('busca global descarta resposta atrasada de consulta anterior', async () => {
  let release;
  const urls = [];
  const h = harness(url => {
    urls.push(url);
    if (!url.includes('busca=')) return new Promise(resolve => { release = resolve; });
    return Promise.resolve({conversas: [row(170)], proximo_cursor: null});
  });
  const previous = h.refresh();
  h.changeSearch('Maria Silva');
  await new Promise(resolve => setTimeout(resolve, 400));
  release({conversas: [row(1)], proximo_cursor: null});
  await previous;
  assert.ok(urls.some(url => url.includes('busca=Maria+Silva')));
  assert.equal(h.state().leads[0].telefone_whatsapp, '170');
});
test('falha de nova página preserva os contatos e permite repetir', async () => {
  let fail = true;
  const h = harness(async url => {
    if (!url.includes('apos_id=')) return {conversas: [row(1)], proximo_cursor: cursor};
    if (fail) throw Error('Falha no servidor');
    return {conversas: [row(2)], proximo_cursor: null};
  });
  await h.refresh();
  await assert.rejects(h.refresh({append: true}));
  assert.equal(h.state().leads.length, 1);
  assert.equal(h.state().inboxCursor.id, 'cursor');
  assert.equal(h.state().inboxPending, false);
  fail = false;
  await h.refresh({append: true});
  assert.equal(h.state().leads.length, 2);
});
test('backend anterior continua funcional sem esconder erros de autenticação', async () => {
  const h = harness(async url => {
    if (url.includes('paginadas')) throw Object.assign(Error('Telefone inválido.'), {httpStatus: 422});
    return [row(1)];
  });
  await h.refresh();
  assert.equal(h.state().inboxLegacy, true);
  assert.equal(h.state().leads.length, 1);
  const unauthorized = harness(async () => { throw Object.assign(Error('Não autorizado'), {httpStatus: 403}); });
  await assert.rejects(unauthorized.refresh());
  assert.equal(unauthorized.state().leads.length, 0);
});
