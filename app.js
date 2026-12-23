import {categories, parts} from './data.js';

const $ = (selector, scope=document) => scope.querySelector(selector);
const $$ = (selector, scope=document) => Array.from(scope.querySelectorAll(selector));
const namespace = 'http://www.w3.org/2000/svg';
const glyphs = {
  search:'M21 21l-4.9-4.9M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  plus:'M12 5v14M5 12h14', close:'m6 6 12 12M18 6 6 18', ne:'M6 17 17 6M7 6h10v10',
  prev:'m14 5-7 7 7 7', next:'m10 5 7 7-7 7', down:'m7 10 5 5 5-5',
  list:'M8 3H5v18h14V6l-3-3H8Zm1 7h6m-6 4h6',
  ok:'m5 12 4 4L19 6', bin:'M4 6h16M9 6V3h6v3m-9 0 1 14h10l1-14m-8 3v8m4-8v8'
};
function icon(name, size=18){
  const svg=document.createElementNS(namespace,'svg');
  Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.65,
    'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}).forEach(([k,v])=>svg.setAttribute(k,v));
  const path=document.createElementNS(namespace,'path');path.setAttribute('d',glyphs[name]);svg.append(path);return svg;
}
function el(tag, attrs={}, ...children){
  const node=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)) if(v!==false && v!=null) node.setAttribute(k,v===true?'':String(v));
  for(const child of children.flat(Infinity)) if(child!=null && child!==false) node.append(child);
  return node;
}
function button(attrs, ...children){return el('button',{type:'button',...attrs},...children);}
function noun(n, one, few, many){const a=Math.abs(n)%100,b=a%10;return a>=11&&a<=14?many:b===1?one:b>=2&&b<=4?few:many;}
function normalize(s){return String(s).normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();}
const catNames=new Map(categories);
const byCode=new Map(parts.map(p=>[p.code,p]));
const index=new Map(parts.map(p=>[p.code,normalize([p.code,p.name,p.summary,catNames.get(p.category),p.terms,...p.specs.flat()].join(' '))]));
const catCounts=new Map(categories.map(([key])=>[key,key==='all'?parts.length:parts.filter(p=>p.category===key).length]));
const size=6, maxQty=999, storageKey='kinetor.rfq.v1';
const collator=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
let selected=readCart();
function readCart(){
  const m=new Map();
  try{
    const rows=JSON.parse(window.localStorage.getItem(storageKey)||'[]');
    if(Array.isArray(rows)) for(const row of rows){
      if(!Array.isArray(row)) continue;
      const [code, qty]=row;
      if(byCode.has(code) && Number.isInteger(qty) && qty>=1 && qty<=maxQty) m.set(code,qty);
    }
  }catch{ /* no storage permission or an obsolete list; in-memory operation is enough */ }
  return m;
}
function saveCart(){try{if(selected.size) localStorage.setItem(storageKey,JSON.stringify([...selected]));else localStorage.removeItem(storageKey);}catch{}}
function mobileMenu(){
  const toggle=$('[data-menu-toggle]');
  if(!toggle) return;
  const nav=document.getElementById(toggle.getAttribute('aria-controls')||'main-nav');
  if(!nav) return;
  function show(open){toggle.setAttribute('aria-expanded',String(open));nav.classList.toggle('is-open',open);}
  show(false);
  toggle.addEventListener('click',()=>show(toggle.getAttribute('aria-expanded')!=='true'));
  nav.addEventListener('click',e=>{if(e.target.closest('a')) show(false);});
  document.addEventListener('click',e=>{if(!nav.contains(e.target) && !toggle.contains(e.target)) show(false);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && toggle.getAttribute('aria-expanded')==='true'){show(false);toggle.focus();}});
  const media=window.matchMedia('(min-width: 62em)');media.addEventListener?.('change',()=>show(false));
}
mobileMenu();

