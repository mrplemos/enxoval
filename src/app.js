import {calculate,matches,PHASES,TIMINGS,parseBackup} from './domain.js';
import {DIAPER_SIZES,isDisposableDiaper,isIndividualUnit} from './diapers.js';
import {repository} from './repository.js';

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data, tab='inventory', phase='', query='', category='', timing='Comprar agora', dashboardPhase='RN', dashboardStatus='', timer;
let canEdit=!!repository.getSignedInUser();
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('enxoval-changes'):null;
const uniq=values=>[...new Set(values.filter(Boolean))];
const loginHref=location.protocol==='file:'?'https://mrplemos.github.io/enxoval/login.html':'./login.html';
const options=(values,current='',empty='')=>(empty?`<option value="">${esc(empty)}</option>`:'')+values.map(v=>`<option ${v===current?'selected':''}>${esc(v)}</option>`).join('');
const route=()=>{const requested=location.hash.slice(1);return requested==='base'&&!canEdit?'dashboard':['dashboard','compras','base'].includes(requested)?requested:'dashboard';};
function notify(message) {clearTimeout(timer);$('#notice').textContent=message;$('#notice').classList.add('show');timer=setTimeout(()=>$('#notice').classList.remove('show'),6000);}
function error(e) {console.error(e);notify(e.message || 'Não foi possível concluir. Tente novamente.');}
function announceChange() {channel?.postMessage('changed');}
async function update(action,message) {data=await action();render();announceChange();notify(message);}
const title=b=>b.diaperSize&&isDisposableDiaper(b)?'Fraldas '+b.diaperSize:(b.rule==='Tipo N2'?b.type:b.description);
const badge=r=>`<span class="badge ${r.need===0?'complete':r.have?'partial':'missing'}">${esc(r.status)}</span>`;
const fits=r=>(!phase||r.phase===phase)&&(!category||r.category===category)&&(!query||[r.description,r.type,r.brand,r.color,r.gift,r.diaperSize||''].join(' ').toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));

