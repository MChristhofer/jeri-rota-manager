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
      '<div class="jr-cp-scroll"><p class="jr-cp-notice"><strong>Prévia de segurança:</strong> você pode experimentar os campos, mas os dados ainda não são salvos. A ativação do banco será feita depois da validação.</p>',
      '<div class="jr-cp-contact"><strong id="jrCpName"></strong><span id="jrCpPhone"></span></div>',
      '<form id="jrCpForm">',
      '<label>Temperatura do lead<select name="temperatura"><option value="frio">Frio</option><option value="morno">Morno</option><option value="quente">Quente</option></select></label>',
      '<label>Etapa da negociação<select name="etapa"><option value="novo">Novo lead</option><option value="atendimento">Em atendimento</option><option value="cotacao">Cotação enviada</option><option value="negociacao">Em negociação</option><option value="pagamento">Aguardando pagamento</option><option value="fechado">Fechado / venda realizada</option><option value="perdido">Perdido</option></select></label>',
      '<label>Serviço de interesse<select name="servico"><option value="">Não informado</option><option value="transfer">Transfer</option><option value="passeio">Passeio</option><option value="hospedagem">Hospedagem</option><option value="pacote">Pacote</option><option value="roteiro">Roteiro personalizado</option><option value="outro">Outro</option></select></label>',
      '<div class="jr-cp-grid"><label>Data da viagem<input name="data" type="date"></label><label>Passageiros<input name="pessoas" type="number" min="1" max="500"></label></div>',
      '<label>Valor cotado (R$)<input name="valor" type="number" min="0" max="99999999" step="0.01" placeholder="0,00"></label>',
      '<label>Observações internas<textarea name="notas" rows="4" maxlength="3000" placeholder="Resumo da conversa e próximos passos"></textarea></label>',
      '<div class="jr-cp-actions"><button type="reset" id="jrCpReset">Limpar prévia</button><span>Visualização — sem salvamento</span></div>',
      '</form></div>'
    ].join('');
    document.body.appendChild(panel);
    const form = document.getElementById('jrCpForm');
    const closeButton = document.getElementById('jrCpClose');
    const valid = phone => /^[0-9]{10,15}$/.test(phone);
    const getPhone = () => String(phoneButton.dataset.phone || '');
    let shownPhone = '';
    function close() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
    function sync() {
      const phone = getPhone();
      toggle.disabled = !valid(phone);
      if (!valid(phone)) close();
      if (!panel.hidden && phone !== shownPhone) {
        if (!valid(phone)) return;
        shownPhone = phone;
        form.reset();
        document.getElementById('jrCpPhone').textContent = '+' + phone;
        document.getElementById('jrCpName').textContent = title.textContent.trim() || '+' + phone;
      }
    }
    toggle.addEventListener('click', () => {
      const phone = getPhone();
      if (!valid(phone)) return;
      if (!panel.hidden) { close(); return; }
      shownPhone = phone;
      form.reset();
      document.getElementById('jrCpPhone').textContent = '+' + phone;
      document.getElementById('jrCpName').textContent = title.textContent.trim() || '+' + phone;
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
    });
    closeButton.addEventListener('click', close);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) close();
    });
    form.addEventListener('submit', event => event.preventDefault());
    new MutationObserver(sync).observe(phoneButton, {attributes: true, attributeFilter: ['data-phone','disabled']});
    new MutationObserver(() => {
      if (!panel.hidden) document.getElementById('jrCpName').textContent = title.textContent.trim() || '+' + shownPhone;
    }).observe(title, {childList: true, characterData: true, subtree: true});
    sync();
  } catch (error) {
    console.error('CRM em modo de pre-visualizacao indisponivel:', error);
  }
})();
