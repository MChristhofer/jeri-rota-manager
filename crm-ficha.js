/* Jeri Rota CRM v1: módulo isolado da Central. Não intercepta envio de mensagens. */
(() => {
  'use strict';
  const client = window.jeriSupabase;
  const shell = document.getElementById('centralShell');
  const toolbar = document.querySelector('.toolbar');
  const phoneControl = document.getElementById('copyClientPhone');
  if (!client || !shell || !toolbar || !phoneControl) return;
  const $ = id => document.getElementById(id);
  const button = document.createElement('button');
  button.id = 'jrCrmToggle';
  button.type = 'button';
  button.className = 'jr-crm-toggle';
  button.textContent = 'CRM';
  button.disabled = true;
  button.setAttribute('aria-expanded','false');
  button.setAttribute('aria-controls','jrCrmPanel');
  toolbar.insertBefore(button, $('mobileChatOptions'));

  const panel = document.createElement('aside');
  panel.id = 'jrCrmPanel';
  panel.className = 'jr-crm-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label','Ficha comercial do cliente');
  panel.innerHTML = `
    <div class="jr-crm-head"><div><small>JERI ROTA · CRM</small><h2>Ficha comercial</h2></div><button id="jrCrmClose" type="button" aria-label="Fechar ficha">×</button></div>
    <div class="jr-crm-body">
      <p class="jr-crm-contact"><strong id="jrCrmName">Cliente</strong><span id="jrCrmPhone"></span></p>
      <form id="jrCrmForm">
        <label>Temperatura do lead
          <select name="temperatura" required><option value="frio">Frio</option><option value="morno">Morno</option><option value="quente">Quente</option></select>
        </label>
        <label>Etapa da negociação
          <select name="etapa" required><option value="novo">Novo lead</option><option value="atendimento">Em atendimento</option><option value="cotacao">Cotação enviada</option><option value="negociacao">Em negociação</option><option value="pagamento">Aguardando pagamento</option><option value="fechado">Fechado / venda realizada</option><option value="perdido">Perdido</option></select>
        </label>
        <label>Serviço de interesse
          <select name="servico"><option value="">Não informado</option><option value="transfer">Transfer</option><option value="passeio">Passeio</option><option value="hospedagem">Hospedagem</option><option value="pacote">Pacote</option><option value="roteiro">Roteiro personalizado</option><option value="outro">Outro</option></select>
        </label>
        <div class="jr-crm-grid"><label>Data da viagem<input name="data_viagem" type="date"></label><label>Passageiros<input name="passageiros" type="number" min="1" max="500" step="1" inputmode="numeric"></label></div>
        <label>Valor cotado (R$)<input name="valor_cotado" type="number" min="0" max="99999999" step="0.01" inputmode="decimal" placeholder="0,00"></label>
        <label>Observações internas<textarea name="observacoes" maxlength="3000" rows="5" placeholder="Registre o andamento da negociação."></textarea></label>
        <div id="jrCrmStatus" class="jr-crm-status" role="status" aria-live="polite"></div>
        <button class="jr-crm-save" id="jrCrmSave" type="submit">Salvar ficha</button>
      </form>
    </div>`;
  document.body.append(panel);
  const form = $('jrCrmForm'), notice = $('jrCrmStatus');
  let activePhone = '', sequence = 0, saving = false, loaded = false;
  const validPhone = value => /^[0-9]{10,15}$/.test(value);
  function currentPhone(){return String(phoneControl.dataset.phone || '');}
  function tell(message, error = false) {notice.textContent = message;notice.classList.toggle('error',error);}
  function setLoading(loading) {
    for (const field of form.elements) field.disabled = loading;
    $('jrCrmSave').textContent = loading ? 'Carregando...' : 'Salvar ficha';
  }
  function close(){
    panel.hidden=true;
    button.setAttribute('aria-expanded','false');
  }
  function clean() {
    form.reset();
    form.elements.temperatura.value='frio';
    form.elements.etapa.value='novo';
  }
  async function load(phone) {
    const id = ++sequence;
    activePhone = phone;
    loaded = false;
    clean();
    $('jrCrmPhone').textContent = '+' + phone;
    $('jrCrmName').textContent = $('title')?.textContent || '+' + phone;
    setLoading(true);
    tell('Carregando ficha...');
    try {
      const { data, error } = await client.from('jr_crm_leads').select('temperatura,etapa,servico,data_viagem,passageiros,valor_cotado,observacoes').eq('telefone_whatsapp', phone).maybeSingle();
      if (id !== sequence || activePhone !== phone) return;
      if (error) throw error;
      if (data) {
        for (const key of ['temperatura','etapa','servico','data_viagem','passageiros','valor_cotado','observacoes']) {
          form.elements[key].value = data[key] == null ? '' : String(data[key]);
        }
      }
      loaded = true;
      tell(data ? 'Ficha carregada.' : 'Sem ficha cadastrada. Preencha para começar.');
    } catch (error) {
      if (id !== sequence) return;
      tell('Não foi possível carregar o CRM. Verifique se a tabela do CRM foi instalada. Nenhum dado foi alterado.',true);
    } finally {
      if (id === sequence) setLoading(!loaded);
    }
  }
  function sync(){
    const phone = currentPhone();
    button.disabled = !validPhone(phone);
    if (phone !== activePhone && !panel.hidden) {
      if (validPhone(phone)) load(phone);
      else { ++sequence; activePhone='';close(); }
    }
    if (!validPhone(phone)) close();
  }
  new MutationObserver(sync).observe(phoneControl,{attributes:true,attributeFilter:['data-phone']});
  button.addEventListener('click', () => {
    const phone = currentPhone();
    if (!validPhone(phone)) return;
    if (!panel.hidden) {close();return;}
    panel.hidden = false;
    button.setAttribute('aria-expanded','true');
    load(phone);
  });
  $('jrCrmClose').addEventListener('click',close);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)close();});
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if (saving || !loaded || !validPhone(activePhone) || currentPhone()!==activePhone) return;
    const phone = activePhone, id=sequence;
    const v = form.elements;
    const payload = {
      telefone_whatsapp:phone,
      temperatura:v.temperatura.value,
      etapa:v.etapa.value,
      servico:v.servico.value || null,
      data_viagem:v.data_viagem.value || null,
      passageiros:v.passageiros.value ? Number(v.passageiros.value) : null,
      valor_cotado:v.valor_cotado.value ? Number(v.valor_cotado.value) : null,
      observacoes:v.observacoes.value.trim() || null
    };
    if (payload.passageiros!==null && (!Number.isInteger(payload.passageiros)||payload.passageiros<1||payload.passageiros>500)) {tell('Informe um número válido de passageiros.',true);return;}
    if (payload.valor_cotado!==null && (!Number.isFinite(payload.valor_cotado)||payload.valor_cotado<0)) {tell('Valor cotado inválido.',true);return;}
    saving=true; $('jrCrmSave').disabled=true; tell('Salvando...');
    try {
      const {error} = await client.from('jr_crm_leads').upsert(payload,{onConflict:'owner_id,telefone_whatsapp'});
      if (error) throw error;
      if (id===sequence && phone===activePhone) tell('Ficha salva com sucesso.');
    } catch (error) {
      if (id===sequence) tell('Falha ao salvar. Confira a conexão e as permissões do CRM. Tente novamente.',true);
    } finally {
      saving=false;
      if (id===sequence) $('jrCrmSave').disabled=false;
    }
  });
  sync();
})();
`