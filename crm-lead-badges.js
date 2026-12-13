/* CRM Comercial: badges na lista sem modificar eventos do WhatsApp. */
(() => {
  'use strict';
  try {
    const db = window.jeriSupabase;
    const root = document.getElementById('leads');
    if (!db || !root) return;
    const statuses = Object.freeze({
      frio: {label:'Frio',css:'frio'},
      morno: {label:'Morno',css:'morno'},
      quente: {label:'Quente',css:'quente'},
      fechado: {label:'Fechado',css:'fechado'},
      perdido: {label:'Perdido',css:'perdido'}
    });
    const records = new Map();
    let activeFilter = 'todos';
    const filters = [
      ['todos','Todos'],['frio','Frios'],['morno','Mornos'],
      ['quente','Quentes'],['fechado','Fechados'],['perdido','Perdidos']
    ];
    const filterBar = document.createElement('div');
    filterBar.className = 'jr-crm-filters';
    filterBar.setAttribute('role','group');
    filterBar.setAttribute('aria-label','Filtrar conversas por classificação comercial');
    const filterTitle = document.createElement('span');
    filterTitle.className = 'jr-crm-filter-heading';
    filterTitle.textContent = 'COMERCIAL';
    filterBar.append(filterTitle);
    const buttons = new Map();
    for (const [key,label] of filters) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'jr-crm-filter-chip';
      chip.textContent = label;
      chip.dataset.crmFilter = key;
      chip.setAttribute('aria-pressed',String(key === activeFilter));
      chip.addEventListener('click',() => {
        activeFilter = key;
        for (const [name,button] of buttons)
          button.setAttribute('aria-pressed',String(name===key));
        scheduleDecorate();
      });
      buttons.set(key,chip);
      filterBar.append(chip);
    }
    root.parentNode.insertBefore(filterBar,root);
    const emptyInfo = document.createElement('p');
    emptyInfo.className = 'jr-crm-filter-empty';
    emptyInfo.hidden = true;
    emptyInfo.textContent = 'Nenhuma conversa nesta classificação e nos filtros selecionados.';
    root.parentNode.insertBefore(emptyInfo,root.nextSibling);
    let scheduled = false;
    let inFlight = false;
    function phoneOf(button) {
      const text = button.querySelector('.inbox-lead-phone')?.textContent || '';
      const fallback = button.querySelector('.inbox-lead-head strong')?.textContent || '';
      const number = (text || fallback).replace(/\D/g,'');
      return /^[0-9]{10,15}$/.test(number) ? number : '';
    }
    function badgeFor(row) {
      if (!row) return null;
      const key = row.etapa === 'fechado' ? 'fechado'
        : row.etapa === 'perdido' ? 'perdido' : row.temperatura;
      return statuses[key] || null;
    }
    function decorate() {
      let visible = 0;
      let total = 0;
      for (const button of root.querySelectorAll('.inbox-lead')) {
        const footer = button.querySelector('.inbox-lead-footer');
        if (!footer) continue;
        const phone = phoneOf(button);
        const info = badgeFor(records.get(phone));
        const oldBadge = footer.querySelector('.jr-crm-lead-label');
        if (info) {
          if (!oldBadge || oldBadge.dataset.crmKey !== info.css) {
            oldBadge?.remove();
            const badge = document.createElement('span');
            badge.className = 'jr-crm-lead-label jr-crm-lead-' + info.css;
            badge.dataset.crmKey = info.css;
            badge.textContent = info.label;
            badge.title = 'Classificação comercial: ' + info.label;
            footer.append(badge);
          }
        } else if (oldBadge) {
          oldBadge.remove();
        }
        const match = activeFilter === 'todos' || info?.css === activeFilter;
        button.hidden = !match;
        total++;
        if (match) visible++;
      }
      emptyInfo.hidden = activeFilter === 'todos' || total === 0 || visible > 0;
    }
    function scheduleDecorate() {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {scheduled = false; decorate();});
    }
    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      try {
        const {data,error} = await db.from('jr_crm_contatos')
          .select('telefone_whatsapp,temperatura,etapa').limit(1000);
        if (error) throw error;
        records.clear();
        for (const row of data || []) {
          if (/^[0-9]{10,15}$/.test(String(row.telefone_whatsapp || '')))
            records.set(String(row.telefone_whatsapp),row);
        }
        scheduleDecorate();
      } catch (error) {
        // Uma falha comercial jamais impede que a lista de conversas seja usada.
        console.warn('Etiquetas CRM indisponíveis:',error);
      } finally {
        inFlight = false;
      }
    }
    // Ignora mutações das próprias etiquetas para evitar ciclos de re-renderização.
    new MutationObserver(mutations => {
      if (mutations.some(m => Array.from(m.addedNodes).concat(Array.from(m.removedNodes))
        .some(node => node.nodeType === 1 && (
          node.classList?.contains('inbox-lead') ||
          node.classList?.contains('empty') ||
          node.querySelector?.('.inbox-lead')
        )))) scheduleDecorate();
    }).observe(root,{childList:true});
    window.addEventListener('jr-crm-saved',event => {
      const row = event.detail;
      if (!row || !/^[0-9]{10,15}$/.test(String(row.telefone_whatsapp || ''))) return;
      records.set(String(row.telefone_whatsapp), row);
      scheduleDecorate();
    });
    refresh();
    // Detecta alterações realizadas por outros atendentes na mesma conta.
    setInterval(() => {if (document.visibilityState === 'visible') refresh();},60000);
  } catch(error) {
    console.warn('Módulo de etiquetas CRM indisponível:',error);
  }
})();