(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const api = String(window.JERI_CENTRAL_API_URL || '').replace(/\/$/, '');
  const supabase = window.jeriSupabase;
  let selected = '';
  let leads = [];
  let selectedContact = null;
  const INBOX_PAGE_SIZE = 100;
  let inboxCursor = null;
  let inboxPageCount = 0;
  let inboxPending = false;
  let inboxGeneration = 0;
  let inboxSearch = '';
  let inboxSearchTimer = null;
  let inboxError = '';
  let inboxLegacy = false;
  let busy = false;
  let human = false;
  let windowOpen = false;
  let pendingVoucher = null;
  let pendingAudio = null;
  let recorder = null;
  let recordingStream = null;
  let discardRecording = false;
  let audioPreviewUrl = '';
  let displayedPhone = '';
  let openRequestId = 0;
  const mobileMedia = window.matchMedia('(max-width: 750px)');
  let chatView = false;
  function closeChatOptions() {
    $('chatActions').classList.remove('mobile-open');
    $('mobileChatOptions').setAttribute('aria-expanded', 'false');
  }
  function updateMobileView() {
    const active = chatView && selected;
    $('centralShell').dataset.mobileView = active ? 'chat' : 'list';
    document.body.classList.toggle('mobile-chat-active', Boolean(active && mobileMedia.matches));
    if (!active) closeChatOptions();
  }
  $('mobileChatOptions').addEventListener('click', () => {
    const open = !$('chatActions').classList.contains('mobile-open');
    $('chatActions').classList.toggle('mobile-open', open);
    $('mobileChatOptions').setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('#chatActions, #mobileChatOptions')) closeChatOptions();
  });
  function showChat() {
    chatView = true;
    updateMobileView();
  }
  function showConversations() {
    closeDocumentViewer();
    chatView = false;
    updateMobileView();
    if (recorder && recorder.state === 'recording') clearAudio();
    $('attachmentOptions').hidden = true;
    $('attachmentMenu').setAttribute('aria-expanded', 'false');
  }
  $('mobileBack').addEventListener('click', showConversations);
  mobileMedia.addEventListener('change', updateMobileView);

  // Navegação dedicada: só executa ações reais da Central.
  $('railConversations').addEventListener('click', () => {
    showConversations();
    $('search').focus();
  });
  function showPushSettings() {
    const settings = $('pushSettings');
    settings.open = !settings.open;
    $('showAlerts').setAttribute('aria-expanded', String(settings.open));
    $('railAlerts').setAttribute('aria-pressed', String(settings.open));
    if (settings.open) settings.scrollIntoView({block:'nearest'});
  }
  $('showAlerts').addEventListener('click', showPushSettings);
  $('railAlerts').addEventListener('click', showPushSettings);
  $('pushSettings').addEventListener('toggle', () => {
    const expanded = $('pushSettings').open;
    $('showAlerts').setAttribute('aria-expanded', String(expanded));
    $('railAlerts').setAttribute('aria-pressed', String(expanded));
  });

  // Iniciar conversa permanece acessível mesmo sem cliente previamente selecionado.
  const newChatDialog = $('newConversationDialog');
  function closeNewChat() { if (newChatDialog.open) newChatDialog.close(); }
  $('newConversation').addEventListener('click', () => {
    $('newConversationError').textContent = '';
    $('newConversationNumber').value = '';
    if (typeof newChatDialog.showModal === 'function') newChatDialog.showModal();
    else newChatDialog.setAttribute('open', '');
    $('newConversationNumber').focus();
  });
  $('closeNewConversation').addEventListener('click', closeNewChat);
  $('cancelNewConversation').addEventListener('click', closeNewChat);
  $('newConversationForm').addEventListener('submit', event => {
    event.preventDefault();
    const phone = $('newConversationNumber').value.replace(/\D/g,'');
    if (!validPhone(phone)) {
      $('newConversationError').textContent = 'Informe um telefone válido com DDI e DDD (10 a 15 dígitos).';
      return;
    }
    closeNewChat();
    open(phone);
    $('advancedTools').open = false;
  });

  function status(text, type = '') {
    $('status').textContent = text;
    $('status').className = 'status ' + type;
  }
  function validPhone(value) { return /^[0-9]{10,15}$/.test(value); }
  // Copia somente o número completo, sem nome ou caracteres adicionais.
  // Não altera o estado do atendimento ou realiza chamadas à API.
  let copyPhoneRequest = 0;
  const copyPhoneButton = $('copyClientPhone');
  const copyPhoneLabel = $('copyClientPhoneLabel');
  const copyPhoneFeedback = $('copyClientPhoneFeedback');
  function syncCopyClientPhone() {
    const available = validPhone(selected);
    copyPhoneButton.hidden = !available;
    copyPhoneButton.disabled = !available;
    copyPhoneButton.dataset.phone = available ? selected : '';
    copyPhoneLabel.textContent = 'Copiar';
    copyPhoneButton.classList.remove('copied', 'copy-failed');
    copyPhoneFeedback.textContent = '';
  }
  async function copyPhoneToClipboard(phone) {
    // Clipboard API é a via principal. Em navegadores antigos, usa uma seleção
    // temporária sem tocar no campo da mensagem do cliente.
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(phone);
        return true;
      } catch (_) {
        // Em contextos sem permissão, tenta o método tradicional.
      }
    }
    const field = document.createElement('textarea');
    field.value = phone;
    field.readOnly = true;
    field.setAttribute('aria-hidden', 'true');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    field.style.left = '-9999px';
    const focused = document.activeElement;
    document.body.append(field);
    field.focus();
    field.select();
    let success = false;
    try {
      success = document.execCommand('copy');
    } catch (_) {
      success = false;
    } finally {
      field.remove();
      if (focused && typeof focused.focus === 'function') focused.focus({preventScroll:true});
    }
    return success;
  }
  copyPhoneButton.addEventListener('click', async () => {
    const phone = selected;
    if (!validPhone(phone) || copyPhoneButton.disabled) return;
    const requestId = ++copyPhoneRequest;
    copyPhoneButton.disabled = true;
    let copied = false;
    try {
      copied = await copyPhoneToClipboard(phone);
    } catch (_) {
      copied = false;
    }
    // Não aplicar feedback a outro cliente após troca de conversa.
    if (requestId !== copyPhoneRequest || selected !== phone) return;
    copyPhoneButton.disabled = false;
    copyPhoneButton.classList.toggle('copied', copied);
    copyPhoneButton.classList.toggle('copy-failed', !copied);
    copyPhoneLabel.textContent = copied ? 'Copiado' : 'Tentar';
    copyPhoneFeedback.textContent = copied
      ? 'Número completo do cliente copiado.'
      : 'Não foi possível copiar automaticamente. Selecione e copie o telefone pelas opções avançadas.';
  });

  // Aviso exclusivamente visual: a autorização de envio continua sendo
  // decidida pelo backend e pela Meta, nunca pelo relógio do navegador.
  let lastInboundAt = null;
  function updateWindowCountdown() {
    const badge = $('windowCountdown');
    if (!selected) {
      badge.hidden = true;
      badge.textContent = '';
      return;
    }
    badge.hidden = false;
    badge.className = 'window-countdown';
    if (!windowOpen) {
      badge.classList.add('closed');
      badge.textContent = 'Janela de 24h fechada · Retome com modelo aprovado e consentimento';
      return;
    }
    if (!lastInboundAt) {
      badge.textContent = 'Janela aberta · Prazo exato indisponível';
      return;
    }
    const remaining = lastInboundAt + 24 * 60 * 60 * 1000 - Date.now();
    if (remaining <= 0) {
      badge.classList.add('warning');
      badge.textContent = 'Janela possivelmente expirada · Confirme antes de enviar';
      return;
    }
    const totalMinutes = Math.ceil(remaining / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (remaining <= 2 * 60 * 60 * 1000) badge.classList.add('warning');
    badge.textContent = 'Janela de 24h · ' + hours + 'h ' +
      String(minutes).padStart(2, '0') + 'min restantes' +
      (remaining <= 2 * 60 * 60 * 1000 ? ' · Próxima do encerramento' : '');
  }
  setInterval(updateWindowCountdown, 60000);
  function setDisabled() {
    $('take').disabled = !selected || busy || human;
    $('take').hidden = !selected || human;
    $('release').disabled = !selected || busy || !human;
    $('send').disabled = !selected || busy || !human || !windowOpen || Boolean(recorder);
    $('mic').disabled = !selected || busy || !human || !windowOpen || Boolean(pendingAudio);
    $('audioFile').disabled = !selected || busy || Boolean(recorder);
    $('sendAudio').disabled = !pendingAudio || !selected || busy || !human || !windowOpen;
    $('cancelAudio').disabled = busy;
    $('attachmentMenu').disabled = !selected || busy || Boolean(recorder);
    $('mic').classList.toggle('recording', Boolean(recorder));
    $('mic').textContent = recorder ? '■' : '🎙';
    $('mic').setAttribute('aria-label', recorder ? 'Parar gravação' : 'Gravar mensagem de voz');
    $('pdf').disabled = !selected || busy;
    $('confirmVoucher').disabled = !pendingVoucher || !selected || busy || !human || !windowOpen;
    $('cancelVoucher').disabled = busy;
    $('voucherCaption').disabled = busy;

    $('sendTemplate').disabled = !selected || busy || !human;
    const pendingHuman = Boolean(contactForPhone(selected)?.aguardando);
    $('mode').textContent = human ? 'Humano ativo' : (pendingHuman ? 'Aguardando humano' : 'IA ativa');
    $('mobileModeLabel').textContent = !selected
      ? 'Selecione uma conversa para começar'
      : (human ? 'Humano ativo' : (pendingHuman ? 'Aguardando humano' : 'Recepção virtual'))
        + (windowOpen ? ' · Janela aberta' : ' · Janela fechada');
    $('windowInfo').textContent = windowOpen
      ? 'Janela aberta: mensagens livres e documentos permitidos.'
      : 'Janela de 24h fechada ou desconhecida: prepare anexos e aguarde resposta do cliente para enviar.';
  }
  async function request(path, opts = {}) {
    if (!api || !/^https:\/\//.test(api)) throw Error('Central não configurada. Falta URL HTTPS do servidor.');
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      location.replace('login.html?next=atendimento.html');
      throw Error('Sessão expirada. Faça login novamente.');
    }
    const response = await fetch(api + path, {
      method: opts.method || 'GET',
      headers: { 'Authorization': 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    });
    const parsed = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = Error(typeof parsed.detail === 'string' ? parsed.detail : 'Operação falhou (HTTP ' + response.status + ').');
      error.httpStatus = response.status;
      throw error;
    }
    return parsed;
  }
  let inboxFilter = 'all';
  function inboxTime(value) {
    if (!value) return '';
    const d = new Date(value);
    if (!Number.isFinite(d.getTime())) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString())
      return d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Ontem';
    return d.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit'});
  }
  function initials(name) {
    const words = name.trim().split(/\s+/).filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] || '?').slice(0,2))
      .toLocaleUpperCase('pt-BR');
  }
  // Fotos privadas: são baixadas somente por atendente autenticado.
  // Nunca usamos URLs públicas do Supabase nem expomos chaves no HTML.
  const contactPhotoCache = new Map();
  const contactPhotoPending = new Map();
  function contactForPhone(phone) {
    return leads.find(l => String(l.telefone_whatsapp || '') === String(phone)) ||
      (String(selectedContact?.telefone_whatsapp || '') === String(phone) ? selectedContact : null);
  }
  function discardContactPhoto(phone) {
    const cached = contactPhotoCache.get(phone);
    if (cached) URL.revokeObjectURL(cached.url);
    contactPhotoCache.delete(phone);
    for (const key of contactPhotoPending.keys()) {
      if (key.startsWith(phone + '|')) contactPhotoPending.delete(key);
    }
  }
  async function getContactPhoto(phone, revision) {
    const cached = contactPhotoCache.get(phone);
    if (cached?.revision === revision) return cached.url;
    const key = phone + '|' + revision;
    if (contactPhotoPending.has(key)) return contactPhotoPending.get(key);
    const promise = (async () => {
      const {data, error} = await supabase.auth.getSession();
      if (error || !data.session?.access_token) throw Error('Entre novamente na Central.');
      const result = await fetch(api + '/central/contatos/' + encodeURIComponent(phone) + '/foto', {
        headers: {'Authorization': 'Bearer ' + data.session.access_token},
        cache: 'no-store'
      });
      if (!result.ok) throw Error('Foto do cliente indisponível.');
      const blob = await result.blob();
      if (!blob.type.startsWith('image/jpeg') || !blob.size || blob.size > 100000)
        throw Error('Formato de foto inesperado.');
      // Uma edição mais recente pode ter invalidado este pedido enquanto ele carregava.
      if (contactPhotoPending.get(key) !== promise) return null;
      const old = contactPhotoCache.get(phone);
      if (old) URL.revokeObjectURL(old.url);
      const url = URL.createObjectURL(blob);
      contactPhotoCache.set(phone, {revision, url});
      return url;
    })().finally(() => {
      if (contactPhotoPending.get(key) === promise) contactPhotoPending.delete(key);
    });
    contactPhotoPending.set(key, promise);
    return promise;
  }
  function applyContactAvatar(element, contact) {
    const phone = String(contact?.telefone_whatsapp || '');
    const name = String(contact?.nome || '').trim();
    element.replaceChildren();
    element.textContent = name ? initials(name) : '+';
    element.classList.remove('has-contact-photo');
    const revision = String(contact?.foto_atualizada_em || '');
    element.dataset.photoRevision = revision;
    element.dataset.avatarPhone = phone;
    if (!contact?.tem_foto || !revision || !phone) return;
    function setImg(url) {
      if (!url || element.dataset.photoRevision !== revision || element.dataset.avatarPhone !== phone) return;
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.decoding = 'async';
      element.replaceChildren(img);
      element.classList.add('has-contact-photo');
    }
    const cached = contactPhotoCache.get(phone);
    if (cached?.revision === revision) setImg(cached.url);
    else getContactPhoto(phone, revision).then(setImg).catch(() => {});
  }

  let editingContactPhone = '';
  let editingContactInitialName = '';
  let editingContactDeletePhoto = false;
  let editingContactFile = null;
  let contactPreviewUrl = '';
  let contactEditBusy = false;
  const editor = $('contactEditor');
  function photoEditStatus(message, error = false) {
    $('contactEditorStatus').textContent = message;
    $('contactEditorStatus').classList.toggle('error', error);
  }
  function releaseContactPreview() {
    if (contactPreviewUrl) URL.revokeObjectURL(contactPreviewUrl);
    contactPreviewUrl = '';
  }
  function showContactEditPreview(url) {
    const img = $('contactEditorPhoto');
    if (!url) {
      img.hidden = true;
      img.removeAttribute('src');
      $('contactEditorInitials').hidden = false;
      return;
    }
    img.src = url;
    img.hidden = false;
    $('contactEditorInitials').hidden = true;
  }
  function closeContactEditor() {
    if (contactEditBusy) return;
    releaseContactPreview();
    $('contactPhotoFile').value = '';
    editingContactFile = null;
    editingContactPhone = '';
    if (editor.open) editor.close();
  }
  $('editContact').addEventListener('click', async () => {
    if (!selected || contactEditBusy) return;
    const phone = selected;
    const contact = contactForPhone(phone);
    const name = String(contact?.nome || '').trim();
    editingContactPhone = phone;
    editingContactInitialName = name;
    editingContactFile = null;
    editingContactDeletePhoto = false;
    releaseContactPreview();
    $('contactPhotoFile').value = '';
    $('contactNameField').value = name;
    $('contactEditorInitials').textContent = name ? initials(name) : '+';
    photoEditStatus('');
    $('removeContactPhoto').disabled = !contact?.tem_foto;
    showContactEditPreview(null);
    editor.showModal();
    if (contact?.tem_foto) {
      try {
        const url = await getContactPhoto(phone, String(contact.foto_atualizada_em || ''));
        if (editingContactPhone === phone && editor.open && !editingContactFile && !editingContactDeletePhoto)
          showContactEditPreview(url);
      } catch (_) {
        if (editingContactPhone === phone && editor.open) photoEditStatus('Foto atual indisponível. Você pode substituí-la.', true);
      }
    }
  });
  $('closeContactEditor').addEventListener('click', closeContactEditor);
  $('cancelContactEdit').addEventListener('click', closeContactEditor);
  editor.addEventListener('cancel', event => { if (contactEditBusy) event.preventDefault(); });
  editor.addEventListener('close', () => {
    releaseContactPreview();
    editingContactFile = null;
    editingContactPhone = '';
  });
  $('contactPhotoFile').addEventListener('change', () => {
    const file = $('contactPhotoFile').files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024 || !file.size) {
      photoEditStatus('Escolha uma foto de até 20 MB. Ela será reduzida antes do envio.', true);
      $('contactPhotoFile').value = '';
      return;
    }
    releaseContactPreview();
    contactPreviewUrl = URL.createObjectURL(file);
    editingContactFile = file;
    editingContactDeletePhoto = false;
    showContactEditPreview(contactPreviewUrl);
    $('removeContactPhoto').disabled = false;
    photoEditStatus('Foto escolhida. Toque em Salvar alterações para confirmar.');
  });
  $('contactNameField').addEventListener('input', () => {
    const text = $('contactNameField').value.trim();
    $('contactEditorInitials').textContent = text ? initials(text) : '+';
  });
  $('removeContactPhoto').addEventListener('click', () => {
    editingContactDeletePhoto = true;
    editingContactFile = null;
    $('contactPhotoFile').value = '';
    releaseContactPreview();
    showContactEditPreview(null);
    $('removeContactPhoto').disabled = true;
    photoEditStatus('Foto será removida quando você salvar.');
  });
  async function imageFileToJpeg(file) {
    if (!file || !file.size || file.size > 20 * 1024 * 1024) throw Error('Escolha uma foto de até 20 MB.');
    const previewUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(Error('Não foi possível abrir esta foto. Tente JPG ou PNG.'));
        img.src = previewUrl;
      });
      if (!img.naturalWidth || !img.naturalHeight) throw Error('Foto inválida.');
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error('O navegador não conseguiu preparar a foto.');
      const edge = Math.min(img.naturalWidth, img.naturalHeight);
      const x = Math.round((img.naturalWidth - edge) / 2);
      const y = Math.round((img.naturalHeight - edge) / 2);
      ctx.drawImage(img, x, y, edge, edge, 0, 0, size, size);
      const jpeg = canvas.toDataURL('image/jpeg', 0.8);
      if (!jpeg.startsWith('data:image/jpeg;base64,')) throw Error('Não foi possível converter a imagem para JPG.');
      return jpeg.slice('data:image/jpeg;base64,'.length);
    } finally {
      URL.revokeObjectURL(previewUrl);
    }
  }
  $('contactEditorForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (contactEditBusy || !editingContactPhone) return;
    const phone = editingContactPhone;
    const name = $('contactNameField').value.trim().replace(/\s+/g, ' ');
    const deletePhoto = editingContactDeletePhoto;
    const file = editingContactFile;
    contactEditBusy = true;
    $('saveContactEdit').disabled = true;
    $('cancelContactEdit').disabled = true;
    $('closeContactEditor').disabled = true;
    $('removeContactPhoto').disabled = true;
    photoEditStatus('Salvando informações...');
    try {
      if (file) {
        const jpeg = await imageFileToJpeg(file);
        await request('/central/contatos/' + phone + '/foto',
          {method:'POST', body:{foto_base64:jpeg}});
        discardContactPhoto(phone);
      } else if (deletePhoto) {
        await request('/central/contatos/' + phone + '/foto', {method:'DELETE'});
        discardContactPhoto(phone);
      }
      if (name !== editingContactInitialName) {
        await request('/central/contatos/' + phone + '/nome',
          {method:'PATCH', body:{nome:name}});
      }
      await refreshLeads({ full: true });
      if (selected === phone) await refreshSelectedContact(phone).catch(() => {});
      if (selected === phone) await open(phone, {silent:true});
      editor.close();
      status('Contato atualizado.', 'ok');
    } catch (error) {
      photoEditStatus(error.message || 'Não foi possível salvar o contato.', true);
    } finally {
      contactEditBusy = false;
      $('saveContactEdit').disabled = false;
      $('cancelContactEdit').disabled = false;
      $('closeContactEditor').disabled = false;
      $('removeContactPhoto').disabled = !editingContactFile && !contactForPhone(phone)?.tem_foto;
    }
  });
  function isMetaAds(lead) {
    return lead.origem_campanha === 'meta_click_to_whatsapp' &&
      /^[0-9]{6,40}$/.test(String(lead.origem_anuncio || ''));
  }
  const readRequests = new Map();
  let latestLoadedInbound = null;
  function isChatVisible() {
    return document.visibilityState === 'visible' &&
      (!mobileMedia.matches || chatView);
  }
  async function acknowledgeConversation(phone, messages) {
    if (!isChatVisible() || selected !== phone) return;
    const last = [...messages].reverse().find(row => row.papel === 'user' && row.id);
    if (!last) return;
    if (readRequests.get(phone) === last.id) return;
    readRequests.set(phone, last.id);
    try {
      await request('/central/conversas/' + encodeURIComponent(phone) + '/lida', {
        method: 'POST', body: {mensagem_id:last.id}
      });
      if (selected === phone) {
        const lead = leads.find(l => String(l.telefone_whatsapp) === phone);
        if (lead && Number(lead.nao_lidas || 0) > 0) {
          lead.nao_lidas = 0;
          renderLeads();
        }
      }
    } catch (_) {
      if (readRequests.get(phone) === last.id) readRequests.delete(phone);
      // Indicador não essencial: falha de confirmação não impede atendimento.
    }
  }
  function renderLeads() {
    renderInboxPagination();
    const unreadConversations = leads.filter(l => Number(l.nao_lidas || 0) > 0).length;
    const unreadChip = document.querySelector('.filter-chip[data-filter="unread"]');
    if (unreadChip) unreadChip.textContent = unreadConversations ? 'Não lidas (' + unreadConversations + (inboxCursor ? '+' : '') + ')' : 'Não lidas';
    const pending = leads.filter(l => l.aguardando).length;
    const chip = document.querySelector('.filter-chip[data-filter="waiting"]');
    if (chip) chip.textContent = pending ? 'Aguardando (' + pending + (inboxCursor ? '+' : '') + ')' : 'Aguardando';
    const adCount = leads.filter(isMetaAds).length;
    const partial = inboxCursor ? '+' : '';
    const adChip = document.querySelector('.filter-chip[data-filter="meta-ads"]');
    if (adChip) adChip.textContent = 'Meta Ads (' + adCount + partial + ')';
    const filter = $('search').value.trim().toLocaleLowerCase('pt-BR');
    const root = $('leads');
    // Manter a posição do atendente ao sincronizar a lista a cada 15 segundos.
    const previousScroll = root.scrollTop;
    root.replaceChildren();
    const visible = leads.filter(l => {
      const name = String(l.nome || '').trim().toLocaleLowerCase('pt-BR');
      const phone = String(l.telefone_whatsapp || '');
      const numericFilter = filter.replace(/\D/g, '');
      const matches = !inboxLegacy || !filter || name.includes(filter) || (numericFilter.length > 0 && phone.includes(numericFilter));
      return matches && (
        inboxFilter === 'all' ||
        (inboxFilter === 'meta-ads' && isMetaAds(l)) ||
        (inboxFilter === 'human' && l.humano) ||
        (inboxFilter === 'unread' && Number(l.nao_lidas || 0) > 0) ||
        (inboxFilter === 'waiting' && l.aguardando) ||
        (inboxFilter === 'ai' && !l.humano && !l.aguardando)
      );
    });
    if (!visible.length) {
      const p = document.createElement('div');
      p.className = 'empty';
      p.textContent = inboxPending || inboxSearchTimer ? 'Buscando conversas...' :
        inboxError ? 'Não foi possível atualizar as conversas.' :
        inboxCursor ? 'Nenhuma conversa nestes filtros entre as carregadas. Carregue mais para continuar.' :
        'Nenhuma conversa encontrada.';
      root.append(p);
      return;
    }
    const fragment = document.createDocumentFragment();
    // Igual ao WhatsApp: a última atividade vem sempre primeiro.
    // "Aguardando"/"Prioritário" continua identificado pelo selo e pelo filtro,
    // mas não mantém conversas antigas fixadas acima das mensagens novas.
    function conversationActivityTime(lead) {
      const times = [lead.ultima_previa_em, lead.ultima_mensagem_em]
        .map(value => value ? Date.parse(value) : NaN)
        .filter(Number.isFinite);
      return times.length ? Math.max(...times) : 0;
    }
    const ordered = [...visible].sort((a,b) =>
      conversationActivityTime(b) - conversationActivityTime(a) ||
      String(a.telefone_whatsapp || '').localeCompare(String(b.telefone_whatsapp || ''))
    );
    ordered.forEach(l => {
      const phone = String(l.telefone_whatsapp || '');
      const name = String(l.nome || '').trim();
      const displayName = name || '+' + phone;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lead inbox-lead' + (phone === selected ? ' active' : '');
      btn.setAttribute('aria-label', 'Abrir conversa com ' + displayName);
      const avatar = document.createElement('span');
      avatar.className = 'inbox-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      applyContactAvatar(avatar, l);
      const body = document.createElement('span');
      body.className = 'inbox-lead-body';
      const head = document.createElement('span');
      head.className = 'inbox-lead-head';
      const title = document.createElement('strong');
      title.textContent = displayName;
      const time = document.createElement('time');
      time.className = 'inbox-lead-time';
      time.textContent = inboxTime(l.ultima_previa_em || l.ultima_mensagem_em);
      if (l.ultima_previa_em) time.dateTime = l.ultima_previa_em;
      head.append(title, time);
      const unread = Math.max(0, Math.min(99, Number(l.nao_lidas || 0) || 0));
      if (unread) {
        btn.classList.add('has-unread');
        btn.setAttribute('aria-label', unread + ' mensagens não lidas. Abrir conversa com ' + displayName);
      }
      const previewRow = document.createElement('span');
      previewRow.className = 'inbox-lead-preview-row';
      const preview = document.createElement('span');
      preview.className = 'inbox-lead-preview';
      const last = String(l.ultima_previa || '').replace(/\s+/g, ' ').trim();
      const readablePreview = last.replace(/^\[(RECEPÇÃO|HUMANO)\]\s*/i, '');
      const voicePreview = readablePreview.startsWith('[Áudio recebido');
      preview.textContent = voicePreview ? '♫ Mensagem de voz' :
        readablePreview ? (l.ultima_previa_papel === 'assistant' ? 'Jeri Rota: ' : '') + readablePreview : 'Sem mensagens recentes';
      const footer = document.createElement('span');
      footer.className = 'inbox-lead-footer';
      const sub = document.createElement('span');
      sub.className = 'inbox-lead-phone';
      sub.textContent = name ? '+' + phone : '';
      const mode = document.createElement('span');
      mode.className = 'inbox-mode ' + (l.humano ? 'human' : (l.aguardando ? 'waiting' : 'ai'));
      mode.textContent = l.humano ? 'Humano ativo' : (l.aguardando ? (Number(l.fila_prioridade||0)>0 ? 'Prioritário' : 'Aguardando') : 'IA');
      footer.append(sub);
      if (isMetaAds(l)) {
        const origin = document.createElement('span');
        origin.className = 'inbox-ad-origin';
        origin.textContent = 'Meta Ads';
        origin.title = 'Anúncio Meta: ' + String(l.origem_anuncio);
        footer.append(origin);
      }
      footer.append(mode);
      previewRow.append(preview);
      if (unread) {
        const counter = document.createElement('span');
        counter.className = 'inbox-unread-count';
        counter.textContent = unread >= 99 ? '99+' : String(unread);
        counter.title = unread + ' mensagens recebidas ainda não vistas nesta Central';
        previewRow.append(counter);
      }
      body.append(head, previewRow, footer);
      btn.append(avatar, body);
      btn.addEventListener('click', () => open(phone));
      fragment.append(btn);
    });
    root.append(fragment);
    // O topo acompanha as novidades; quem rolou para contatos antigos
    // não é jogado para cima a cada sincronização automática.
    root.scrollTop = previousScroll <= 12 ? 0 : previousScroll;
  }
  // Paginação do inbox: somente a primeira página é consultada a cada 15 s.
  // A atualização manual percorre novamente as páginas já abertas, sem pular
  // registros quando a atividade altera a ordem entre duas requisições.
  function mergeInboxRows(previous, incoming) {
    const byPhone = new Map(previous.map(row => [String(row.telefone_whatsapp), row]));
    for (const row of incoming) byPhone.set(String(row.telefone_whatsapp), row);
    return [...byPhone.values()];
  }
  function renderInboxPagination() {
    const button = $('loadMoreConversations');
    button.hidden = !inboxCursor;
    button.disabled = inboxPending || Boolean(inboxSearchTimer);
    button.textContent = inboxPending ? 'Carregando...' : 'Carregar mais conversas';
    const info = $('conversationPageStatus');
    if (inboxPending || inboxSearchTimer) info.textContent = 'Buscando conversas...';
    else if (inboxError) info.textContent = inboxError;
    else if (inboxLegacy) info.textContent = 'Paginação ainda indisponível no servidor.';
    else if (inboxCursor) info.textContent = leads.length + ' carregadas · filtros nas conversas carregadas';
    else info.textContent = leads.length ? leads.length + ' conversas carregadas' : '';
  }
  async function fetchInboxPage(search, cursor) {
    const params = new URLSearchParams({ limite: String(INBOX_PAGE_SIZE) });
    if (search) params.set('busca', search);
    if (cursor) {
      params.set('apos_id', cursor.id);
      if (cursor.ultima_mensagem_em !== null) params.set('antes_em', cursor.ultima_mensagem_em);
    }
    try {
      const result = await request('/central/conversas/paginadas?' + params);
      if (!Array.isArray(result.conversas) ||
          (result.proximo_cursor && !result.proximo_cursor.id))
        throw Error('Resposta de paginação inválida.');
      return { rows: result.conversas, cursor: result.proximo_cursor || null, legacy: false };
    } catch (error) {
      // Manager e Bot têm deploys independentes. O backend anterior interpreta
      // "paginadas" como telefone inválido; somente nesse caso (ou 404) recua.
      if (cursor || !(error.httpStatus === 404 ||
          (error.httpStatus === 422 && error.message.startsWith('Telefone inválido')))) throw error;
      const rows = await request('/central/conversas');
      if (!Array.isArray(rows)) throw Error('Resposta de conversas inválida.');
      return { rows, cursor: null, legacy: true };
    }
  }
  async function refreshLeads({ full = false, append = false } = {}) {
    if ((inboxPending || inboxSearchTimer) && !full) return;
    if (append && !inboxCursor) return;
    const generation = ++inboxGeneration;
    const search = inboxSearch;
    const targetPages = full ? Math.max(1, inboxPageCount) : 1;
    const previousCursor = inboxCursor;
    inboxPending = true;
    inboxError = '';
    renderInboxPagination();
    try {
      let page = await fetchInboxPage(search, append ? previousCursor : null);
      if (generation !== inboxGeneration) return;
      let rows = page.rows;
      let pages = 1;
      while (full && page.cursor && pages < targetPages) {
        page = await fetchInboxPage(search, page.cursor);
        if (generation !== inboxGeneration) return;
        rows = mergeInboxRows(rows, page.rows);
        pages++;
      }
      if (append) {
        leads = mergeInboxRows(leads, rows);
        inboxCursor = page.cursor;
        inboxPageCount++;
      } else if (full || inboxPageCount <= 1 || !page.cursor || page.legacy) {
        leads = rows;
        inboxCursor = page.cursor;
        inboxPageCount = pages;
      } else {
        // Não apagar contatos antigos que o atendente já abriu na lista.
        // Manter o cursor da última página efetivamente carregada.
        leads = mergeInboxRows(leads, rows);
      }
      inboxLegacy = page.legacy;
      const current = leads.find(l => String(l.telefone_whatsapp) === selected);
      if (current) selectedContact = current;
      $('inboxConnection').textContent = 'Central sincronizada · Atualização automática';
      document.querySelector('.inbox-footer-dot').className = 'inbox-footer-dot online';
    } catch (error) {
      if (generation !== inboxGeneration) return;
      inboxError = 'Falha ao carregar conversas. Tente novamente.';
      $('inboxConnection').textContent = 'Falha na atualização. Tente novamente.';
      document.querySelector('.inbox-footer-dot').className = 'inbox-footer-dot offline';
      throw error;
    } finally {
      if (generation === inboxGeneration) {
        inboxPending = false;
        renderLeads();
      }
    }
  }
  async function refreshSelectedContact(phone) {
    // A busca atual pode não conter a conversa aberta (por exemplo, após editar
    // o nome). Consultar o número exato sem substituir a lista nem o cursor.
    if (!phone || inboxLegacy) return;
    const page = await fetchInboxPage(phone, null);
    const row = page.rows.find(item => String(item.telefone_whatsapp) === phone);
    if (!row) return;
    if (selected === phone) selectedContact = row;
    const index = leads.findIndex(item => String(item.telefone_whatsapp) === phone);
    if (index >= 0) leads[index] = row;
    renderLeads();
  }
  function searchInbox() {
    clearTimeout(inboxSearchTimer);
    inboxGeneration++;
    inboxSearch = $('search').value.trim().slice(0, 80);
    inboxCursor = null;
    inboxPageCount = 0;
    inboxPending = false;
    inboxError = '';
    leads = [];
    inboxSearchTimer = setTimeout(() => {
      inboxSearchTimer = null;
      refreshLeads({ full: true }).catch(() => {});
    }, 350);
    renderLeads();
  }

  // Preserva controles de áudio durante atualização automática do chat.
  let visibleMessageKeys = [];
  const incomingAudioCache = new Map();
  function releaseIncomingAudio() {
    for (const url of incomingAudioCache.values()) URL.revokeObjectURL(url);
    incomingAudioCache.clear();
    visibleMessageKeys = [];
  }
  async function fetchIncomingAudio(phone, messageId) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) throw Error('Sessão expirada. Faça login novamente.');
    const url = api + '/central/conversas/' + encodeURIComponent(phone) +
      '/audios/' + encodeURIComponent(messageId);
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + data.session.access_token },
      cache: 'no-store'
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Error(typeof result.detail === 'string' ? result.detail : 'Não foi possível abrir o áudio.');
    }
    const blob = await response.blob();
    if (!blob.size || !blob.type.startsWith('audio/')) throw Error('Formato de áudio inválido.');
    return blob;
  }
  // Figurinhas são buscadas sob demanda, com autenticação, sem URLs Meta públicas.
  const stickerUrls = new Map();
  function releaseStickerUrls() {
    for (const url of stickerUrls.values()) URL.revokeObjectURL(url);
    stickerUrls.clear();
  }
  async function fetchSticker(phone, messageId) {
    const {data,error} = await supabase.auth.getSession();
    if (error || !data.session?.access_token) throw Error('Sessão expirada. Faça login novamente.');
    const url = api + '/central/conversas/' + encodeURIComponent(phone) +
      '/figurinhas/' + encodeURIComponent(messageId);
    const response = await fetch(url, {
      headers:{Authorization:'Bearer ' + data.session.access_token},
      cache:'no-store'
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Error(typeof result.detail === 'string' ? result.detail : 'Figurinha indisponível.');
    }
    const blob = await response.blob();
    if (!blob.size || blob.size > 2*1024*1024 ||
        !['image/webp','image/png','image/jpeg'].includes(blob.type))
      throw Error('Formato de figurinha não suportado.');
    return blob;
  }
  // Documentos são recuperados sob demanda. Um único Blob fica no navegador
  // enquanto o visualizador está aberto; nenhuma credencial/URL Meta é exposta.
  const documentViewer = $('documentViewer');
  let documentViewerUrl = '';
  let documentViewerRequest = 0;
  function closeDocumentViewer() {
    documentViewerRequest++;
    $('documentViewerFrame').removeAttribute('src');
    $('documentViewerFrame').hidden = true;
    $('documentViewerImage').removeAttribute('src');
    $('documentViewerImage').hidden = true;
    for (const id of ['documentOpenLink','documentDownloadLink']) {
      $(id).hidden = true;
      $(id).removeAttribute('href');
    }
    if (documentViewerUrl) URL.revokeObjectURL(documentViewerUrl);
    documentViewerUrl = '';
    if (documentViewer.open) documentViewer.close();
  }
  $('closeDocumentViewer').addEventListener('click', closeDocumentViewer);
  documentViewer.addEventListener('cancel', event => {
    event.preventDefault();
    closeDocumentViewer();
  });
  function documentFilename(disposition, pdf) {
    let name = '';
    const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition || '');
    if (match) {
      try { name = decodeURIComponent(match[1]); } catch (_) {}
    }
    name = name.replace(/[\\/<>:"|?*\x00-\x1f\x7f]/g, '_').slice(0, 155);
    const extension = pdf ? /\.pdf$/i : /\.(txt|docx?|xlsx?|pptx?)$/i;
    return extension.test(name) ? name : (pdf ? 'documento.pdf' : 'documento.bin');
  }
  async function fetchDocument(phone, messageId) {
    const {data,error} = await supabase.auth.getSession();
    if (error || !data.session?.access_token) throw Error('Sessão expirada. Faça login novamente.');
    const response = await fetch(api + '/central/conversas/' + encodeURIComponent(phone) +
      '/documentos/' + encodeURIComponent(messageId), {
      headers:{Authorization:'Bearer ' + data.session.access_token},
      cache:'no-store'
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Error(typeof result.detail === 'string' ? result.detail : 'Documento indisponível.');
    }
    const blob = await response.blob();
    if (!blob.size || blob.size > 8*1024*1024 ||
        !['application/pdf','application/octet-stream'].includes(blob.type))
      throw Error('Formato ou tamanho do documento inválido.');
    const pdf = blob.type === 'application/pdf';
    return {blob,pdf,name:documentFilename(response.headers.get('Content-Disposition'), pdf)};
  }
  async function openDocumentViewer(row, phone) {
    if (selected !== phone || !row.documento_disponivel || !row.id) return;
    closeDocumentViewer();
    const generation = documentViewerRequest;
    $('documentViewerTitle').textContent = row.documento_nome || 'Documento';
    $('documentViewerStatus').textContent = 'Carregando documento...';
    $('documentOpenLink').textContent = 'Abrir PDF em nova aba';
    $('documentDownloadLink').textContent = 'Baixar documento';
    documentViewer.showModal();
    try {
      const file = await fetchDocument(phone,row.id);
      if (generation !== documentViewerRequest || selected !== phone || !documentViewer.open) return;
      documentViewerUrl = URL.createObjectURL(file.blob);
      $('documentViewerTitle').textContent = file.name;
      const download = $('documentDownloadLink');
      download.href = documentViewerUrl;
      download.download = file.name;
      download.hidden = false;
      if (file.pdf) {
        const preview = $('documentViewerFrame');
        preview.src = documentViewerUrl;
        preview.hidden = false;
        const open = $('documentOpenLink');
        open.href = documentViewerUrl;
        open.hidden = false;
        $('documentViewerStatus').textContent = 'Se a prévia não aparecer, abra o PDF em nova aba ou baixe o arquivo.';
      } else {
        $('documentViewerStatus').textContent = 'Este formato pode ser baixado e aberto no aplicativo compatível do seu aparelho.';
      }
    } catch (error) {
      if (generation !== documentViewerRequest || selected !== phone || !documentViewer.open) return;
      $('documentViewerStatus').textContent = error.message || 'Não foi possível carregar o documento.';
    }
  }
  function documentCard(row, phone) {
    const area = document.createElement('div');
    area.className = 'jr-document-card';
    const label = document.createElement('strong');
    label.className = 'jr-document-name';
    const legacyName = /^\[HUMANO\] Documento enviado: ([^\n]+)/.exec(String(row.conteudo || ''));
    label.textContent = row.documento_nome || legacyName?.[1] ||
      'Documento ' + (row.papel === 'assistant' ? 'enviado' : 'recebido');
    area.append(label);
    if (row.documento_disponivel && row.id) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'jr-document-load';
      open.textContent = row.documento_tipo === 'application/pdf' ? 'Visualizar PDF' : 'Ver documento';
      open.addEventListener('click', () => openDocumentViewer(row,phone));
      area.append(open);
    } else {
      const information = document.createElement('small');
      information.className = 'jr-document-unavailable';
      information.textContent = 'Arquivo não disponível no histórico. Solicite o reenvio.';
      area.append(information);
    }
    return area;
  }
  async function fetchIncomingImage(phone, messageId) {
    const {data,error} = await supabase.auth.getSession();
    if (error || !data.session?.access_token) throw Error('Sessão expirada. Faça login novamente.');
    const response = await fetch(api + '/central/conversas/' + encodeURIComponent(phone) +
      '/imagens/' + encodeURIComponent(messageId), {
      headers:{Authorization:'Bearer ' + data.session.access_token},
      cache:'no-store'
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Error(typeof result.detail === 'string' ? result.detail : 'Imagem indisponível.');
    }
    const blob = await response.blob();
    const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
    if (!blob.size || blob.size > 5*1024*1024 || !extensions[blob.type])
      throw Error('Formato ou tamanho da imagem inválido.');
    return {blob, name:'imagem-jeri-rota.' + extensions[blob.type]};
  }
  async function openImageViewer(row, phone) {
    if (selected !== phone || !row.imagem_disponivel || !row.id) return;
    closeDocumentViewer();
    const generation = documentViewerRequest;
    $('documentViewerTitle').textContent = 'Imagem recebida';
    $('documentViewerStatus').textContent = 'Carregando imagem...';
    $('documentOpenLink').textContent = 'Abrir imagem em nova aba';
    $('documentDownloadLink').textContent = 'Baixar imagem';
    documentViewer.showModal();
    try {
      const file = await fetchIncomingImage(phone,row.id);
      if (generation !== documentViewerRequest || selected !== phone || !documentViewer.open) return;
      documentViewerUrl = URL.createObjectURL(file.blob);
      const preview = $('documentViewerImage');
      preview.src = documentViewerUrl;
      preview.hidden = false;
      const open = $('documentOpenLink');
      open.href = documentViewerUrl;
      open.hidden = false;
      const download = $('documentDownloadLink');
      download.href = documentViewerUrl;
      download.download = file.name;
      download.hidden = false;
      $('documentViewerStatus').textContent = '';
    } catch (error) {
      if (generation !== documentViewerRequest || selected !== phone || !documentViewer.open) return;
      $('documentViewerStatus').textContent = error.message || 'Não foi possível carregar a imagem.';
    }
  }
  function imageCard(row, phone) {
    const area = document.createElement('div');
    area.className = 'jr-document-card jr-image-card';
    const title = document.createElement('strong');
    title.className = 'jr-document-name';
    title.textContent = 'Imagem recebida';
    area.append(title);
    if (row.imagem_disponivel && row.id) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'jr-document-load';
      open.textContent = 'Visualizar imagem';
      open.addEventListener('click', () => openImageViewer(row,phone));
      area.append(open);
    } else {
      const info = document.createElement('small');
      info.className = 'jr-document-unavailable';
      info.textContent = 'Imagem não disponível no histórico. Solicite o reenvio.';
      area.append(info);
    }
    return area;
  }
  // Respostas citadas usam apenas o ID da mensagem, nunca armazenam tokens de mídia.
  let replyTarget = null;
  const quotePane = $('jrQuoteCompose');
  const quotePaneText = $('jrQuoteComposeText');
  function cleanQuoteText(row) {
    const type = row.tipo_mensagem || 'text';
    const labels = {audio:'Mensagem de voz',image:'Imagem',document:'Documento',
      video:'Vídeo',sticker:'Figurinha'};
    if (labels[type]) return labels[type];
    return String(row.conteudo || '').replace(/^\[(?:HUMANO|RECEPÇÃO)\]\s*/,'').slice(0,240);
  }
  function clearReplyTarget() {
    replyTarget = null;
    quotePane.hidden = true;
    quotePaneText.textContent = '';
  }
  function selectReplyTarget(row, phone) {
    const id = String(row.mensagem_whatsapp_id || '');
    if (!/^[A-Za-z0-9._:/+=-]{5,200}$/.test(id) || selected !== phone) return;
    replyTarget = {id,phone};
    quotePaneText.textContent = cleanQuoteText(row) || 'Mensagem selecionada';
    quotePane.hidden = false;
    $('message').focus();
  }
  $('jrQuoteCancel').addEventListener('click', clearReplyTarget);
  function messageSignature(row) {
    return [row.id || row.criado_em, row.papel, row.conteudo,
      row.audio_disponivel ? 1 : 0, row.sticker_disponivel ? 1 : 0,
      row.imagem_disponivel ? 1 : 0, row.documento_disponivel ? 1 : 0, row.documento_nome || '', row.documento_tipo || '', row.citada_whatsapp_id || '',
      row.citacao?.conteudo || '',row.citacao?.disponivel ? 1 : 0,
      row.status_entrega || '',row.erro_entrega_codigo || ''].join('|');
  }
  function bubbleFor(row, phone) {
    const bubble = document.createElement('div');
    bubble.className = 'bubble' + (row.papel === 'assistant' ? ' out' : '');
    if (row.id) bubble.dataset.messageId = String(row.id);
    const raw = String(row.conteudo || '');
    const hasAudio = row.papel === 'user' && Boolean(row.audio_disponivel && row.id);
    let cleanText = raw;
    let origin = '';
    if (row.papel === 'assistant' && raw.startsWith('[RECEPÇÃO] ')) {
      cleanText = raw.slice('[RECEPÇÃO] '.length);
      origin = 'RECEPÇÃO VIRTUAL';
    } else if (row.papel === 'assistant' && raw.startsWith('[HUMANO] ')) {
      cleanText = raw.slice('[HUMANO] '.length);
      origin = 'ATENDENTE';
    }
    if (origin) {
      const label = document.createElement('span');
      label.className = 'bubble-origin';
      label.textContent = origin;
      bubble.append(label);
    }
    if (row.citada_whatsapp_id) {
      const quoted = document.createElement('div');
      quoted.className = 'jr-quoted-preview';
      if (row.citacao?.id) {
        quoted.classList.add('jr-quoted-clickable');
        quoted.setAttribute('role','button');
        quoted.setAttribute('tabindex','0');
        quoted.setAttribute('aria-label','Localizar mensagem original no histórico');
        quoted.addEventListener('click',() => locateQuotedMessage(row.citacao.id,phone));
        quoted.addEventListener('keydown',event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            locateQuotedMessage(row.citacao.id,phone);
          }
        });
      }
      const quotedBy = document.createElement('strong');
      quotedBy.textContent = row.citacao?.disponivel
        ? (row.citacao.papel === 'assistant' ? 'Jeri Rota' : 'Cliente')
        : 'Mensagem citada';
      const quotedText = document.createElement('span');
      const quotedType = row.citacao?.tipo_mensagem || 'text';
      const quotedLabels = {audio:'Mensagem de voz',image:'Imagem',document:'Documento',
        video:'Vídeo',sticker:'Figurinha'};
      quotedText.textContent = row.citacao?.disponivel
        ? (quotedLabels[quotedType] || String(row.citacao.conteudo || '')
          .replace(/^\[(?:HUMANO|RECEPÇÃO)\]\s*/,'').slice(0,240))
        : 'Mensagem original não disponível no histórico';
      quoted.append(quotedBy, quotedText);
      bubble.append(quoted);
    }
    const content = document.createElement('div');
    content.className = 'bubble-text';
    content.textContent = hasAudio && raw.startsWith('[Áudio recebido')
      ? 'Mensagem de voz recebida' : cleanText;
    bubble.append(content);
    if (row.tipo_mensagem === 'document' || raw.startsWith('[Documento recebido]')) {
      const caption = cleanText.replace(/^\[Documento recebido\]\s*/, '')
        .replace(/^Documento enviado:[^\n]*(?:\n|$)/, '').trim();
      content.textContent = caption;
      content.hidden = !caption;
      bubble.append(documentCard(row,phone));
    } else if (row.papel === 'user' && (row.tipo_mensagem === 'image' || raw.startsWith('[Imagem recebida]'))) {
      const caption = cleanText.replace(/^\[Imagem recebida\]\s*/, '').trim();
      content.textContent = caption;
      content.hidden = !caption;
      bubble.append(imageCard(row,phone));
    } else if (hasAudio) {
      const area = document.createElement('div');
      area.className = 'received-audio';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'received-audio-button';
      button.textContent = '▶ Ouvir áudio';
      button.setAttribute('aria-label', 'Ouvir áudio recebido do cliente');
      const player = document.createElement('audio');
      player.controls = true;
      player.preload = 'none';
      player.hidden = true;
      player.setAttribute('aria-label', 'Áudio recebido');
      const error = document.createElement('span');
      error.className = 'received-audio-error';
      error.hidden = true;
      button.addEventListener('click', async () => {
        button.disabled = true;
        button.textContent = 'Carregando áudio...';
        error.hidden = true;
        try {
          let url = incomingAudioCache.get(row.id);
          if (!url) {
            const audioBlob = await fetchIncomingAudio(phone, row.id);
            if (selected !== phone) return;
            url = URL.createObjectURL(audioBlob);
            incomingAudioCache.set(row.id, url);
          }
          if (selected !== phone) return;
          player.src = url;
          player.hidden = false;
          button.hidden = true;
          // Após o download, o Safari pode pedir um toque no controle de reprodução.
          player.play().catch(() => {});
        } catch (ex) {
          error.textContent = ex.message || 'Falha ao carregar o áudio.';
          error.hidden = false;
          button.disabled = false;
          button.textContent = '↻ Tentar ouvir áudio';
        }
      });
      area.append(button, player, error);
      bubble.append(area);
    } else if (row.papel === 'user' && row.tipo_mensagem === 'sticker' &&
               row.sticker_disponivel && row.id) {
      const area = document.createElement('div');
      area.className = 'jr-incoming-sticker';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'jr-sticker-load';
      open.textContent = 'Ver figurinha';
      open.setAttribute('aria-label','Visualizar figurinha recebida');
      const img = document.createElement('img');
      img.alt = 'Figurinha recebida do cliente';
      img.loading = 'lazy';
      img.hidden = true;
      const error = document.createElement('span');
      error.className = 'received-audio-error';
      error.hidden = true;
      open.addEventListener('click', async () => {
        open.disabled = true;
        open.textContent = 'Carregando figurinha...';
        error.hidden = true;
        try {
          let url = stickerUrls.get(row.id);
          if (!url) {
            const blob = await fetchSticker(phone,row.id);
            if (selected !== phone) return;
            url = URL.createObjectURL(blob);
            stickerUrls.set(row.id,url);
          }
          if (selected !== phone) return;
          img.src = url;
          img.hidden = false;
          open.hidden = true;
          content.hidden = true;
        } catch (ex) {
          error.textContent = ex.message || 'Não foi possível carregar a figurinha.';
          error.hidden = false;
          open.disabled = false;
          open.textContent = 'Tentar novamente';
        }
      });
      area.append(open,img,error);
      bubble.append(area);
    } else if (row.papel === 'user' && raw.startsWith('[Áudio recebido')) {
      const legacy = document.createElement('div');
      legacy.className = 'received-audio-legacy';
      legacy.textContent = 'Este áudio foi recebido antes da atualização. Peça ao cliente para reenviar.';
      bubble.append(legacy);
    }
    const meta = document.createElement('small');
    meta.className = 'bubble-time';
    const created = new Date(row.criado_em);
    meta.textContent = Number.isNaN(created.getTime()) ? '' :
      created.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
    bubble.append(meta);
    if (row.papel === 'assistant' && row.mensagem_whatsapp_id) {
      const delivery = document.createElement('small');
      delivery.className = 'jr-delivery-status';
      const state = row.status_entrega || 'unknown';
      const labels = {
        accepted:'⏳ Aceito pela Meta · entrega não confirmada',
        sent:'✓ Enviado pela Meta · entrega não confirmada',
        delivered:'✓✓ Entregue ao destinatário',
        read:'✓✓ Lido pelo destinatário',
        failed:'⚠ Não entregue',
        unknown:'⏳ Entrega não verificada'
      };
      delivery.textContent = labels[state] || labels.unknown;
      if (state === 'failed' && /^[0-9]{1,10}$/.test(String(row.erro_entrega_codigo || '')))
        delivery.textContent += ' · Código Meta ' + row.erro_entrega_codigo;
      if (state === 'failed') delivery.classList.add('jr-delivery-failed');
      bubble.append(delivery);
    }
    if (typeof row.mensagem_whatsapp_id === 'string' &&
        /^[A-Za-z0-9._:/+=-]{5,200}$/.test(row.mensagem_whatsapp_id)) {
      const respond = document.createElement('button');
      respond.type = 'button';
      respond.className = 'jr-quote-reply-button';
      respond.textContent = '↩ Responder';
      respond.setAttribute('aria-label','Responder a esta mensagem');
      respond.addEventListener('click', () => selectReplyTarget(row, phone));
      bubble.append(respond);
    }
    return bubble;
  }
  function dateCode(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return [date.getFullYear(),date.getMonth()+1,date.getDate()].join('-');
  }
  function dayLabel(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const today = new Date();
    if (date.toDateString() === today.toDateString()) return 'HOJE';
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return 'ONTEM';
    return date.toLocaleDateString('pt-BR', {day:'2-digit',month:'long',year:'numeric'});
  }
  // Paginação sob demanda: não muda a consulta inicial nem o envio de mensagens.
  let historicalRows = [];
  let recentRows = [];
  let historyHasMore = false;
  let historyBusy = false;
  let historyError = '';
  function mergedHistory() {
    const seen = new Set();
    return [...historicalRows, ...recentRows]
      .filter(row => {
        const key = String(row.id || row.criado_em + '|' + row.papel + '|' + row.conteudo);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((x,y) => Date.parse(x.criado_em) - Date.parse(y.criado_em));
  }
  function historyLoadControl() {
    if (!historyHasMore && !historyError) return null;
    const section = document.createElement('div');
    section.className = 'history-load';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'history-load-button';
    button.disabled = historyBusy;
    button.textContent = historyBusy ? 'Carregando...' : 'Carregar mensagens anteriores';
    button.addEventListener('click', loadPreviousMessages);
    section.append(button);
    if (historyError) {
      const hint = document.createElement('span');
      hint.className = 'history-load-error';
      hint.textContent = historyError;
      section.append(hint);
    }
    return section;
  }
  async function loadPreviousMessages() {
    const phone = selected;
    if (historyBusy || !historyHasMore || !validPhone(phone)) return;
    const all = mergedHistory();
    const first = all[0];
    if (!first?.criado_em) return;
    const requestPhone = phone;
    const previousRoot = $('messages');
    const heightBefore = previousRoot.scrollHeight;
    const topBefore = previousRoot.scrollTop;
    historyBusy = true;
    historyError = '';
    renderMessages(all,phone);
    try {
      const result = await request('/central/conversas/' + encodeURIComponent(phone) +
        '/anteriores?antes=' + encodeURIComponent(first.criado_em));
      if (selected !== requestPhone) return;
      const older = Array.isArray(result.mensagens) ? result.mensagens : [];
      historicalRows = [...older, ...historicalRows];
      historyHasMore = result.tem_anteriores === true;
      historyError = '';
      renderMessages(mergedHistory(),phone);
      // Ao inserir mensagens acima, manter a mesma mensagem visível na tela.
      previousRoot.scrollTop = topBefore + previousRoot.scrollHeight - heightBefore;
    } catch (error) {
      if (selected === requestPhone) {
        historyError = 'Não foi possível carregar. Tente novamente.';
        renderMessages(mergedHistory(),phone);
      }
    } finally {
      if (selected === requestPhone) {
        historyBusy = false;
        renderMessages(mergedHistory(),phone);
      } else {
        historyBusy = false;
      }
    }
  }
  let locatingQuote = false;
  async function locateQuotedMessage(messageId, phone) {
    if (!messageId || locatingQuote || selected !== phone) return;
    locatingQuote = true;
    try {
      // Procura primeiro no histórico já carregado. Se não estiver, percorre
      // páginas antigas com limite para não sobrecarregar o Supabase.
      for (let i = 0; i < 12 && selected === phone; i++) {
        const bubble = Array.from($('messages').querySelectorAll('.bubble[data-message-id]'))
          .find(node => node.dataset.messageId === String(messageId));
        if (bubble) {
          bubble.scrollIntoView({block:'center',behavior:'smooth'});
          bubble.classList.add('jr-quoted-highlight');
          window.setTimeout(() => bubble.classList.remove('jr-quoted-highlight'),2300);
          return;
        }
        if (!historyHasMore || historyBusy) break;
        const before = mergedHistory().length;
        await loadPreviousMessages();
        if (mergedHistory().length <= before) break;
      }
      if (selected === phone) status('A mensagem original não está no trecho carregado. Use Carregar mensagens anteriores para continuar a busca.', 'error');
    } finally {
      locatingQuote = false;
    }
  }
    function renderMessages(rows, phone) {
    const root = $('messages');
    const keys = rows.map(messageSignature);
    const samePhone = displayedPhone === phone;
    const onlyAppend = samePhone && visibleMessageKeys.length <= keys.length &&
      visibleMessageKeys.every((key, i) => key === keys[i]);
    if (onlyAppend && visibleMessageKeys.length === keys.length) {
      const previous = root.querySelector(':scope > .history-load');
      if (previous) previous.remove();
      const control = historyLoadControl();
      if (control) root.prepend(control);
      return;
    }
    const atBottom = !samePhone || root.scrollHeight - root.clientHeight - root.scrollTop < 110;
    const previousTop = root.scrollTop;
    if (!samePhone) { releaseIncomingAudio(); releaseStickerUrls(); }
    displayedPhone = phone;
    const from = onlyAppend ? visibleMessageKeys.length : 0;
    if (!onlyAppend) root.replaceChildren();
    if (!onlyAppend) {
      const control = historyLoadControl();
      if (control) root.append(control);
    }
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Ainda não há mensagens armazenadas para este telefone.';
      root.append(empty);
    } else {
      const fragment = document.createDocumentFragment();
      let previousDay = from > 0 ? dateCode(rows[from - 1].criado_em) : '';
      for (let i = from; i < rows.length; i++) {
        const currentDay = dateCode(rows[i].criado_em);
        if (currentDay && currentDay !== previousDay) {
          const label = document.createElement('div');
          label.className = 'message-day';
          label.textContent = dayLabel(rows[i].criado_em);
          fragment.append(label);
        }
        fragment.append(bubbleFor(rows[i], phone));
        previousDay = currentDay;
      }
      root.append(fragment);
    }
    visibleMessageKeys = keys;
    root.scrollTop = atBottom ? root.scrollHeight : previousTop;
  }
  async function open(phone, { silent = false } = {}) {
    if (!validPhone(phone)) { status('Informe o telefone com DDI e DDD, somente números.', 'error'); return; }
    const requestId = ++openRequestId;
    const changingConversation = selected !== phone;
    if (changingConversation) { releaseIncomingAudio(); releaseStickerUrls(); closeDocumentViewer(); }
    if (changingConversation && pendingVoucher) clearVoucher();
    if (changingConversation) clearAudio();
    if (changingConversation) {
      $('attachmentOptions').hidden = true;
      $('attachmentMenu').setAttribute('aria-expanded', 'false');
    }
    selected = phone;
    if (changingConversation) {
      clearReplyTarget();
      historicalRows = [];
      recentRows = [];
      historyHasMore = false;
      historyBusy = false;
      historyError = '';
      copyPhoneRequest++;
      syncCopyClientPhone();
      lastInboundAt = null;
      $('windowCountdown').hidden = true;
    }
    if (!silent) showChat();
    $('phone').value = phone;
    const contact = contactForPhone(phone);
    if (contact) selectedContact = contact;
    else if (changingConversation) selectedContact = null;
    const contactName = String(contact?.nome || '').trim();
    $('title').textContent = contactName || '+' + phone;
    applyContactAvatar($('chatAvatar'), contact || {telefone_whatsapp:phone, nome:contactName});
    $('editContact').disabled = false;
    closeChatOptions();
    if (changingConversation) {
      displayedPhone = '';
      $('messages').replaceChildren();
      const loading = document.createElement('div');
      loading.className = 'empty'; loading.textContent = 'Carregando conversa...';
      $('messages').append(loading);
    }
    renderLeads();
    try {
      const data = await request('/central/conversas/' + phone);
      if (requestId !== openRequestId || selected !== phone) return;
      human = Boolean(data.humano);
      windowOpen = Boolean(data.janela_aberta);
      const incoming = (data.mensagens || []).filter(m => m.papel === 'user' && m.criado_em);
      lastInboundAt = incoming.reduce((latest, m) => {
        const time = Date.parse(m.criado_em);
        return Number.isFinite(time) ? Math.max(latest || 0, time) : latest;
      }, null);
      updateWindowCountdown();
      recentRows = data.mensagens || [];
      if (changingConversation) historyHasMore = recentRows.length >= 100;
      renderMessages(mergedHistory(), phone);
      if (isChatVisible()) acknowledgeConversation(phone, data.mensagens || []).catch(() => {});
      setDisabled();
      if (!silent) status('Conversa carregada.', 'ok');
    } catch (error) {
      if (requestId === openRequestId && !silent) status(error.message, 'error');
    }
  }
  async function action(fn) {
    if (busy || !selected) return;
    busy = true; setDisabled();
    try { await fn(); status('Operação concluída e confirmada pelo servidor.', 'ok'); await open(selected); await refreshLeads(); await refreshSelectedContact(selected).catch(() => {}); }
    catch (error) { status(error.message, 'error'); }
    finally { busy = false; setDisabled(); }
  }
  $('reload').addEventListener('click', () => refreshLeads({ full: true }).catch(e => status(e.message, 'error')));
  $('loadMoreConversations').addEventListener('click', () =>
    refreshLeads({ append: true }).catch(e => status(e.message, 'error')));
  $('search').addEventListener('input', searchInbox);
  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      inboxFilter = chip.dataset.filter;
      document.querySelectorAll('.filter-chip').forEach(other => {
        const active = other === chip;
        other.classList.toggle('active', active);
        other.setAttribute('aria-pressed', String(active));
      });
      renderLeads();
    });
  });
  $('openPhone').addEventListener('click', () => open($('phone').value.trim().replace(/\D/g, '')));
  $('take').addEventListener('click', () => action(async () => {
    await request('/central/modo', { method:'POST', body: {telefone:selected, humano:true} });
    human = true;
  }));
  $('release').addEventListener('click', () => action(async () => {
    await request('/central/modo', { method:'POST', body: {telefone:selected, humano:false} });
    human = false;
  }));
  // A caixa cresce com o texto em vez de esconder as linhas digitadas.
  // Mensagens longas permanecem navegáveis sem aumentar indefinidamente o composer.
  const chatMessageField = $('message');
  function resizeChatMessageField() {
    // Corrige o antigo limite de 100px e o scroll que cortava o início do rascunho.
    // Mede a altura natural ANTES de aplicar o limite. A área de envio expande para cima.
    const isMobile = window.matchMedia('(max-width:750px)').matches;
    const viewportHeight = window.visualViewport?.height || window.innerHeight;
    const maxHeight = Math.max(92, Math.min(isMobile ? 210 : 292,
      Math.floor(viewportHeight * (isMobile ? 0.35 : 0.43))));
    chatMessageField.style.height = 'auto';
    chatMessageField.style.maxHeight = maxHeight + 'px';
    const naturalHeight = chatMessageField.scrollHeight;
    const targetHeight = Math.max(45, Math.min(naturalHeight, maxHeight));
    chatMessageField.style.height = targetHeight + 'px';
    chatMessageField.style.overflowY = naturalHeight > targetHeight + 2 ? 'auto' : 'hidden';
    // O container havia ficado com scrollTop no fim ao fechar "Opções avançadas".
    // Sem esse reset, o campo cresce, mas suas primeiras linhas ficam escondidas.
    const composer = chatMessageField.closest('.composer');
    if (composer && !$('advancedTools').open) composer.scrollTop = 0;
  }
  chatMessageField.addEventListener('input', resizeChatMessageField);
  window.addEventListener('resize', resizeChatMessageField);
  window.visualViewport?.addEventListener('resize', resizeChatMessageField);
  resizeChatMessageField();
  $('message').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!$('send').disabled && $('message').value.trim()) $('send').click();
    }
  });
  // O menu fica no document.body para não ser cortado pela área de digitação
  // (que possui overflow-y:auto). Também funciona enquanto o cliente não respondeu.
  const attachmentOptions = $('attachmentOptions');
  document.body.appendChild(attachmentOptions);
  function closeAttachmentMenu() {
    attachmentOptions.hidden = true;
    $('attachmentMenu').setAttribute('aria-expanded', 'false');
  }
  function toggleAdvancedTools() {
    const details = $('advancedTools');
    details.open = !details.open;
    closeAttachmentMenu();
    closeChatOptions();
    if (details.open) {
      details.closest('.composer').scrollTop = details.closest('.composer').scrollHeight;
      details.querySelector('summary').focus();
    } else {
      details.closest('.composer').scrollTop = 0;
      resizeChatMessageField();
    }
  }
  $('advancedTools').addEventListener('toggle', () => {
    if (!$('advancedTools').open) {
      $('advancedTools').closest('.composer').scrollTop = 0;
      resizeChatMessageField();
    }
  });
  $('advancedShortcut').addEventListener('click', toggleAdvancedTools);
  $('advancedHeader').addEventListener('click', toggleAdvancedTools);

  function placeAttachmentMenu() {
    const rect = $('attachmentMenu').getBoundingClientRect();
    const width = attachmentOptions.offsetWidth || 215;
    const height = attachmentOptions.offsetHeight || 102;
    attachmentOptions.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    attachmentOptions.style.top = Math.max(8, rect.top - height - 8) + 'px';
  }
  $('attachmentMenu').addEventListener('click', () => {
    if ($('attachmentMenu').disabled) return;
    if (!attachmentOptions.hidden) {
      closeAttachmentMenu();
      return;
    }
    attachmentOptions.hidden = false;
    placeAttachmentMenu();
    $('attachmentMenu').setAttribute('aria-expanded', 'true');
  });
  document.addEventListener('click', event => {
    if (!$('attachmentMenu').contains(event.target) && !attachmentOptions.contains(event.target))
      closeAttachmentMenu();
  });
  window.addEventListener('resize', () => { if (!attachmentOptions.hidden) placeAttachmentMenu(); });
  $('messages').addEventListener('scroll', closeAttachmentMenu);
  $('send').addEventListener('click', () => action(async () => {
    const texto = $('message').value.trim();
    if (!texto) throw Error('Escreva uma mensagem.');
    const quoted = replyTarget && replyTarget.phone === selected ? replyTarget.id : null;
    await request('/central/mensagens', { method:'POST',
      body: {telefone:selected, texto, ...(quoted ? {resposta_para_id:quoted} : {})} });
    clearReplyTarget();
    $('message').value = '';
    resizeChatMessageField();
  }));
  let modelPickerMode = 'loading';
  async function loadTemplateOptions() {
    const select = $('templateSelect');
    const info = $('templateHelp');
    const manual = $('templateManualRow');
    const previouslySelected = select.value;
    select.replaceChildren(new Option('Carregando modelos...', ''));
    select.disabled = true;
    modelPickerMode = 'loading';
    try {
      const result = await request('/central/modelos-disponiveis');
      const names = Array.isArray(result.modelos)
        ? [...new Set(result.modelos.filter(name => typeof name === 'string' && /^[a-z0-9_]{1,100}$/.test(name)))]
        : [];
      select.replaceChildren();
      if (!names.length) {
        select.append(new Option('Nenhum modelo autorizado no Render', ''));
        modelPickerMode = 'empty';
        info.textContent = 'Configure CENTRAL_TEMPLATE_NAMES no Render para liberar modelos. Não é possível enviar sem autorização.';
        manual.hidden = true;
      } else {
        for (const name of names) select.append(new Option(name.replace(/_/g, ' '), name));
        const candidate = names.includes(previouslySelected) ? previouslySelected
          : names.includes($('templateName').value.trim()) ? $('templateName').value.trim()
          : names[0];
        select.value = candidate;
        select.disabled = false;
        modelPickerMode = 'ready';
        manual.hidden = true;
        info.textContent = names.length === 1 ? '1 modelo disponível para envio.' : names.length + ' modelos disponíveis para envio.';
      }
    } catch (error) {
      // Em versões mistas do deploy, preservar o fluxo manual existente.
      select.replaceChildren(new Option('Lista indisponível; digite o modelo abaixo', ''));
      modelPickerMode = 'fallback';
      manual.hidden = false;
      info.textContent = 'Não foi possível carregar as opções. Use o nome técnico que já está autorizado no Render.';
    }
  }
  $('advancedTools').addEventListener('toggle', () => {
    if ($('advancedTools').open && modelPickerMode !== 'ready') loadTemplateOptions().catch(() => {});
  });
  $('sendTemplate').addEventListener('click', () => action(async () => {
    if (modelPickerMode === 'loading') throw Error('Aguarde o carregamento dos modelos.');
    if (modelPickerMode === 'empty') throw Error('Nenhum modelo liberado em CENTRAL_TEMPLATE_NAMES no Render.');
    const nome = (modelPickerMode === 'ready' ? $('templateSelect').value : $('templateName').value).trim();
    if (!/^[a-z0-9_]{1,100}$/.test(nome)) throw Error('Escolha um modelo válido para iniciar contato.');
    if (!$('consent').checked) throw Error('Confirme o consentimento do cliente para iniciar contato.');
    await request('/central/modelos', { method:'POST', body: {telefone:selected, nome, idioma:'pt_BR', consentimento_confirmado:true} });
    $('consent').checked = false;
  }));
  function clearVoucher() {
    pendingVoucher = null;
    $('pdf').value = '';
    $('voucherCaption').value = '';
    $('voucherPreview').hidden = true;
    $('voucherFileName').textContent = '';
    $('voucherCaptionLength').textContent = '0';
    setDisabled();
  }
  $('pdf').addEventListener('change', () => {
    $('attachmentOptions').hidden = true;
    $('attachmentMenu').setAttribute('aria-expanded', 'false');
    const file = $('pdf').files?.[0];
    if (!file) return;
    if (!selected || busy) {
      clearVoucher();
      status('Selecione uma conversa antes de anexar o voucher.', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024 || file.size < 5 || !/\.pdf$/i.test(file.name)) {
      clearVoucher();
      status('Escolha um PDF de até 8 MB.', 'error');
      return;
    }
    pendingVoucher = {file, telefone: selected};
    $('voucherFileName').textContent = file.name;
    $('voucherCaption').value =
      'Olá! Segue em anexo seu voucher da Jeri Rota.\n\n' +
      'Por favor, confira os dados da reserva, a data, o horário e os locais de embarque e desembarque.\n\n' +
      'Em caso de dúvidas, estamos à disposição.\n\nEquipe Jeri Rota';
    $('voucherCaptionLength').textContent = String($('voucherCaption').value.length);
    $('voucherPreview').hidden = false;
    setDisabled();
    $('voucherCaption').focus();
    status(windowOpen && human
      ? 'Revise a mensagem e confirme o envio do voucher.'
      : 'Voucher preparado. Para enviar, assuma a conversa e aguarde a janela de 24 horas abrir.');
  });
  $('voucherCaption').addEventListener('input', () => {
    $('voucherCaptionLength').textContent = String($('voucherCaption').value.length);
  });
  $('cancelVoucher').addEventListener('click', clearVoucher);
  $('confirmVoucher').addEventListener('click', () => action(async () => {
    if (!pendingVoucher || pendingVoucher.telefone !== selected)
      throw Error('Selecione novamente o voucher para este cliente.');
    const file = pendingVoucher.file;
    const legenda = $('voucherCaption').value.trim();
    if (legenda.length > 1024) throw Error('A legenda deve ter até 1024 caracteres.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let i=0; i<bytes.length; i+=8192)
      binary += String.fromCharCode(...bytes.subarray(i,i+8192));
    await request('/central/documentos', { method:'POST', body: {
      telefone:selected, nome_arquivo:file.name, legenda, pdf_base64:btoa(binary)
    }});
    clearVoucher();
  }));
  function clearAudio() {
    discardRecording = true;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    recorder = null;
    if (recordingStream) recordingStream.getTracks().forEach(track => track.stop());
    recordingStream = null;
    pendingAudio = null;
    $('audioFile').value = '';
    $('audioPreview').hidden = true;
    $('audioPlayer').removeAttribute('src');
    $('audioPlayer').load();
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    audioPreviewUrl = '';
    $('recordingInfo').textContent = 'Ouça antes de enviar';
    setDisabled();
  }
  function showAudio(blob, name, gravado, phone) {
    if (phone !== selected) return;
    clearAudio();
    pendingAudio = { blob, name, gravado, telefone: phone };
    audioPreviewUrl = URL.createObjectURL(blob);
    $('audioPlayer').src = audioPreviewUrl;
    $('audioTitle').textContent = gravado ? 'Mensagem de voz' : name;
    $('audioPreview').hidden = false;
    setDisabled();
    status(windowOpen && human
      ? 'Ouça o áudio e confirme o envio para este cliente.'
      : 'Áudio preparado. Para enviar, assuma a conversa e aguarde a janela de 24 horas abrir.');
  }
  $('audioFile').addEventListener('change', () => {
    $('attachmentOptions').hidden = true;
    $('attachmentMenu').setAttribute('aria-expanded', 'false');
    const file = $('audioFile').files?.[0];
    if (!file) return;
    if (!selected || busy || file.size > 8 * 1024 * 1024 || !file.size) {
      $('audioFile').value = '';
      status('Selecione uma conversa e um áudio de até 8 MB.', 'error');
      return;
    }
    showAudio(file, file.name, false, selected);
  });
  $('mic').addEventListener('click', async () => {
    if (recorder) {
      if (recorder.state === 'recording') recorder.stop();
      recorder = null;
      setDisabled();
      return;
    }
    if (!selected || busy || !human || !windowOpen || pendingAudio) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      status('Este navegador não permite gravação de áudio. Use o anexo de áudio.', 'error');
      return;
    }
    const phone = selected;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (selected !== phone || busy || !human || !windowOpen) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      recordingStream = stream;
      discardRecording = false;
      const formats = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4'];
      const supported = formats.find(t => MediaRecorder.isTypeSupported(t));
      const media = supported ? new MediaRecorder(stream, { mimeType: supported }) : new MediaRecorder(stream);
      const chunks = [];
      recorder = media;
      media.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      media.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        recordingStream = null;
        const discarded = discardRecording;
        if (recorder === media) recorder = null;
        if (!discarded && chunks.length) {
          const blob = new Blob(chunks, { type: media.mimeType || 'audio/webm' });
          if (blob.size > 8 * 1024 * 1024) {
            status('Gravação acima de 8 MB. Faça um áudio mais curto.', 'error');
          } else {
            showAudio(blob, 'mensagem-de-voz', true, phone);
          }
        }
        setDisabled();
      };
      media.onerror = () => {
        status('Falha na gravação de áudio.', 'error');
        clearAudio();
      };
      media.start(1000);
      setDisabled();
      status('Gravando áudio. Clique novamente no microfone para parar.');
    } catch (error) {
      status('Microfone indisponível ou sem permissão no navegador.', 'error');
      if (recordingStream) recordingStream.getTracks().forEach(track => track.stop());
      recordingStream = null;
      recorder = null;
      setDisabled();
    }
  });
  $('cancelAudio').addEventListener('click', clearAudio);
  $('sendAudio').addEventListener('click', () => action(async () => {
    if (!pendingAudio || pendingAudio.telefone !== selected)
      throw Error('Selecione o áudio novamente para este cliente.');
    const { blob, name, gravado } = pendingAudio;
    if (blob.size > 8 * 1024 * 1024 || !blob.size) throw Error('Áudio inválido ou maior que 8 MB.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    await request('/central/audios', { method:'POST', body: {
      telefone:selected, nome_arquivo:name, audio_base64:btoa(binary), gravado
    }});
    clearAudio();
  }));
  async function boot() {
    if (!supabase) { status('Configuração de login indisponível.', 'error'); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { location.replace('login.html?next=atendimento.html'); return; }
    if (!api) { status('Central em preparação: configure o endereço do servidor após os testes.', 'error'); $('leads').textContent = 'Módulo ainda não conectado.'; return; }
    loadTemplateOptions().catch(() => {});
    try { await refreshLeads(); status('Central pronta para consulta.', 'ok'); }
    catch (e) { status(e.message, 'error'); }
    setInterval(() => {
      if (document.visibilityState === 'visible' && !busy) {
        refreshLeads().catch(() => {});
        if (selected) open(selected, { silent: true });
      }
    }, 15000);
  }
  document.addEventListener('visibilitychange', () => {
    if (isChatVisible() && selected) open(selected, {silent:true}).catch(() => {});
  });
  window.addEventListener('pagehide', () => {
    closeDocumentViewer();
    for (const item of contactPhotoCache.values()) URL.revokeObjectURL(item.url);
    contactPhotoCache.clear();
    releaseContactPreview();
  });
  syncCopyClientPhone();
  setDisabled();
  updateMobileView();
  boot();
})();
