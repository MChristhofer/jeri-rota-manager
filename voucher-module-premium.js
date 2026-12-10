(function(){
  'use strict';
  const client=window.jeriSupabase,premium=window.JeriVoucherPremium,exporter=window.JeriVoucherPremiumExport;if(!client||!premium||!exporter)return;
  const esc=premium.escapeHtml,fmtDate=value=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'}).format(new Date(String(value).length===10?`${value}T12:00:00`:value)):'A definir';let vouchers=[];
  const OP_META_PREFIX='JR_OP_V1:';
  const operationalMeta=value=>{if(!String(value||'').startsWith(OP_META_PREFIX))return{};try{return JSON.parse(decodeURIComponent(String(value).slice(OP_META_PREFIX.length)))}catch{return{}}};
  function ensureVoucherNav(){const root=document.querySelector('.main-nav');if(!root)return;let item=[...root.querySelectorAll('.nav-item')].find(node=>node.dataset.section==='vouchers');if(!item){item=document.createElement('button');item.type='button';item.className='nav-item';item.dataset.section='vouchers';item.innerHTML='<span>◇</span> Vouchers';item.addEventListener('click',()=>setSection('vouchers'))}const services=[...root.querySelectorAll('.nav-item')].find(node=>node.dataset.section==='servicos');if(services){if(services.nextSibling!==item)root.insertBefore(item,services.nextSibling)}else if(!item.isConnected)root.appendChild(item)}
  ensureVoucherNav();const navRoot=document.querySelector('.main-nav');if(navRoot)new MutationObserver(ensureVoucherNav).observe(navRoot,{childList:true});
  const reservationsList=()=>{try{return reservations}catch{return JSON.parse(localStorage.getItem('jeri-rota-manager-reservas-v1')||'[]')}},servicesList=()=>JSON.parse(localStorage.getItem('jeri-rota-manager-reservation-services-v1')||'[]'),publicUrl=voucher=>`${location.origin}${location.pathname.replace(/[^/]*$/,'')}v/${encodeURIComponent(voucher.validation_token)}`;
  function reservationByRef(ref){const key=String(ref??'');return reservationsList().find(item=>[item.id,item.cloudId,item.reservationCode].some(value=>String(value??'')===key))}
  async function resolveReservation(ref){let reservation=reservationByRef(ref);if(reservation?.cloudId)return reservation;if(window.JeriCloudData?.refresh){try{await window.JeriCloudData.refresh()}catch(error){console.warn('Falha ao atualizar reservas antes do voucher:',error)}reservation=reservationByRef(ref)}return reservation||null}
  document.addEventListener('click',event=>{const button=event.target.closest?.('[data-voucher-reservation]');if(!button)return;const reservation=reservationByRef(button.dataset.voucherReservation);if(reservation)button.dataset.voucherReservation=String(reservation.id)},true);
  async function catalogMap(services){const ids=[...new Set(services.map(item=>item.serviceCatalogId).filter(Boolean))];if(!ids.length)return new Map();const {data,error}=await client.from('service_catalog').select('id,name,modality,vehicle_type,voucher_image_path').in('id',ids);if(error){console.warn('Catálogo indisponível para o voucher:',error);return new Map()}return new Map((data||[]).map(item=>[String(item.id),item]))}
  function serviceImageUrl(path){if(!path)return'';if(/^https?:|^data:|^assets\//.test(path))return path;return client.storage.from('service-images').getPublicUrl(path).data.publicUrl}
  function serviceScopeKey(item,index){
    return 'service:'+String(item.sourceKey||item.cloudId||item.id||('index-'+index));
  }

  function serviceLegMode(item){
    const explicit=String(item?.legMode||item?.leg_mode||'').toLowerCase();
    if(['outbound','return','roundtrip','daytrip'].includes(explicit))return explicit;
    const outboundDate=item?.date||item?.serviceDate||item?.service_date||'';
    const returnDate=item?.returnDate||item?.return_date||'';
    if(!outboundDate&&returnDate)return'return';
    if(outboundDate&&returnDate)return'roundtrip';
    return'outbound';
  }

  function serviceChoiceLabel(item,index){
    const title=item.title||item.service||item.tour||('Serviço '+(index+1));
    const mode=serviceLegMode(item);
    const outboundDate=item.date||item.serviceDate||item.service_date||'';
    const returnDate=item.returnDate||item.return_date||'';
    const primaryDate=mode==='return'?returnDate:(outboundDate||returnDate);
    const legLabel=mode==='return'?'VOLTA':mode==='roundtrip'?'IDA E VOLTA':mode==='daytrip'?'BATE E VOLTA':'IDA';
    return [legLabel,title,primaryDate?fmtDate(primaryDate):'',mode==='roundtrip'&&returnDate&&returnDate!==outboundDate?'até '+fmtDate(returnDate):''].filter(Boolean).join(' · ');
  }

  async function buildSnapshot(reservation,notes='',scopeKey='reservation'){
    const allLinked=servicesList().filter(item=>String(item.reservationId)===String(reservation.id));
    const linked=scopeKey==='reservation'
      ?allLinked
      :allLinked.filter((item,index)=>serviceScopeKey(item,index)===scopeKey);
    const catalog=await catalogMap(linked);
    const invertLabel=value=>{
      const text=String(value||'');
      const parts=text.split(/\\s*(?:→|->)\\s*/);
      return parts.length===2?`${parts[1].trim()} → ${parts[0].trim()}`:text;
    };
    const baseItems=linked.length?linked:[{title:reservation.service,date:reservation.date,boarding:reservation.boarding,responsible:reservation.responsible}];
    const occurrences=[];
    baseItems.forEach(item=>{
      const entry=catalog.get(String(item.serviceCatalogId))||{};
      const meta=operationalMeta(item.responsible);
      const title=item.title||item.service||item.tour||entry.name||reservation.service||'Serviço';
      const modality=item.modality||entry.modality||'';
      const vehicle=entry.vehicle_type||item.vehicle||'';
      const boarding=item.boardingPoints?.[0]?.location||item.boarding||'';
      const dropoff=item.dropoffPoints?.[0]?.location||item.dropoff||'';
      const mode=serviceLegMode(item);
      const outboundDate=item.date||item.serviceDate||item.service_date||'';
      const returnDate=item.returnDate||item.return_date||'';
      const imagePath=entry.voucher_image_path||'';
      const imageUrl=serviceImageUrl(imagePath)||premium.fallbackImage(title);
      const serviceType=String(item.serviceType||item.service_type||entry.category||'').toLowerCase();
      const isTransfer=serviceType==='transfer'||/transfer/i.test(title);

      if(mode==='return'){
        // Serviço "Somente volta" já possui embarque e desembarque próprios.
        // Não inventar uma ida usando a data geral da reserva e não inverter os locais.
        occurrences.push({
          title,title_i18n:item.title_i18n||item.titles||{},date:returnDate,time:item.endTime||item.returnTime||item.return_time||meta.endTime||meta.returnTime||item.startTime||item.time||meta.startTime||'',
          modality,vehicle,boarding,dropoff,leg:'VOLTA',image_path:imagePath,
          image_url:imageUrl||premium.fallbackImage(title)
        });
      }else{
        if(outboundDate||(!returnDate&&reservation.date)){
          occurrences.push({
            title,title_i18n:item.title_i18n||item.titles||{},date:outboundDate||reservation.date,time:item.startTime||item.departureTime||item.time||meta.startTime||meta.departureTime||'',modality,vehicle,
            boarding,dropoff,leg:mode==='daytrip'?'BATE E VOLTA':(isTransfer||mode==='roundtrip'?'IDA':'SERVIÇO'),
            image_path:imagePath,image_url:imageUrl
          });
        }
        if(mode==='roundtrip'&&returnDate){
          occurrences.push({
            // Em ida e volta no MESMO serviço, a volta reutiliza o trecho invertido.
            // Serviços de volta cadastrados separadamente entram no ramo "return" acima
            // e preservam exatamente os locais informados no cadastro.
            title,title_i18n:item.title_i18n||item.titles||{},date:returnDate,time:item.endTime||item.returnTime||item.return_time||meta.endTime||meta.returnTime||item.startTime||item.time||meta.startTime||'',
            modality,vehicle,boarding:dropoff,dropoff:boarding,leg:'VOLTA',image_path:imagePath,
            image_url:imageUrl||premium.fallbackImage(title)
          });
        }
      }
    });
    const services=premium.sortServices(occurrences);
    const dates=services.map(item=>item.date).filter(Boolean).sort();
    const start=reservation.checkInDate||dates[0]||reservation.date;
    const end=reservation.checkOutDate||dates.at(-1)||reservation.date;
    const amount=Number(reservation.amount)||0,paid=Number(reservation.paidAmount)||0;
    return{
      voucher_scope_key:scopeKey,
      voucher_scope_label:scopeKey==='reservation'?'Reserva completa':'Serviço específico',
      reservation_code:reservation.reservationCode||String(reservation.id),client:reservation.client,
      holder_cpf_masked:reservation.holderCpf?'***.***.***-'+String(reservation.holderCpf).slice(-2):'',
      phone:reservation.phone||'',email:reservation.email||'',period:{start,end},people:Number(reservation.people)||1,
      passengers:Array.isArray(reservation.passengers)&&reservation.passengers.length?reservation.passengers:premium.splitPassengers(reservation.client).map(name=>({type:'Pagante',name,document:'',birthDate:'',nationality:''})),services,
      boarding:services.find(item=>item.leg!=='VOLTA'&&item.boarding)?.boarding||services.find(item=>item.boarding)?.boarding||reservation.boarding||'A definir',
      boarding_time:services.find(item=>item.leg!=='VOLTA'&&item.time)?.time||services.find(item=>item.time)?.time||'',
      payment_status:paid<=0?'Aguardando sinal':paid>=amount?'Pago':'Sinal recebido',
      currency:reservation.currency||reservation.currencyCode||'BRL',
      amount,paid_amount:paid,balance:Math.max(0,amount-paid),customer_notes:notes
    }
  }
  function snapshotChanges(current,previous){const labels={language:'Idioma',template:'Modelo',client:'Cliente',period:'Período',people:'Passageiros',services:'Serviços',boarding:'Embarque',payment_status:'Pagamento',amount:'Valor',paid_amount:'Sinal'};return Object.keys(labels).filter(key=>JSON.stringify(current?.[key])!==JSON.stringify(previous?.[key])).map(key=>labels[key])}
  async function qrData(url){if(!window.QRCode)throw new Error('Biblioteca de QR Code indisponível.');if(typeof QRCode.toDataURL==='function'){const data=await QRCode.toDataURL(url,{width:320,margin:1,errorCorrectionLevel:'M',color:{dark:'#08263e',light:'#ffffff'}});if(data)return data}return await new Promise((resolve,reject)=>{try{const host=document.createElement('div');host.style.cssText='position:fixed;left:-9999px;top:-9999px;background:#fff;padding:4px';document.body.appendChild(host);new QRCode(host,{text:url,width:320,height:320,colorDark:'#08263e',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel?.M});setTimeout(()=>{const canvas=host.querySelector('canvas'),image=host.querySelector('img'),data=canvas?.toDataURL('image/png')||image?.src;host.remove();data?resolve(data):reject(new Error('QR Code não foi gerado.'))},180)}catch(error){reject(error)}})}
  function ensureDialog(){if(document.getElementById('voucherModal'))return;document.body.insertAdjacentHTML('beforeend','<div class="modal-backdrop" id="voucherModal" aria-hidden="true"><div class="modal voucher-dialog" role="dialog" aria-modal="true" aria-labelledby="voucherModalTitle"><button class="close-button" data-voucher-close aria-label="Fechar">×</button><p class="eyebrow">DOCUMENTO DO CLIENTE</p><h2 id="voucherModalTitle">Pré-visualizar voucher</h2><div id="voucherModalBody"></div></div></div>');document.querySelector('[data-voucher-close]').onclick=closeDialog}
  function openDialog(){ensureDialog();const modal=document.getElementById('voucherModal');modal.classList.add('open');modal.setAttribute('aria-hidden','false')}function closeDialog(){const modal=document.getElementById('voucherModal');modal?.classList.remove('open');modal?.setAttribute('aria-hidden','true')}function stage(html){let host=document.querySelector('.voucher-premium-stage');if(!host){host=document.createElement('div');host.className='voucher-premium-stage';document.body.appendChild(host)}host.innerHTML=html;return host.querySelector('[data-voucher-sheet]')}
  async function previewReservation(id,scopeKey=null){
    const reservation=reservationsList().find(item=>String(item.id)===String(id));
    if(!reservation)return alert('Reserva não encontrada.');
    if(!reservation.cloudId)return alert('Aguarde a sincronização da reserva com o Supabase antes de emitir o voucher.');

    const linked=servicesList().filter(item=>String(item.reservationId)===String(reservation.id));

    if(scopeKey===null){
      openDialog();
      document.getElementById('voucherModalTitle').textContent='Escolher voucher';
      const choices=[
        `<button type="button" class="voucher-scope-card" data-voucher-scope="reservation"><strong>Voucher completo</strong><span>Todos os serviços da reserva</span></button>`,
        ...linked.map((item,index)=>`<button type="button" class="voucher-scope-card" data-voucher-scope="${esc(serviceScopeKey(item,index))}"><strong>${esc(item.title||item.service||item.tour||('Serviço '+(index+1)))}</strong><span>${esc(serviceChoiceLabel(item,index))}</span></button>`)
      ];
      document.getElementById('voucherModalBody').innerHTML=`<div class="voucher-scope-intro">Escolha se deseja emitir o voucher completo ou somente um serviço desta reserva.</div><div class="voucher-scope-list">${choices.join('')}</div>`;
      document.querySelectorAll('[data-voucher-scope]').forEach(button=>button.addEventListener('click',()=>previewReservation(id,button.dataset.voucherScope)));
      return;
    }

    const current=vouchers.find(item=>item.reservation_id===reservation.cloudId&&item.status==='issued'&&(item.scope_key||item.snapshot_data?.voucher_scope_key||'reservation')===scopeKey);
    const snapshot=await buildSnapshot(reservation,current?.snapshot_data?.customer_notes||'',scopeKey);
    const languageMap={'Português':'pt','English':'en','Français':'fr','Español':'es'};
    snapshot.language=current?.snapshot_data?.language||languageMap[reservation.travelLanguage]||'pt';
    snapshot.template=current?.snapshot_data?.template||(current?'classic':'clean');
    snapshot.services.forEach((item,index)=>{item.title_i18n={...(item.title_i18n||{}),...(current?.snapshot_data?.services?.[index]?.title_i18n||{})}});
    const changes=current?snapshotChanges(snapshot,current.snapshot_data):[];
    const previewVoucher=current||{voucher_number:'Número gerado na emissão',issued_at:new Date().toISOString(),status:'issued',show_value:false,scope_key:scopeKey};

    openDialog();
    document.getElementById('voucherModalTitle').textContent=current?'Reemitir voucher':'Pré-visualizar voucher';
    document.getElementById('voucherModalBody').innerHTML=`${changes.length?`<p class="voucher-change-warning">Alterações encontradas: ${esc(changes.join(', '))}. A confirmação criará uma nova versão.</p>`:''}<div class="voucher-preview-shell" id="voucherPreviewShell">${premium.render(premium.publicViewModel({voucher:previewVoucher,snapshot,preview:!current}))}</div><div class="voucher-config"><label class="voucher-field">Modelo do voucher<select id="voucherTemplate"><option value="clean" ${snapshot.template==='clean'?'selected':''}>Formal Jeri Rota — operacional</option><option value="classic" ${snapshot.template==='classic'?'selected':''}>Clássico — com imagens (português)</option></select></label><label class="voucher-field">Idioma<select id="voucherLanguage"><option value="pt" ${snapshot.language==='pt'?'selected':''}>Português</option><option value="en" ${snapshot.language==='en'?'selected':''}>English</option><option value="fr" ${snapshot.language==='fr'?'selected':''}>Français</option><option value="es" ${snapshot.language==='es'?'selected':''}>Español</option></select></label></div><details class="voucher-translation-box"><summary>Personalizar o nome dos serviços por idioma (opcional)</summary><p>Nomes próprios e textos livres não são traduzidos automaticamente. Ajuste aqui os títulos para o idioma do cliente.</p><div id="voucherTranslationFields"></div></details><input type="hidden" id="voucherTranslationState"><label class="voucher-field">Observações para o cliente<textarea id="voucherCustomerNotes">${esc(snapshot.customer_notes)}</textarea></label><label class="voucher-check"><input id="voucherShowValue" type="checkbox" ${current?.show_value===true?'checked':''}> Exibir valores no voucher</label><p class="voucher-change-warning" id="voucherLanguageNotice" hidden>O modelo com imagens utiliza apenas rótulos em português. Para outros idiomas, escolha o modelo minimalista.</p><div class="voucher-preview-controls"><button class="outline-button" data-voucher-back-scope>Escolher outro</button><button class="primary-button" id="issueVoucherButton">${current?'Reemitir Voucher':'Emitir Voucher'}</button></div>`;
    document.querySelector('[data-voucher-back-scope]').onclick=()=>previewReservation(id,null);
    document.getElementById('issueVoucherButton').onclick=()=>issue(reservation,scopeKey);
    const renderTranslationFields=()=>{
      const locale=document.getElementById('voucherLanguage').value;
      document.getElementById('voucherTranslationFields').innerHTML=snapshot.services.map((item,index)=>'<label class="voucher-field">'+esc(item.date||'')+' · '+esc(item.title||'Serviço')+'<input type="text" data-translation-index="'+index+'" value="'+esc(item.title_i18n?.[locale]||'')+'" placeholder="'+esc(item.title||'Nome do serviço')+'"></label>').join('');
      document.getElementById('voucherTranslationState').value=JSON.stringify(snapshot.services.map(item=>item.title_i18n||{}));
    };
    document.getElementById('voucherTranslationFields').addEventListener('input',event=>{
      const idx=Number(event.target.dataset.translationIndex);
      if(!Number.isInteger(idx)||!snapshot.services[idx])return;
      const locale=document.getElementById('voucherLanguage').value;
      snapshot.services[idx].title_i18n=snapshot.services[idx].title_i18n||{};
      snapshot.services[idx].title_i18n[locale]=event.target.value.trim();
      document.getElementById('voucherTranslationState').value=JSON.stringify(snapshot.services.map(item=>item.title_i18n||{}));
      document.getElementById('voucherPreviewShell').innerHTML=premium.render(premium.publicViewModel({voucher:previewVoucher,snapshot,preview:!current}));
    });
    const refresh=()=>{
      snapshot.language=document.getElementById('voucherLanguage').value;
      snapshot.template=document.getElementById('voucherTemplate').value;
      snapshot.customer_notes=document.getElementById('voucherCustomerNotes').value.trim();
      previewVoucher.show_value=document.getElementById('voucherShowValue').checked;
      const notice=document.getElementById('voucherLanguageNotice');
      notice.hidden=!(snapshot.template==='classic'&&snapshot.language!=='pt');
      document.getElementById('issueVoucherButton').disabled=!notice.hidden;
      document.getElementById('voucherPreviewShell').innerHTML=premium.render(premium.publicViewModel({voucher:previewVoucher,snapshot,preview:!current}));
      renderTranslationFields();
    };
    for(const key of ['voucherLanguage','voucherTemplate','voucherCustomerNotes','voucherShowValue'])
      document.getElementById(key).addEventListener(key==='voucherCustomerNotes'?'input':'change',refresh);
    refresh();
  }
  async function issue(reservation,scopeKey='reservation'){
    if(reservation.status!=='Confirmada')return alert('Confirme a reserva antes de emitir o voucher.');
    const body=document.getElementById('voucherModalBody');
    body.classList.add('voucher-loading');
    let issued=null;
    try{
      const snapshot=await buildSnapshot(reservation,document.getElementById('voucherCustomerNotes').value.trim(),scopeKey);
      snapshot.language=document.getElementById('voucherLanguage').value;
      snapshot.template=document.getElementById('voucherTemplate').value;
      const translatedTitles=JSON.parse(document.getElementById('voucherTranslationState').value||'[]');
      snapshot.services.forEach((item,index)=>item.title_i18n=translatedTitles[index]||{});
      if(snapshot.template==='classic'&&snapshot.language!=='pt'){
        throw new Error('Selecione o modelo minimalista para idiomas diferentes do português.');
      }
      const show=document.getElementById('voucherShowValue').checked;
      // Validação do layout antes da emissão persistida e do incremento da versão:
      // se o conteúdo não couber, a reserva anterior permanece intacta.
      if(snapshot.template==='clean'){
        const draft={voucher_number:'Pré-visualização',issued_at:new Date().toISOString(),status:'issued',show_value:show};
        const sheet=stage(premium.render(premium.publicViewModel({voucher:draft,snapshot,preview:true})));
        if(document.fonts?.ready)await document.fonts.ready;
        exporter.normalizeCleanPages(sheet);
      }
      const {data,error}=await client.rpc('issue_voucher',{
        p_reservation_id:reservation.cloudId,p_snapshot:snapshot,p_show_value:show
      });
      if(error)throw error;
      issued=data;
      issued.show_value=show;
      const qr=await qrData(publicUrl(issued));
      const sheet=stage(premium.render(premium.publicViewModel({voucher:issued,snapshot,qrDataUrl:qr})));
      await exporter.exportAndStore({container:sheet,voucher:issued,client,upload:true,download:true});
      await loadVouchers();
      closeDialog();
      setSection('vouchers');
    }catch(error){
      console.error(error);
      if(issued){
        // O RPC já gerou o voucher. Não pedir nova emissão: recuperar pelo painel.
        try{await loadVouchers()}catch(loadError){console.error(loadError)}
        closeDialog();
        setSection('vouchers');
        alert('O voucher '+issued.voucher_number+' foi registrado, mas o PDF não foi concluído: '+(error.message||error)+'. Acesse Vouchers e use Baixar PDF para tentar novamente, sem reemitir a reserva.');
      }else{
        alert('Não foi possível emitir o voucher: '+(error.message||error));
      }
    }finally{
      body.classList.remove('voucher-loading');
    }
  }
  async function generatePdf(voucher,download=true){const qr=await qrData(publicUrl(voucher)),sheet=stage(premium.render(premium.publicViewModel({voucher,snapshot:voucher.snapshot_data||{},qrDataUrl:qr})));return exporter.exportAndStore({container:sheet,voucher,client,upload:!voucher.pdf_path,download})}
  async function downloadStored(voucher){if(!voucher.pdf_path)return generatePdf(voucher);const {data,error}=await client.storage.from('vouchers').createSignedUrl(voucher.pdf_path,300);if(error)return generatePdf(voucher);window.open(data.signedUrl,'_blank','noopener')}
  async function viewVoucher(voucher){const qr=await qrData(publicUrl(voucher));openDialog();document.getElementById('voucherModalTitle').textContent=voucher.voucher_number;document.getElementById('voucherModalBody').innerHTML=`<div class="voucher-preview-shell">${premium.render(premium.publicViewModel({voucher,snapshot:voucher.snapshot_data||{},qrDataUrl:qr}))}</div><div class="voucher-preview-controls"><button class="outline-button" data-voucher-close-action>Fechar</button><button class="primary-button" data-voucher-download-now>Baixar PDF</button></div>`;document.querySelector('[data-voucher-close-action]').onclick=closeDialog;document.querySelector('[data-voucher-download-now]').onclick=()=>downloadStored(voucher)}
  async function cancel(voucher){const reason=prompt(`Motivo do cancelamento de ${voucher.voucher_number}:`);if(reason===null)return;if(reason.trim().length<3)return alert('Informe um motivo com pelo menos 3 caracteres.');const {error}=await client.rpc('cancel_voucher',{p_voucher_id:voucher.id,p_reason:reason.trim()});if(error)return alert(error.message);await loadVouchers()}
  function share(voucher){const snapshot=voucher.snapshot_data||{},text=`Olá, ${snapshot.client||''}! Segue o voucher ${voucher.voucher_number}, período de ${fmtDate(snapshot.period?.start)} a ${fmtDate(snapshot.period?.end)}: ${publicUrl(voucher)}`;window.open(`https://wa.me/${String(snapshot.phone||'').replace(/\D/g,'')}?text=${encodeURIComponent(text)}`,'_blank','noopener')}function email(voucher){const snapshot=voucher.snapshot_data||{},subject=`Voucher ${voucher.voucher_number} - Jeri Rota`,body=`Olá, ${snapshot.client||''}!\n\nSua reserva com a Jeri Rota está confirmada. Consulte seu voucher oficial: ${publicUrl(voucher)}\n\nAtenciosamente,\nEquipe Jeri Rota`;location.href=`mailto:${encodeURIComponent(snapshot.email||'')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}
  function render(){const host=document.getElementById('voucherTable');if(!host)return;const query=(document.getElementById('voucherSearch')?.value||'').toLowerCase(),status=document.getElementById('voucherStatus')?.value||'all',rows=vouchers.filter(voucher=>(status==='all'||voucher.status===status)&&[voucher.voucher_number,voucher.snapshot_data?.client,voucher.snapshot_data?.reservation_code,voucher.snapshot_data?.phone,voucher.snapshot_data?.voucher_scope_label,voucher.snapshot_data?.services?.map(item=>item.title).join(' ')].join(' ').toLowerCase().includes(query));host.innerHTML=rows.map(voucher=>`<tr><td><strong>${esc(voucher.voucher_number)}</strong></td><td>${esc(voucher.snapshot_data?.client)}</td><td>${esc(voucher.snapshot_data?.reservation_code)}</td><td>${esc(fmtDate(voucher.snapshot_data?.period?.start))}</td><td>V${voucher.version}</td><td><span class="voucher-status ${voucher.status}">${({issued:'Emitido',superseded:'Substituído',cancelled:'Cancelado'})[voucher.status]}</span></td><td>${esc(fmtDate(voucher.issued_at))}</td><td><div class="voucher-actions"><button data-voucher-view="${voucher.id}">Visualizar</button><button data-voucher-download="${voucher.id}">Baixar</button><button data-voucher-share="${voucher.id}">WhatsApp</button><button data-voucher-email="${voucher.id}">E-mail</button>${voucher.status==='issued'?`<button data-voucher-reissue="${voucher.reservation_id}" data-voucher-reissue-scope="${esc(voucher.scope_key||voucher.snapshot_data?.voucher_scope_key||'reservation')}">Reemitir</button><button class="danger" data-voucher-cancel="${voucher.id}">Cancelar</button>`:''}</div></td></tr>`).join('')||'<tr><td colspan="8"><div class="empty-state"><strong>Nenhum voucher encontrado.</strong><p>Emita um voucher pelo menu de ações de uma reserva.</p></div></td></tr>'}
  async function loadVouchers(){const {data,error}=await client.from('vouchers').select('*').order('issued_at',{ascending:false});if(error){console.error(error);return}vouchers=data||[];render()}
  document.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;const find=id=>vouchers.find(item=>item.id===id);if(button.dataset.voucherReservation)previewReservation(button.dataset.voucherReservation);if(button.dataset.voucherView)viewVoucher(find(button.dataset.voucherView));if(button.dataset.voucherDownload)downloadStored(find(button.dataset.voucherDownload));if(button.dataset.voucherShare)share(find(button.dataset.voucherShare));if(button.dataset.voucherEmail)email(find(button.dataset.voucherEmail));if(button.dataset.voucherCancel)cancel(find(button.dataset.voucherCancel));if(button.dataset.voucherReissue){const reservation=reservationsList().find(item=>item.cloudId===button.dataset.voucherReissue);if(reservation)previewReservation(reservation.id,button.dataset.voucherReissueScope||'reservation')}});document.getElementById('voucherSearch')?.addEventListener('input',render);document.getElementById('voucherStatus')?.addEventListener('change',render);window.addEventListener('jeri:cloud-ready',loadVouchers);loadVouchers();window.JeriVouchers={load:loadVouchers,preview:previewReservation,generatePdf};
})();
