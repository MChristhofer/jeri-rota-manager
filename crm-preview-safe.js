/* Jeri Rota CRM: fase 1 de visualizacao segura. Sem escrita em banco ou APIs. */
(() => {
  'use strict';
  try {
    if (new URLSearchParams(location.search).get('crm') === 'off') return;
    const toolbar = document.querySelector('.toolbar');
    const anchor = document.getElementById('mobileChatOptions');
    const phoneButton = document.getElementById('copyClientPhone');
    const title = document.getElementById('title');
    if (!toolbar || !anchor || !phoneButton || !title) return;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = 'jrCrmPreviewToggle';
    toggle.className = 'jr-crm-preview-toggle';
    toggle.textContent = 'CRM';
    toggle.disabled = true;
    toggle.setAttribute('aria-label', 'Abrir ficha comercial do cliente');
    toggle.setAttribute('aria-controls', 'jrCrmPreview');
    toggle.setAttribute('aria-expanded', 'false');
    toolbar.insertBefore(toggle, anchor);

    const panel = document.createElement('section');
    panel.id = 'jrCrmPreview';
    panel.hidden = true;
    panel.className = 'jr-crm-preview';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-label', 'Ficha comercial de demonstracao');
    panel.innerHTML = [
      '<div class="jr-cp-header"><div><small>JERI ROTA · CRM COMERCIAL</small><h2>Ficha do cliente</h2></div><button type="button" id="jrCpClose" aria-label="Fechar CRM">×</button></div>',
      '<div class="jr-cp-scroll"><p class="jr-cp-notice" id="jrCpNotice">Dados comerciais internos: salvos separadamente das mensagens do WhatsApp.</p>',
      '<div class="jr-cp-contact"><strong id="jrCpName"></strong><span id="jrCpPhone"></span><span id="jrCpSource"></span></div>',
      '<form id="jrCpForm">',
      '<label>Temperatura do lead<select name="temperatura"><option value="frio">Frio</option><option value="morno">Morno</option><option value="quente">Quente</option></select></label>',
      '<label>Etapa da negociação<select name="etapa"><option value="novo">Novo lead</option><option value="aguardando_dados">Aguardando dados para cotação</option><option value="atendimento">Em atendimento</option><option value="cotacao">Cotação enviada</option><option value="negociacao">Em negociação</option><option value="pagamento">Aguardando pagamento</option><option value="fechado">Fechado / venda realizada</option><option value="perdido">Perdido</option></select></label>',
      '<div class="jr-cp-section">Interesse da viagem</div><label>Serviço de interesse<select name="servico"><option value="">Não informado</option><option value="transfer">Transfer</option><option value="passeio">Passeio</option><option value="hospedagem">Hospedagem</option><option value="pacote">Pacote</option><option value="roteiro">Roteiro personalizado</option><option value="outro">Outro</option></select></label>',
      '<label>Modalidade<select name="modalidade"><option value="indefinido">Ainda não definida</option><option value="compartilhado">Compartilhado</option><option value="privativo">Privativo</option><option value="outro">Outro</option></select></label><div class="jr-cp-grid"><label>Origem / embarque<input name="local_saida" maxlength="180" placeholder="Fortaleza"></label><label>Destino<input name="destino" maxlength="180" placeholder="Jericoacoara"></label></div><div class="jr-cp-grid"><label>Data da viagem<input name="data_viagem" type="date"></label><label>Passageiros<input name="passageiros" type="number" min="1" max="500"></label></div>',
      '<label>Valor cotado (R$)<input name="valor_cotado" type="number" min="0" max="99999999" step="0.01" placeholder="0,00"></label>',
      '<div class="jr-cp-section">Acompanhamento comercial</div><label>Próxima ação<select name="proxima_acao"><option value="">Não definida</option><option value="confirmar_dados">Confirmar data e passageiros</option><option value="preparar_cotacao">Preparar cotação</option><option value="enviar_cotacao">Enviar cotação</option><option value="retornar">Retornar ao cliente</option><option value="confirmar_pagamento">Confirmar pagamento</option><option value="outro">Outra ação</option></select></label><label>Próximo contato<input name="proximo_contato" type="date"></label><label>Observações internas<textarea name="observacoes" rows="4" maxlength="3000" placeholder="Resumo da conversa e próximos passos"></textarea></label>',
      '<div id="jrCpStatus" role="status" aria-live="polite"></div><div class="jr-cp-actions"><button type="submit" id="jrCpSave">Salvar ficha CRM</button></div>',
      '</form></div>'
    ].join('');
    document.body.appendChild(panel);
    const form = document.getElementById('jrCpForm');
    const closeButton = document.getElementById('jrCpClose');
    const valid = phone => /^[0-9]{10,15}$/.test(phone);
    const getPhone = () => String(phoneButton.dataset.phone || '');
    let shownPhone = '';

    const client = window.jeriSupabase;
    const fields = ['temperatura','etapa','servico','modalidade','local_saida','destino','data_viagem','passageiros','valor_cotado','proxima_acao','proximo_contato','observacoes'];
    let requestNumber = 0, loaded = false, saving = false;
    function note(message, error = false) {
      const el = document.getElementById('jrCpStatus');
      el.textContent = message;
      el.style.color = error ? '#aa3434' : '#21604f';
    }
    function setEnabled(enabled) {
      for (const element of form.elements) element.disabled = !enabled;
    }
    function source() {
      return document.querySelector('#leads .inbox-lead.active .inbox-ad-origin') ? 'Meta Ads' : 'WhatsApp';
    }
    async function loadRecord(phone) {
      const token = ++requestNumber;
      shownPhone = phone; loaded = false;
      form.reset(); setEnabled(false); note('Carregando informações...');
      document.getElementById('jrCpName').textContent = title.textContent.trim() || '+' + phone;
      document.getElementById('jrCpPhone').textContent = '+' + phone;
      document.getElementById('jrCpSource').textContent = 'Origem: ' + source();
      try {
        const {data,error} = await client.from('jr_crm_contatos')
          .select(fields.join(',')+',origem').eq('telefone_whatsapp',phone).maybeSingle();
        if (token !== requestNumber || getPhone() !== phone) return;
        if (error) throw error;
        if (data) {
          for (const field of fields) form.elements[field].value = data[field] == null ? '' : String(data[field]);
          document.getElementById('jrCpSource').textContent = 'Origem: ' + (data.origem || source());
        } else {
          form.elements.temperatura.value = 'frio';
          form.elements.etapa.value = 'novo';
          form.elements.modalidade.value = 'indefinido';
        }
        loaded = true; setEnabled(true);
        note(data ? 'Ficha carregada.' : 'Nova ficha: preencha e salve.');
      } catch (error) {
        if (token === requestNumber) note('Falha ao carregar o CRM. Nenhuma informação foi modificada.',true);
      }
    }
    async function saveRecord(event) {
      event.preventDefault();
      const phone = shownPhone;
      if (!loaded || saving || !valid(phone) || getPhone() !== phone) return;
      const token = requestNumber;
      const payload = {telefone_whatsapp: phone, origem: document.getElementById('jrCpSource').textContent.replace(/^Origem:\s*/,'')};
      for (const field of fields) payload[field] = form.elements[field].value || null;
      payload.temperatura ||= 'frio'; payload.etapa ||= 'novo';
      if (payload.passageiros !== null) payload.passageiros = Number(payload.passageiros);
      if (payload.valor_cotado !== null) payload.valor_cotado = Number(payload.valor_cotado);
      if (payload.passageiros !== null && (!Number.isInteger(payload.passageiros) || payload.passageiros < 1 || payload.passageiros > 500)) return note('Número de passageiros inválido.',true);
      if (payload.valor_cotado !== null && (!Number.isFinite(payload.valor_cotado) || payload.valor_cotado < 0 || payload.valor_cotado > 99999999)) return note('Valor inválido.',true);
      saving = true; document.getElementById('jrCpSave').disabled = true; note('Salvando ficha...');
      try {
        const {data,error} = await client.from('jr_crm_contatos')
          .upsert(payload,{onConflict:'owner_id,telefone_whatsapp'}).select('id').single();
        if (error || !data?.id) throw error || Error('Gravação não confirmada');
        if (token === requestNumber && getPhone() === phone) {
          note('Ficha salva com sucesso.');
          window.dispatchEvent(new CustomEvent('jr-crm-saved', {detail: {
            telefone_whatsapp: phone, temperatura: payload.temperatura, etapa: payload.etapa
          }}));
        }
      } catch (_) {
        if (token === requestNumber) note('Não foi possível salvar. Tente novamente.',true);
      } finally {
        saving = false;
        if (token === requestNumber) document.getElementById('jrCpSave').disabled = false;
      }
    }

    function close() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
    function sync() {
      const phone = getPhone();
      toggle.disabled = !valid(phone);
      if (!valid(phone)) close();
      if (!panel.hidden && phone !== shownPhone && valid(phone)) loadRecord(phone);
    }
    toggle.addEventListener('click', () => {
      const phone = getPhone();
      if (!valid(phone)) return;
      if (!panel.hidden) { close(); return; }
      loadRecord(phone);
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
    });
    closeButton.addEventListener('click', close);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) close();
    });
    form.addEventListener('submit', saveRecord);
    new MutationObserver(sync).observe(phoneButton, {attributes: true, attributeFilter: ['data-phone','disabled']});
    new MutationObserver(() => {
      if (!panel.hidden) document.getElementById('jrCpName').textContent = title.textContent.trim() || '+' + shownPhone;
    }).observe(title, {childList: true, characterData: true, subtree: true});
    sync();
  } catch (error) {
    console.error('CRM em modo de pre-visualizacao indisponivel:', error);
  }
})();