function filters() {return `<div class="filters"><label>Buscar<input id="search" type="search" value="${esc(query)}" placeholder="Item, marca, presente…"></label><label>Fase<select id="phase">${options(uniq([...PHASES,...data.items.map(i=>i.phase),...data.benchmarks.map(b=>b.phase)]),phase,'Todas as fases')}</select></label><label>Categoria<select id="category">${options(uniq([...data.items,...data.benchmarks].map(i=>i.category)),category,'Todas as categorias')}</select></label></div>`;}
function countingRule(row) {
  if(row.diaperSize&&isDisposableDiaper(row))return 'Fraldas tamanho '+row.diaperSize+': mesma categoria e tipo, sem restrição de fase'+(row.rule==='Descrição N3'?', com descrição idêntica.':'.');
  const scope=row.rule==='Tipo N2'
    ? `Todos os itens do tipo “${row.type}”, independentemente da descrição.`
    : `Apenas itens com a descrição “${row.description}”.`;
  return `${scope} Categoria ${row.category} · Fase ${row.phase}.`;
}
function ownedDetails(row) {
  const items=row.included.map(id=>data.items.find(item=>item.id===id));
  return `<details class="owned-details"><summary>Ver itens possuídos (${items.length})</summary>
    <p class="hint">${esc(countingRule(row))}</p>
    ${items.length?`<ul>${items.map(item=>{
      const attributes=[
        ['Categoria',item.category],
        ['Tipo',item.type],
        ['Fase',item.phase],
        ['Tamanho de fralda',item.diaperSize||''],
        ['Comentários / detalhes',item.diaperDetails||''],
        ['Loja / marca',item.brand],
        ['Cor / descrição',item.color],
        ['Fecho / tecido',item.fabric],
        ['Presente de',canEdit?item.gift:''],
      ];
      return `<li><div><strong>${item.quantity} × ${esc(item.description)} · ${esc(item.unit)}</strong>
        ${attributes.filter(([,value])=>value.trim()).map(([label,value])=>`<small>${label}: ${esc(value)}</small>`).join('')}
        </div>${canEdit?`<button data-edit="${esc(item.id)}">Editar</button>`:''}</li>`;
    }).join('')}</ul>`:'<p>Nenhum item correspondente nesta fase.</p>'}
    </details>`;
}
function shoppingList(rows) {
  if(!rows.length)return '<p class="hint">Nenhuma pendência para esta seleção.</p>';
  const priority=['Alta','Média','Baixa'];
  const ordered=[...rows].sort((a,b)=>TIMINGS.indexOf(a.timing)-TIMINGS.indexOf(b.timing)
    || priority.indexOf(a.priority)-priority.indexOf(b.priority));
  return uniq(ordered.map(r=>r.category)).map(category=>`<section class="shopping-group">
    <h3>${esc(category)}</h3>
    ${ordered.filter(r=>r.category===category).map(r=>`<article class="layette-item">
      <div class="item-line">
        <div class="item-name"><h4>${esc(title(r))}</h4><span>${r.diaperSize?`Tamanho ${esc(r.diaperSize)}`:esc(r.phase)} · Prioridade ${esc(r.priority.toLowerCase())}</span>
          <span class="badge purchase-timing" data-timing-label="${esc(r.timing)}">${r.timing==='Planejar'?'Planejar compra':esc(r.timing)}</span></div>
        <div class="item-status"><strong>${r.need===1?'Falta':'Faltam'} ${r.need}</strong> <span>${esc(r.unit)}</span><small>Temos ${r.have} de ${r.target}</small></div>
        ${canEdit?`<button data-register="${esc(r.id)}">Registrar compra</button>`:''}
      </div>
      ${ownedDetails(r)}
    </article>`).join('')}
  </section>`).join('');
}
function diaperDashboard(rows) {
  const targets=rows.filter(row=>row.diaperSize&&isDisposableDiaper(row)).sort((a,b)=>
    DIAPER_SIZES.indexOf(a.diaperSize)-DIAPER_SIZES.indexOf(b.diaperSize));
  if(!targets.length&&!canEdit)return '';
  const button=canEdit?'<button data-action="add-diaper-benchmark">+ Meta de fraldas</button><button data-action="add-diaper-item">+ Registrar fraldas</button>':'';
  const content=targets.length?targets.map(row=>
    '<article class="layette-item"><div class="item-line"><div class="item-name"><h3>Fraldas '+esc(row.diaperSize)+'</h3>'+
    '<span>Unidades individuais · sem restrição por fase</span></div><div class="item-progress">'+
    '<span><strong>'+row.have+'</strong> / '+row.target+'</span>'+
    '<progress value="'+Math.min(row.have,row.target)+'" max="'+(row.target||1)+'" aria-label="Fraldas '+esc(row.diaperSize)+': '+row.have+' de '+row.target+'"></progress></div>'+
    '<div class="item-status">'+badge(row)+'<small>Faltam '+row.need+' unidades</small></div>'+
    (canEdit?'<button data-register="'+esc(row.id)+'">Registrar fraldas</button>':'')+
    '</div></article>'
  ).join(''):'<p class="hint">Crie uma meta independente para cada tamanho RN, P, M, G, XG ou XXG.</p>';
  return '<section class="panel"><div class="section-heading"><h2>Fraldas por tamanho</h2>'+button+'</div>'+content+'</section>';
}
function render() {
  if(!data)return;
  const page=route(), rows=calculate(data.items,data.benchmarks), shown=rows.filter(fits);
  document.querySelectorAll('nav a').forEach(a=>{if(a.hash===`#${page}`)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  updateAccess();
  if(repository.initialized===false) {
    $('#content').innerHTML=canEdit
      ? `<section class="panel"><h1>Preparar inventário</h1><p>O armazenamento Netlify Blobs está vazio. Use o backup JSON para importar os itens e metas do enxoval.</p><button class="primary" id="start-import" type="button">Restaurar backup JSON</button></section>`
      : `<section class="panel"><h1>Inventário aguardando importação</h1><p>Os dados ainda não foram importados para o Netlify Blobs. Um administrador precisa fazer login para restaurar o backup.</p><a class="button-link" href="${loginHref}">Entrar como administrador</a></section>`;
    const importButton=$('#start-import');
    if(importButton) importButton.onclick=()=>$('#backup-file').click();
    return;
  }
  let html=`<div class="page-heading"><div><p class="eyebrow">NOSSO ENXOVAL</p><h1>${{dashboard:'Um pequeno passo de cada vez.',compras:'O que ainda falta',base:'Tudo no seu lugar'}[page]}</h1></div>${canEdit?'<button class="primary" data-action="add">+ Adicionar item</button>':`<a class="button-link" href="${loginHref}">Entrar para editar</a>`}</div>`;
  if(page==='dashboard') {
    html+=diaperDashboard(rows);
    const ordinaryRows=rows.filter(row=>!row.diaperSize);
    const phases=uniq([...PHASES.filter(p=>ordinaryRows.some(r=>r.phase===p)),...ordinaryRows.map(r=>r.phase)]);
    if(!phases.includes(dashboardPhase))dashboardPhase=phases[0]||'RN';
    const phaseRows=ordinaryRows.filter(r=>r.phase===dashboardPhase);
    const visible=phaseRows.filter(r=>!dashboardStatus||r.status===dashboardStatus);
    html+=`<div class="phase-tabs" aria-label="Fase do enxoval">${phases.map(p=>`<button data-dashboard-phase="${esc(p)}" aria-pressed="${p===dashboardPhase}">${esc(p)}</button>`).join('')}</div>
      <div class="section-heading phase-title"><h2>${esc(dashboardPhase)}</h2><span>${phaseRows.length} itens de referência</span></div>
      <div class="status-cards" aria-label="Filtrar por situação">${[['Completo','complete','✓','Tudo pronto'],['Parcial','partial','◐','Já começamos'],['Falta','missing','○','Ainda precisamos']].map(([status,cls,icon,label])=>`<button class="status-card ${cls}" data-dashboard-status="${status}" aria-pressed="${dashboardStatus===status}"><span class="status-icon" aria-hidden="true">${icon}</span><span>${status}<small>${label}</small></span><strong>${phaseRows.filter(r=>r.status===status).length}</strong></button>`).join('')}</div>
      <section class="panel"><div class="section-heading"><h2>Pendente</h2><button data-shop-phase="${esc(dashboardPhase)}">Ver lista de compras</button></div>
      ${shoppingList(phaseRows.filter(r=>r.need))}</section>
      <section class="panel phase-list"><div class="section-heading"><h2>${dashboardStatus||'Todos os itens'}</h2>${dashboardStatus?'<button data-dashboard-status="">Ver todos</button>':'<span>Temos / recomendado</span>'}</div>
      ${visible.length?visible.map(r=>`<article class="layette-item"><div class="item-line"><div class="item-name"><h3>${esc(title(r))}</h3><span>${esc(r.category)} · ${esc(r.unit)}</span></div><div class="item-progress"><span><strong>${r.have}</strong> / ${r.target}</span><progress value="${Math.min(r.have,r.target)}" max="${r.target||1}" aria-label="${esc(title(r))}: temos ${r.have} de ${r.target}"></progress></div><div class="item-status">${badge(r)}<small>${r.need?`Faltam ${r.need} · ${esc(r.timing)}`:r.surplus?`${r.surplus} acima da referência`:'Quantidade atendida'}</small></div>${r.need&&canEdit?`<button data-register="${esc(r.id)}">Registrar compra</button>`:''}</div>${ownedDetails(r)}</article>`).join(''):'<div class="empty"><h3>Nenhum item nesta situação</h3><p>Selecione outro status ou veja todos os itens da fase.</p></div>'}</section>`;
  } else if(page==='compras') {
    html+=`<p class="intro">As necessidades acompanham a base automaticamente. Registre o que ganhou ou comprou para atualizar esta lista.</p><div class="segments" aria-label="Momento da compra">${TIMINGS.map(t=>`<button data-timing="${t}" aria-pressed="${timing===t}">${t} <span>${rows.filter(r=>r.need&&r.timing===t).length}</span></button>`).join('')}</div><section class="panel">${filters()}${shoppingList(shown.filter(r=>r.need&&r.timing===timing))}</section>`;
  } else {
    html+=`<div class="segments"><button data-tab="inventory" aria-pressed="${tab==='inventory'}">Inventário <span>${data.items.length}</span></button><button data-tab="benchmark" aria-pressed="${tab==='benchmark'}">Benchmark <span>${rows.length}</span></button></div><section class="panel">${tab==='benchmark'?'<div class="section-heading"><p>Metas independentes do inventário. Ajuste a referência sem alterar o que vocês têm.</p><button data-action="add-benchmark">+ Adicionar meta</button><button data-action="add-diaper-benchmark">+ Meta de fraldas</button><button data-action="add-diaper-item">+ Registrar fraldas</button></div>':''}${filters()}${tab==='inventory'?inventoryTable(data.items.filter(fits)):benchmarkTable(shown,true)}</section>`;
  }
  $('#content').innerHTML=html;
  if($('#phase')) $('#phase').onchange=e=>{phase=e.target.value;render();};
  if($('#category')) $('#category').onchange=e=>{category=e.target.value;render();};
  if($('#search')) $('#search').oninput=e=>{const pos=e.target.selectionStart;query=e.target.value;render();$('#search').focus();$('#search').setSelectionRange(pos,pos);};
}
function benchmarkTable(rows,edit=false) {
  if(!rows.length)return '<div class="empty"><h3>Nenhuma pendência por aqui.</h3><p>Não há metas para estes filtros, ou todas já foram atendidas.</p></div>';
  return `<div class="table-scroll"><table><caption class="sr-only">Comparação do inventário com as metas</caption><thead><tr><th>Item de referência</th><th>Fase</th><th>Meta</th><th>Temos</th><th>Falta</th><th>Situação</th><th>${edit?'Gerenciar':'Próximo passo'}</th></tr></thead><tbody>${rows.map(r=>`<tr><td><details><summary><strong>${esc(title(r))}</strong><small>${esc(r.category)} · ${esc(r.unit)}</small></summary><div class="detail"><p>Contagem: ${esc(r.rule)} · Prioridade ${esc(r.priority)}</p><p>Incluídos: ${r.included.length?r.included.map(id=>{const i=data.items.find(i=>i.id===id);return `${i.quantity} × ${esc(i.description)} (${esc(i.phase)})`;}).join('; '):'nenhum item correspondente'}</p>${r.sources.split(' | ').filter(s=>/^https?:\/\//.test(s)).map((s,n)=>`<a href="${esc(s)}" target="_blank" rel="noopener noreferrer">Fonte ${n+1}</a>`).join(' · ')}</div></details></td><td>${r.diaperSize?'Tamanho '+esc(r.diaperSize):esc(r.phase)}</td><td>${r.target}</td><td>${r.have}</td><td><strong>${r.need}</strong></td><td>${badge(r)}</td><td>${edit?`<div class="row-actions"><button data-edit-benchmark="${esc(r.id)}">Editar</button><button class="danger" data-delete-benchmark="${esc(r.id)}" aria-label="Excluir meta ${esc(title(r))}">Excluir</button></div>`:esc(r.action)}</td></tr>`).join('')}</tbody></table></div>`;
}
function inventoryTable(items) {
  if(!items.length)return '<div class="empty"><h3>Nenhum item encontrado</h3><p>Altere os filtros ou adicione um item à base.</p></div>';
  return `<p class="table-count">${items.length} registros · ${items.reduce((s,i)=>s+i.quantity,0)} quantidades cadastradas</p><div class="table-scroll"><table><caption class="sr-only">Inventário do enxoval</caption><thead><tr><th>Item</th><th>Fase</th><th>Quantidade</th><th>Detalhes</th><th>Ações</th></tr></thead><tbody>${items.map(i=>`<tr><td><strong>${esc(i.description)}</strong><small>${esc(i.category)} → ${esc(i.type)}</small><small>${esc(i.id)}${data.benchmarks.some(b=>matches(i,b))?'':' · Sem meta'}</small></td><td>${i.diaperSize?'Tamanho '+esc(i.diaperSize):esc(i.phase)}</td><td><strong>${i.quantity}</strong> ${esc(i.unit)}</td><td><details><summary>${esc([i.brand,i.color].filter(Boolean).join(' · ')||'Ver atributos')}</summary><p>Presente de: ${esc(i.gift||'—')}<br>Fecho/tecido: ${esc(i.fabric||'—')}${i.diaperSize?'<br>Comentários / detalhes: '+esc(i.diaperDetails||'—'):''}</p></details></td><td><div class="row-actions"><button data-edit="${esc(i.id)}" aria-label="Editar ${esc(i.description)}">Editar</button><button class="danger" data-delete="${esc(i.id)}" aria-label="Excluir ${esc(i.description)}">Excluir</button></div></td></tr>`).join('')}</tbody></table></div>`;
}
const field=(key,label,value,extra='')=>`<label>${label}<input name="${key}" value="${esc(value)}" ${extra}></label>`;
const select=(key,label,values,value)=>`<label>${label}<select name="${key}">${options(values,value)}</select></label>`;
function openDiaperItemEditor(id,benchmarkId) {
  const existing=data.items.find(row=>row.id===id);
  const benchmark=data.benchmarks.find(row=>row.id===benchmarkId);
  const reference=benchmark||data.benchmarks.find(row=>row.diaperSize&&isDisposableDiaper(row))||
    data.items.find(row=>row.diaperSize&&isDisposableDiaper(row))||
    [...data.items,...data.benchmarks].find(isDisposableDiaper);
  const item=existing||{
    category:reference?.category||'Higiene',
    type:reference?.type||'Fraldas descartáveis',
    description:benchmark?.rule==='Descrição N3'?benchmark.description:'Fraldas descartáveis',
    quantity:1,unit:'unidade',phase:'Sem fase',
    brand:'',color:'',gift:'',fabric:'',diaperDetails:'',
    diaperSize:benchmark?.diaperSize||''
  };
  const legacyPackage=!!existing&&!isIndividualUnit(existing.unit);
  const sizeOptions='<option value="">Selecione o tamanho</option>'+options(DIAPER_SIZES,item.diaperSize||'');
  $('#editor').innerHTML=
    '<form id="edit-form"><div class="section-heading"><h2 id="editor-title">'+
    (existing?'Editar fraldas':'Registrar fraldas')+
    '</h2><button type="button" data-close aria-label="Fechar">✕</button></div>'+
    '<p class="hint">Informe o tamanho, a marca e o total de fraldas individuais. Não cadastre a quantidade de pacotes.</p>'+
    (legacyPackage?'<p role="alert">Este registro antigo usava “'+esc(existing.unit)+'”. Reintroduza a quantidade TOTAL de fraldas individuais antes de salvar. Não há conversão automática.</p>':'')+
    '<div class="form-grid">'+
    '<label>Tamanho<select name="diaperSize" required>'+sizeOptions+'</select></label>'+
    field('brand','Marca',item.brand||'','placeholder="Ex.: Pampers, Huggies"')+
    field('quantity','Quantidade (fraldas individuais)',legacyPackage?'':item.quantity,'type="number" required min="0" max="1000000" step="1"')+
    '<label>Comentários / detalhes<textarea name="diaperDetails" maxlength="10000" rows="3" placeholder="Ex.: tipo pants, fralda comum, linha do produto">'+esc(item.diaperDetails||'')+'</textarea></label>'+
    '</div><p id="form-error" role="alert"></p><div class="dialog-actions">'+
    '<button type="button" data-close>Cancelar</button><button class="primary" type="submit">Salvar fraldas</button></div></form>';
  $('#editor').showModal();
  $('#edit-form').onsubmit=async e=>{
    e.preventDefault();
    const button=e.submitter;
    button.disabled=true;
    try{
      const fields=Object.fromEntries(new FormData(e.target));
      const quantity=Number(fields.quantity);
      if(!DIAPER_SIZES.includes(fields.diaperSize))throw new Error('Selecione o tamanho das fraldas.');
      if(!Number.isSafeInteger(quantity)||quantity<0)throw new Error('Informe a quantidade em unidades individuais.');
      const values={...item,diaperSize:fields.diaperSize,brand:fields.brand.trim(),
        quantity,unit:'unidade',diaperDetails:fields.diaperDetails.trim(),
        id:existing?.id||'ITM-'+crypto.randomUUID()};
      await update(()=>repository.saveItem(values),'Fraldas registradas. As metas foram atualizadas.');
      $('#editor').close();
    }catch(error){$('#form-error').textContent=error.message;}
    finally{button.disabled=false;}
  };
}
function openEditor(id,kind='item',benchmarkId,diaperPreset=false) {
  const isBench=kind==='benchmark', collection=isBench?data.benchmarks:data.items;
  const existing=collection.find(i=>i.id===id), b=data.benchmarks.find(i=>i.id===benchmarkId);
  if(!isBench&&(diaperPreset||isDisposableDiaper(existing)||!!b?.diaperSize))return openDiaperItemEditor(id,benchmarkId);
  const item=existing|| (isBench?{category:'Roupas',type:'',description:'',phase:'RN',target:1,unit:'peça',rule:'Descrição N3',priority:'Alta',timing:'Comprar agora',sources:''}:{category:b?.category||'Roupas',type:b?.type||'',description:b?(b.rule==='Tipo N2'?b.type:b.description):'',quantity:1,unit:b?.unit||'peça',phase:b?.phase||'RN',brand:'',color:'',gift:'',fabric:''});
  const reference=[...data.items,...data.benchmarks].find(isDisposableDiaper);
  if(diaperPreset&&!existing)Object.assign(item,{
    category:reference?.category||'Higiene',type:reference?.type||'Fraldas descartáveis',
    description:'Fraldas descartáveis',phase:'Sem fase',unit:'unidade',diaperSize:'RN',
    ...(isBench?{rule:'Tipo N2'}:{})
  });
  if(!isBench&&!existing&&b?.diaperSize)Object.assign(item,{diaperSize:b.diaperSize,phase:'Sem fase',unit:'unidade'});
  const records=[...data.items,...data.benchmarks], categories=uniq([...records.map(i=>i.category),item.category]);
  const typesFor=category=>uniq([...records.filter(i=>i.category===category).map(i=>i.type),...(category===item.category?[item.type]:[])]);
  const lists=['description','unit'].map(key=>`<datalist id="list-${key}">${options(uniq(records.map(i=>i[key])))}</datalist>`).join('');
  const sizeSelectMarkup=`<label id="diaper-size-control" ${isDisposableDiaper(item)?'':'hidden'}>Tamanho da fralda<select name="diaperSize"><option value="">Selecione o tamanho</option>${options(DIAPER_SIZES,item.diaperSize||'')}</select></label>`;
  $('#editor').innerHTML=`<form id="edit-form"><div class="section-heading"><h2 id="editor-title">${existing?'Editar':'+ Adicionar'} ${isBench?'meta':'item'}</h2><button type="button" data-close aria-label="Fechar">✕</button></div><div class="form-grid">${select('category','Categoria N1',categories,item.category)}${select('type','Tipo N2',typesFor(item.category),item.type)}${field('description',isBench?'Descrição N3 / escopo':'Descrição N3',item.description,'required list="list-description"')}${sizeSelectMarkup}${select('phase',isDisposableDiaper(item)?'Fase (não afeta fraldas)':'Fase',uniq([...PHASES,...data.items.map(i=>i.phase),...data.benchmarks.map(i=>i.phase)]),item.phase)}${field(isBench?'target':'quantity',isBench?'Quantidade recomendada':'Quantidade',isBench?item.target:item.quantity,'required type="number" min="0" max="1000000" step="1"')}${field('unit','Unidade',item.unit,'required list="list-unit"')}${isBench?select('rule','Regra de contagem',['Descrição N3','Tipo N2'],item.rule)+select('priority','Prioridade',['Alta','Média','Baixa'],item.priority)+select('timing','Momento',TIMINGS,item.timing)+field('sources','Fontes (URLs separadas por |)',item.sources):field('brand','Loja / marca',item.brand)+field('color','Cor / descrição',item.color)+field('gift','Presente de',item.gift)+field('fabric','Fecho / tecido',item.fabric)}</div>${lists}<p class="hint">Para fraldas descartáveis, escolha um tamanho RN/P/M/G/XG/XXG; informe a quantidade em unidades individuais. A fase não altera essa contagem. Registros antigos sem tamanho não entram em metas por tamanho.</p><p class="hint">${isBench?'Tipo N2 soma todas as descrições do mesmo tipo e fase. Descrição N3 soma apenas a descrição exata.':'Tudo que está na Base é considerado possuído e entra automaticamente no total “Temos” quando a classificação e a fase correspondem ao benchmark.'}</p><p id="form-error" role="alert"></p><div class="dialog-actions"><button type="button" data-close>Cancelar</button><button class="primary" type="submit">Salvar ${isBench?'meta':'item'}</button></div></form>`;
  $('#editor').showModal();
  const categorySelect=$('#edit-form [name="category"]'),typeSelect=$('#edit-form [name="type"]');
  const sizeControl=$('#diaper-size-control'),sizeSelect=$('#edit-form [name="diaperSize"]');
  const refreshDiaper=()=>{
    const form=$('#edit-form');
    const classified=isDisposableDiaper(Object.fromEntries(new FormData(form)));
    sizeControl.hidden=!classified;
    sizeSelect.required=classified&&(!existing||!!existing.diaperSize);
    if(!classified)sizeSelect.value='';
    if(classified&&!existing) {
      form.elements.phase.value='Sem fase';
      if(form.elements.unit.value==='peça')form.elements.unit.value='unidade';
    }
  };
  categorySelect.onchange=()=>{typeSelect.innerHTML=options(typesFor(categorySelect.value));refreshDiaper();};
  typeSelect.onchange=refreshDiaper;
  $('#edit-form [name="description"]').oninput=refreshDiaper;
  refreshDiaper();
  $('#edit-form').onsubmit=async e=>{
    e.preventDefault();const button=e.submitter;button.disabled=true;
    try {const values=Object.fromEntries(new FormData(e.target));Object.keys(values).forEach(k=>values[k]=values[k].trim());values[isBench?'target':'quantity']=Number(values[isBench?'target':'quantity']);if(!values.diaperSize)delete values.diaperSize;
      if(values.diaperSize&&!isIndividualUnit(values.unit))throw new Error('Informe a quantidade em unidades de fraldas, não em pacotes.');
      values.id=existing?.id||`${isBench?'BEN':'ITM'}-${crypto.randomUUID()}`;
      await update(()=>isBench?repository.saveBenchmark(values):repository.saveItem(values),'Salvo. Os totais já foram atualizados.');$('#editor').close();
    } catch(e) {$('#form-error').textContent=e.message;} finally {button.disabled=false;}
  };
}
function confirmAction(heading,message,action,label='Excluir') {
  $('#confirm').innerHTML=`<h2 id="confirm-title">${esc(heading)}</h2><p>${esc(message)}</p><p id="confirm-error" role="alert"></p><div class="dialog-actions"><button data-cancel>Cancelar</button><button class="${label==='Excluir'?'danger':'primary'}" id="confirm-yes">${esc(label)}</button></div>`;
  $('#confirm').showModal();$('#confirm [data-cancel]').onclick=()=>$('#confirm').close();
  $('#confirm-yes').onclick=async e=>{e.target.disabled=true;try{await action();$('#confirm').close();}catch(err){$('#confirm-error').textContent=err.message;e.target.disabled=false;}};
}
function updateAccess() {
  const user=repository.getSignedInUser();canEdit=!!user;
  $('#base-link').hidden=!canEdit;$('#backup-actions').hidden=!canEdit;
  $('#access').innerHTML=canEdit?`<span class="sync-dot">●</span> Sincronizado <button data-action="logout">Sair</button>`:`<span class="sync-dot">●</span> Consulta pública <a class="button-link compact" href="${loginHref}">Entrar</a>`;
}
document.addEventListener('click',e=>{
  const button=e.target.closest('button');if(!button)return;const d=button.dataset;
  if(d.action==='logout'){repository.signOut().finally(()=>{canEdit=false;if(location.hash==='#base')location.hash='dashboard';render();notify('Você saiu do modo de edição.');});}
  if(!data)return;
  if('close'in d)$('#editor').close();
  if(d.action==='add')openEditor();
  if(d.action==='add-benchmark')openEditor(null,'benchmark');
  if(d.action==='add-diaper-benchmark')openEditor(null,'benchmark',undefined,true);
  if(d.action==='add-diaper-item')openDiaperItemEditor();
  if(d.edit)openEditor(d.edit);
  if(d.editBenchmark)openEditor(d.editBenchmark,'benchmark');
  if(d.register&&canEdit)openEditor(null,'item',d.register);
  if('dashboardPhase' in d){dashboardPhase=d.dashboardPhase;dashboardStatus='';render();}
  if('dashboardStatus' in d){dashboardStatus=dashboardStatus===d.dashboardStatus?'':d.dashboardStatus;render();}
  if(d.tab){tab=d.tab;render();}
  if(d.timing){timing=d.timing;render();}
  if(d.shopPhase){phase=d.shopPhase;category='';query='';timing='Comprar agora';location.hash='compras';render();}
  if(d.phase){phase=d.phase;timing=data.benchmarks.find(b=>b.phase===phase)?.timing||'Comprar agora';location.hash='compras';render();}
  if(d.delete||d.deleteBenchmark){const isBench=!!d.deleteBenchmark,id=d.deleteBenchmark||d.delete,item=(isBench?data.benchmarks:data.items).find(i=>i.id===id);confirmAction(`Excluir ${isBench?'meta':'item'}?`,`${item.description} será removido. Os totais serão recalculados.`,()=>update(()=>isBench?repository.deleteBenchmark(id):repository.deleteItem(id),'Registro excluído.'));}
});
$('#export').onclick=async()=>{try{const current=await repository.load();const url=URL.createObjectURL(new Blob([JSON.stringify({...current,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`enxoval-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);notify('Backup exportado. Guarde o arquivo em um lugar seguro.');}catch(e){error(e);}};
$('#import').onclick=()=>$('#backup-file').click();
$('#backup-file').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>10_000_000)throw new Error('Backup muito grande (máximo 10 MB).');const backup=parseBackup(await file.text());confirmAction('Restaurar backup?',`Substituir a base atual por ${backup.items.length} itens e ${backup.benchmarks.length} metas? Exporte a base atual antes, se quiser guardá-la.`,()=>update(()=>repository.replaceAll(backup),'Backup restaurado.'),'Restaurar');}catch(err){error(err);}};
window.addEventListener('hashchange',()=>{render();$('#content').focus();});
channel?.addEventListener('message',async()=>{try{data=await repository.load();render();}catch(e){error(e);}});
document.addEventListener('visibilitychange',async()=>{if(!document.hidden&&data){try{data=await repository.load();render();}catch(e){error(e);}}});
async function boot() {
  try {
    data=await repository.initialize();render();
  } catch(e) {updateAccess();$('#content').innerHTML=`<section class="panel"><h1>Não foi possível abrir o enxoval</h1><p>${esc(e.message)}</p><p>Verifique sua conexão e tente novamente.</p><a class="button-link" href="${loginHref}">Entrar como administrador</a> <button id="retry">Tentar novamente</button></section>`;$('#retry').onclick=boot;}
}
boot();