function hydrate(catalog, request){
  let filter='all', order='default', page=1, active=null, returnFocus=null;
  const announce=el('span',{class:'ki-sr','aria-live':'polite','aria-atomic':'true'});
  document.body.append(announce);
  const search=el('input',{id:'catalog-search',type:'search',placeholder:'Название, артикул или тип детали',maxlength:120,autocomplete:'off',spellcheck:'false'});
  const clear=button({id:'catalog-clear',class:'ki-search-clear',hidden:true,'aria-label':'Очистить поиск'},icon('close',17));
  const sort=el('select',{id:'catalog-sort'},[['default','По каталогу'],['name','По названию'],['code','По артикулу']].map(([value,label])=>el('option',{value},label)));
  const filters=el('div',{class:'ki-filters',role:'group','aria-label':'Группы комплектующих'},categories.map(([id,text])=>button({
    class:'ki-filter','data-filter':id,'aria-pressed':String(id==='all')},text,el('span',{'aria-hidden':'true'},String(catCounts.get(id)).padStart(2,'0')))));
  const result=el('span',{id:'catalog-results',role:'status','aria-live':'polite','aria-atomic':'true'});
  const toRequest=el('a',{class:'ki-assembly-link',href:'#request'},icon('list',16),'Лист запроса ',el('span',{class:'js-rfq-count'},'0'),icon('ne',14));
  const grid=el('div',{class:'ki-grid',id:'catalog-grid'});
  const prev=button({class:'ki-page',id:'catalog-prev','aria-label':'Предыдущая страница'},icon('prev',16));
  const next=button({class:'ki-page',id:'catalog-next','aria-label':'Следующая страница'},icon('next',16));
  const pageInfo=el('span',{class:'ki-page-info'});
  const pager=el('nav',{class:'ki-pagination','aria-label':'Страницы каталога'},prev,pageInfo,next);
  catalog.replaceChildren(
    el('div',{class:'ki-toolbar'},
      el('div',{class:'ki-search'},icon('search',19),el('label',{class:'ki-sr',for:'catalog-search'},'Поиск по каталогу'),search,clear),
      el('div',{class:'ki-sort'},el('label',{for:'catalog-sort'},'Сортировка'),sort,icon('down',15))),
    filters,el('div',{class:'ki-output'},result,toRequest),grid,pager);

  const dialog=el('dialog',{id:'detail-dialog','aria-labelledby':'detail-title'});
  document.body.append(dialog);
  const qtyList=el('div',{class:'ki-rfq-list',id:'rfq-lines'});
  const reset=button({class:'ki-clear-list',id:'rfq-clear',hidden:true},'Очистить список');
  const job=el('textarea',{id:'rfq-job',rows:3,maxlength:1500,placeholder:'Например, нужна муфта на привод насоса. Маркировка на корпусе…'});
  const person=el('input',{id:'rfq-name',type:'text',required:true,maxlength:80,autocomplete:'off',placeholder:'Как к вам обращаться'});
  const channels=[
    {id:'call',label:'Звонок',field:'Номер телефона',type:'tel',example:'+7 000 000-00-00'},
    {id:'telegram',label:'Telegram',field:'Имя в Telegram',type:'text',example:'@username'},
    {id:'email',label:'Почта',field:'Электронная почта',type:'email',example:'name@example.com'}
  ];
  let channel=channels[0];
  const contactLabel=el('label',{for:'rfq-contact'},channel.field);
  const contact=el('input',{id:'rfq-contact',type:channel.type,required:true,maxlength:160,autocomplete:'off',spellcheck:'false',placeholder:channel.example});
  const methods=el('fieldset',{class:'ki-methods'},
    el('legend',{},'Как вам ответить?'),
    el('div',{class:'ki-options'},channels.map((option,i)=>el('label',{},
      el('input',{type:'radio',name:'reply-via',value:option.id,checked:i===0}),
      el('span',{},option.label)))));
  // Only the three fixed channel values participate in native form serialization.
  // method=dialog never submits to a server, even if a submit listener fails.
  const submit=el('button',{type:'submit',id:'rfq-submit',class:'ki-submit'},'Оформить заявку',icon('ne',17));
  const form=el('form',{id:'rfq-form',class:'ki-rfq',autocomplete:'off',method:'dialog','aria-labelledby':'rfq-heading'},
    el('div',{class:'ki-list-head'},el('h3',{id:'rfq-heading'},'Заявка на подбор'),reset),qtyList,
    el('div',{class:'ki-field'},el('label',{for:'rfq-job'},'Что требуется подобрать?'),job),
    methods,
    el('div',{class:'ki-contact-fields'},
      el('div',{class:'ki-field'},el('label',{for:'rfq-name'},'Ваше имя'),person),
      el('div',{class:'ki-field'},contactLabel,contact)),
    el('div',{class:'ki-rfq-actions'},submit,el('span',{},'Форма портфолио. Без передачи контактов.')));
  const doneHeading=el('h3',{id:'rfq-done-title',tabindex:'-1'},'Заявка сформирована');
  const doneSummary=el('dl',{class:'ki-done-summary'});
  const restart=button({id:'rfq-restart',class:'ki-again'},'Вернуться к подбору',icon('ne',15));
  const done=el('section',{id:'rfq-complete',class:'ki-rfq ki-done',hidden:true,'aria-labelledby':'rfq-done-title'},
    el('span',{class:'ki-done-mark','aria-hidden':'true'},icon('ok',26)),doneHeading,
    el('p',{},'Подбор оформлен на этой странице. Контакты инженеру не переданы.'),doneSummary,restart);
  request.replaceChildren(form,done);
  function validateContact(){
    const val=contact.value.trim();
    const phone=channel.id==='call' && val && (!/^[+0-9() .-]+$/.test(val) || !/^\d{7,15}$/.test(val.replace(/\D/g,'')));
    const tg=channel.id==='telegram' && val && !/^@?[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(val);
    contact.setCustomValidity(!val?'Введите контакт для выбранного способа связи.':phone?'Введите номер телефона с кодом страны или города.':tg?'Введите имя в Telegram, например @username.':'');
  }
  methods.addEventListener('change',e=>{
    const next=channels.find(c=>c.id===e.target.value);if(!next||next===channel)return;
    channel=next;contact.value='';contact.type=channel.type;contact.placeholder=channel.example;
    contactLabel.textContent=channel.field;contact.setCustomValidity('');
  });
  function numberUnits(){let total=0;for(const n of selected.values()) total+=n;return total;}
  function checkJob(){
    const noPart=selected.size===0;
    job.required=noPart;
    job.setCustomValidity(noPart && !job.value.trim() ? 'Выберите хотя бы одну позицию или коротко опишите задачу.' : '');
  }
  function refreshCounters(){
    const n=numberUnits();
    $$('.js-rfq-count,[data-inquiry-count]').forEach(x=>{
      x.textContent=String(n);x.title=n+' '+noun(n,'единица','единицы','единиц')+' в листе запроса';
      if(x.hasAttribute('aria-label')) x.setAttribute('aria-label',x.title);
    });
    $$('[data-add],[data-detail-add]').forEach(b=>{
      const code=b.dataset.add||b.dataset.detailAdd,p=byCode.get(code);if(!p) return;
      const count=selected.get(code)||0,detail=b.hasAttribute('data-detail-add');
      b.disabled=count>=maxQty;b.classList.toggle('ki-added',count>0);
      b.setAttribute('aria-label',(count?'Добавить ещё: ':'В лист запроса: ')+p.name+', '+p.code+(count?' (уже '+count+')':''));
      b.replaceChildren(icon(count?'ok':'plus',16),count?(detail?'В запросе: '+count+' · добавить ещё':'В запросе: '+count):(detail?'Добавить в запрос':'В запрос'));
    });
    checkJob();
  }
  function resetResult(){done.hidden=true;form.hidden=false;}
  function line(code,qty){
    const p=byCode.get(code);
    const input=el('input',{type:'number',inputmode:'numeric',min:1,max:maxQty,step:1,required:true,value:qty,'data-qty':code,'aria-label':'Количество: '+p.name+', '+code});
    return el('div',{class:'ki-line','data-line':code},
      el('div',{class:'ki-line-title'},el('span',{},code),el('strong',{},p.name)),
      el('div',{class:'ki-line-tools'},input,el('span',{},'шт.'),button({class:'ki-remove','data-remove':code,'aria-label':'Убрать '+p.name+' из запроса'},icon('bin',16))));
  }
  function renderLines(){
    qtyList.replaceChildren(...(selected.size?[...selected].map(([code,qty])=>line(code,qty)):[
      el('p',{class:'ki-list-empty'},'Выберите детали ',el('a',{href:'#catalog'},'в каталоге'),' или опишите узел ниже.')]));
    reset.hidden=selected.size===0;refreshCounters();
  }
  function add(code){
    if(!byCode.has(code)) return;
    const count=Math.min(maxQty,(selected.get(code)||0)+1);
    selected.set(code,count);saveCart();resetResult();renderLines();
    announce.textContent=byCode.get(code).name+': в листе запроса '+count+' шт.';
  }
  function productCard(p){
    return el('article',{class:'product-card','data-sku':p.code},
      el('h3',{class:'ki-product-h'},button({class:'ki-product-detail','data-detail':p.code,'aria-haspopup':'dialog','aria-label':'Характеристики: '+p.name+', '+p.code},
        el('span',{class:'ki-figure'},el('img',{src:p.image,alt:'',width:520,height:520,loading:'lazy',decoding:'async'}),
          el('span',{class:'ki-part-code'},p.code),el('span',{class:'ki-figure-open','aria-hidden':'true'},icon('ne',16))),
        el('span',{class:'ki-name'},p.name))),
      el('p',{class:'ki-summary'},p.summary),
      el('div',{class:'ki-card-end'},el('span',{class:'ki-family'},catNames.get(p.category)),button({class:'ki-add','data-add':p.code},icon('plus',15),'В запрос')));
  }
  function filtered(){
    const q=normalize(search.value),tokens=q.split(' ').filter(Boolean),compact=q.replace(/ /g,'');
    // A series/article prefix is an identifier, not separate natural-language
    // words: KT-JW-A must not also match the A in “jaw” of KT-JW-F.
    const codeQuery=/^kt[a-z0-9 ]*$/u.test(q);
    const result=parts.filter(p=>{
      if(filter!=='all' && p.category!==filter) return false;
      const matchCode=normalize(p.code).replace(/ /g,'').includes(compact);
      return codeQuery ? matchCode : tokens.every(t=>index.get(p.code).includes(t)) || matchCode;
    });
    if(order!=='default') result.sort((a,b)=>collator.compare(a[order],b[order]));
    return result;
  }
  function renderCatalog(){
    const all=filtered(),pages=Math.max(1,Math.ceil(all.length/size));page=Math.min(Math.max(1,page),pages);
    const start=(page-1)*size+1,end=Math.min(page*size,all.length);
    result.textContent=all.length?'Показано '+start+'–'+end+' из '+all.length:'Ничего не найдено';
    $$('#catalog-app [data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
    clear.hidden=!search.value;
    if(all.length){grid.replaceChildren(...all.slice(start-1,end).map(productCard));}
    else{
      grid.replaceChildren(el('div',{class:'ki-zero'},icon('search',27),el('h3',{},'Такой позиции пока нет'),
        el('p',{},'Попробуйте искать по типу детали, например «муфта», или по началу артикула.'),
        button({class:'ki-empty-reset','data-reset-search':''},'Сбросить поиск и фильтр',icon('next',13))));
    }
    pager.hidden=pages<=1;prev.disabled=page<=1;next.disabled=page>=pages;
    pageInfo.textContent='Страница '+page+' из '+pages;
    refreshCounters();
  }
  function resetCatalog(){filter='all';search.value='';order='default';sort.value='default';page=1;renderCatalog();}
  function openPart(code,invoker,updateURL=true){
    const p=byCode.get(code);if(!p) return;
    active=code;returnFocus=invoker||search;
    const title=el('h2',{id:'detail-title',tabindex:'-1'},p.name);
    const dismiss=button({class:'js-detail-close','aria-label':'Закрыть карточку'},icon('close',21));
    dialog.replaceChildren(el('div',{class:'ki-sheet'},
      el('div',{class:'ki-sheet-figure'},el('img',{src:p.image,alt:'Иллюстрация серии: '+p.name,width:520,height:520}),
        el('span',{class:'ki-sheet-tag'},'КИНЕТОР / ',p.code)),
      el('div',{class:'ki-sheet-copy'},el('p',{class:'ki-brow'},catNames.get(p.category)+' / '+p.code),title,
        el('p',{class:'ki-details'},p.description),el('dl',{class:'ki-specs'},p.specs.map(([dt,dd])=>el('div',{},el('dt',{},dt),el('dd',{},dd)))),
        el('p',{class:'ki-fit-note'},'Иллюстрация серии. Посадку и совместимость сверяют по чертежу оборудования.'),
        button({class:'ki-d-add','data-detail-add':p.code},'Добавить в запрос')),dismiss));
    if(!dialog.open){dialog.showModal();document.documentElement.classList.add('ki-modal-open');}
    title.focus({preventScroll:true});refreshCounters();
    if(updateURL){try{const u=new URL(location.href);u.searchParams.set('part',code);history.replaceState(null,'',u);}catch{}}
  }
  function finishClose(){
    if(dialog.open || !active) return;
    document.documentElement.classList.remove('ki-modal-open');active=null;
    try{const u=new URL(location.href);u.searchParams.delete('part');history.replaceState(null,'',u);}catch{}
    if(returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
    returnFocus=null;
  }
  function closePart(){
    if(!dialog.open) return;
    dialog.close();finishClose();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();closePart();});
  dialog.addEventListener('close',finishClose);
  dialog.addEventListener('click',e=>{
    if(e.target.closest('.js-detail-close')) return closePart();
    if(e.target.closest('[data-detail-add]')) return add(active);
    if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) closePart();}
  });
  search.addEventListener('input',()=>{page=1;renderCatalog();});
  clear.addEventListener('click',()=>{search.value='';page=1;renderCatalog();search.focus();});
  sort.addEventListener('change',()=>{order=sort.value;page=1;renderCatalog();});
  filters.addEventListener('click',e=>{
    const f=e.target.closest('[data-filter]');if(!f) return;
    filter=f.dataset.filter;page=1;renderCatalog();
  });
  grid.addEventListener('click',e=>{
    const open=e.target.closest('[data-detail]'),adder=e.target.closest('[data-add]');
    if(open) openPart(open.dataset.detail,open);
    else if(adder) add(adder.dataset.add);
    else if(e.target.closest('[data-reset-search]')){resetCatalog();search.focus();}
  });
  pager.addEventListener('click',e=>{
    const direction=e.target.closest('button');
    if(!direction||direction.disabled) return;
    page+=direction===next?1:-1;renderCatalog();
    grid.scrollIntoView({block:'start'});$('[data-detail]',grid)?.focus({preventScroll:true});
  });
  document.addEventListener('click',e=>{
    const link=e.target.closest('a[data-category]');if(!link||!catNames.has(link.dataset.category))return;
    filter=link.dataset.category;search.value='';page=1;renderCatalog();
  });
  qtyList.addEventListener('input',e=>{
    const item=e.target.closest('[data-qty]');if(!item) return;
    resetResult();
    const qty=item.valueAsNumber,code=item.dataset.qty;
    if(Number.isInteger(qty)&&qty>=1&&qty<=maxQty&&selected.has(code)){selected.set(code,qty);saveCart();refreshCounters();}
  });
  qtyList.addEventListener('click',e=>{
    const btn=e.target.closest('[data-remove]');if(!btn) return;
    const code=btn.dataset.remove,position=[...selected.keys()].indexOf(code);
    selected.delete(code);saveCart();resetResult();renderLines();
    const buttons=$$('[data-remove]',qtyList);
    (buttons[Math.min(position,buttons.length-1)]||job).focus({preventScroll:true});
    announce.textContent=byCode.get(code).name+' удалена из запроса.';
  });
  reset.addEventListener('click',()=>{selected.clear();saveCart();resetResult();renderLines();job.focus({preventScroll:true});announce.textContent='Список очищен.';});
  job.addEventListener('input',checkJob);
  person.addEventListener('input',()=>person.setCustomValidity(person.value.trim()?'':'Введите имя.'));
  contact.addEventListener('input',validateContact);
  form.addEventListener('submit',e=>{
    e.preventDefault();checkJob();validateContact();
    person.setCustomValidity(person.value.trim()?'':'Введите имя.');
    if(!form.reportValidity()) return;
    const details=(title,value)=>el('div',{},el('dt',{},title),el('dd',{},value));
    const units=numberUnits();
    doneSummary.replaceChildren(details('Подбор',units?selected.size+' '+noun(selected.size,'позиция','позиции','позиций')+' · '+units+' шт.':'По описанию узла'),
      details('Способ связи',channel.label));
    // Keep only catalog IDs and quantities; never retain contact or free text.
    person.value='';contact.value='';job.value='';
    form.hidden=true;done.hidden=false;doneHeading.focus();
  });
  restart.addEventListener('click',()=>{resetResult();checkJob();job.focus();});
  window.addEventListener('storage',e=>{if(e.key===storageKey||e.key===null){selected=readCart();renderLines();}});
  renderLines();renderCatalog();
  const partInURL=new URL(location.href).searchParams.get('part');if(byCode.has(partInURL))openPart(partInURL,search,false);
}
const catalog=$('#catalog-app'),request=$('#request-app');
if(catalog&&request) hydrate(catalog,request);
