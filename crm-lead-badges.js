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
      for (const button of root.querySelectorAll('.inbox-lead')) {
        const footer = button.querySelector('.inbox-lead-footer');
        if (!footer) continue;
        footer.querySelector('.jr-crm-lead-label')?.remove();
        const phone = phoneOf(button);
        const info = badgeFor(records.get(phone));
        if (!info) continue;
        const badge = document.createElement('span');
        badge.className = 'jr-crm-lead-label jr-crm-lead-' + info.css;
        badge.textContent = info.label;
        badge.title = 'Classificação comercial: ' + info.label;
        footer.append(badge);
      }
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
    new MutationObserver(scheduleDecorate).observe(root,{childList:true});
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