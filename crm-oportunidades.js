/* Jeri Rota CRM: múltiplas oportunidades por contato, independente do WhatsApp. */
(() => {
  'use strict';
  const client=window.jeriSupabase;
  const panel=document.getElementById('jrCrmPanel');
  const contact=document.getElementById('jrCrmPhone');
  if(!client||!panel||!contact)return;
  const host=document.createElement('section');
  host.className='jr-opportunities';
  host.innerHTML=String.raw`
    <div class="jr-op-title"><h3>Oportunidades</h3><button type="button" id="jrOpNew">+ Nova</button></div>
    <p class="jr-op-hint">Um cliente pode ter várias negociações em datas diferentes.</p>
    <div id="jrOpList" class="jr-op-list" aria-live="polite">Abra uma conversa para carregar as oportunidades.</div>
    <form id="jrOpForm" hidden>
      <strong id="jrOpFormTitle">Nova oportunidade</strong>
      <label>Nome da negociação<input name="titulo" maxlength="120" required placeholder="Ex.: Transfer Fortaleza - Jeri"></label>
      <label>Serviço<select name="servico"><option value="">Não informado</option><option value="transfer">Transfer</option><option value="passeio">Passeio</option><option value="hospedagem">Hospedagem</option><option value="pacote">Pacote</option><option value="roteiro">Roteiro personalizado</option><option value="outro">Outro</option></select></label>
      <label>Etapa<select name="etapa"><option value="novo">Novo lead</option><option value="atendimento">Em atendimento</option><option value="cotacao">Cotação enviada</option><option value="negociacao">Em negociação</option><option value="pagamento">Aguardando pagamento</option><option value="fechado">Fechado</option><option value="perdido">Perdido</option></select></label>
      <div class="jr-op-dates"><label>Viagem<input type="date" name="data_viagem"></label><label>Próximo retorno<input type="date" name="proximo_contato"></label></div>
      <label>Valor cotado (R$)<input name="valor_cotado" type="number" min="0" max="99999999" step=".01"></label>
      <label>Observações<input name="observacoes" maxlength="3000" placeholder="Anotações desta oportunidade"></label>
      <div id="jrOpFeedback" role="status" aria-live="polite"></div>
      <div class="jr-op-actions"><button type="button" id="jrOpCancel">Cancelar</button><button type="submit" id="jrOpSave">Salvar negociação</button></div>
    </form>`;
  panel.querySelector('.jr-crm-body').append(host);
  const list=document.getElementById('jrOpList');
  const form=document.getElementById('jrOpForm');
  const feedback=document.getElementById('jrOpFeedback');
  const stages={novo:'Novo',atendimento:'Atendimento',cotacao:'Cotação enviada',negociacao:'Negociação',pagamento:'Aguardando pagamento',fechado:'Fechado',perdido:'Perdido'};
  let phone='', rows=[], activeId=null, requestId=0, isSaving=false, lastOpen=false;
  function selectedPhone(){const val=contact.textContent.replace(/\D/g,'');return /^[0-9]{10,15}$/.test(val)?val:'';}
  function info(msg){feedback.textContent=msg;}
  function closeForm(){form.hidden=true;activeId=null;info('');}
  function resetForm(record){
    form.reset();activeId=record?.id||null;
    document.getElementById('jrOpFormTitle').textContent=record?'Editar oportunidade':'Nova oportunidade';
    if(record)for(const key of ['titulo','servico','etapa','data_viagem','proximo_contato','valor_cotado','observacoes'])
      form.elements[key].value=record[key]??'';
    form.hidden=false;
  }
  function render(){
    list.replaceChildren();
    if(!rows.length){const p=document.createElement('p');p.textContent='Nenhuma negociação cadastrada para este contato.';list.append(p);return;}
    for(const op of rows){
      const card=document.createElement('div');card.className='jr-op-card';
      const name=document.createElement('strong');name.textContent=op.titulo;
      const stage=document.createElement('span');stage.className='jr-op-stage';stage.dataset.stage=op.etapa;stage.textContent=stages[op.etapa]||op.etapa;
      const details=document.createElement('small');
      const amount=op.valor_cotado==null?'':Number(op.valor_cotado).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
      details.textContent=[op.servico||'',op.data_viagem?'Viagem: '+op.data_viagem.split('-').reverse().join('/'):'',amount,op.proximo_contato?'Retornar: '+op.proximo_contato.split('-').reverse().join('/'):''].filter(Boolean).join(' · ');
      const edit=document.createElement('button');edit.type='button';edit.textContent='Editar';edit.setAttribute('aria-label','Editar '+op.titulo);edit.addEventListener('click',()=>resetForm(op));
      card.append(name,stage,details,edit);list.append(card);
    }
  }
  async function load(){
    const now=selectedPhone(), id=++requestId;
    phone=now; rows=[];closeForm();
    if(!now){list.textContent='Selecione um contato para ver as oportunidades.';return;}
    list.textContent='Carregando negociações...';
    try{
      const {data,error}=await client.from('jr_crm_oportunidades').select('id,titulo,etapa,servico,data_viagem,valor_cotado,proximo_contato,observacoes,criado_em').eq('telefone_whatsapp',now).order('criado_em',{ascending:false}).limit(100);
      if(id!==requestId||now!==phone)return;
      if(error)throw error;
      rows=Array.isArray(data)?data:[];
      render();
    }catch(_){
      if(id===requestId)list.textContent='O módulo de negociações ainda não está habilitado no banco de testes.';
    }
  }
  const observer=new MutationObserver(()=>{
    const isOpen=!panel.hidden, current=selectedPhone();
    if(!isOpen){lastOpen=false;return;}
    if(!lastOpen||current!==phone){lastOpen=true;load();}
  });
  observer.observe(panel,{attributes:true,attributeFilter:['hidden']});
  observer.observe(contact,{childList:true,characterData:true,subtree:true});
  document.getElementById('jrOpNew').addEventListener('click',()=>{if(selectedPhone())resetForm(null);});
  document.getElementById('jrOpCancel').addEventListener('click',closeForm);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(isSaving||!phone||phone!==selectedPhone())return;
    const elements=form.elements;
    const payload={
      telefone_whatsapp:phone,
      titulo:elements.titulo.value.trim(),
      etapa:elements.etapa.value,
      servico:elements.servico.value||null,
      data_viagem:elements.data_viagem.value||null,
      proximo_contato:elements.proximo_contato.value||null,
      valor_cotado:elements.valor_cotado.value===''?null:Number(elements.valor_cotado.value),
      observacoes:elements.observacoes.value.trim()||null
    };
    if(!payload.titulo||payload.titulo.length>120){info('Informe um nome para a negociação.');return;}
    if(payload.valor_cotado!==null&&(!Number.isFinite(payload.valor_cotado)||payload.valor_cotado<0||payload.valor_cotado>99999999)){info('Valor inválido.');return;}
    if(activeId)payload.id=activeId;
    isSaving=true;const btn=document.getElementById('jrOpSave');btn.disabled=true;info('Salvando...');
    const current=phone, token=requestId;
    try{
      let query;
      if(activeId){const id=activeId;delete payload.id;query=client.from('jr_crm_oportunidades').update(payload).eq('id',id).eq('telefone_whatsapp',phone).select('id');}
      else query=client.from('jr_crm_oportunidades').insert(payload).select('id');
      const {data,error}=await query;
      if(error)throw error;
      if(!data?.length)throw Error('A atualização não foi confirmada.');
      if(token===requestId&&current===phone){closeForm();await load();}
    }catch(_){if(token===requestId)info('Não foi possível salvar. Verifique a permissão e tente novamente.');}
    finally{isSaving=false;btn.disabled=false;}
  });
})();
