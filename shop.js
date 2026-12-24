(function(){
'use strict';
var C=window.BB_SHOP; if(!C||!C.api) return;
var LS; try{LS=window.localStorage}catch(e){LS=null}
function g(k){try{return JSON.parse(LS.getItem(k))}catch(e){return null}}
function s(k,v){try{LS.setItem(k,JSON.stringify(v))}catch(e){}}
function $(i){return document.getElementById(i)}
function esc(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function money(n){return 'A$'+Number(n).toFixed(2)}
var bid=g('bb_bid'); if(!bid){bid=Math.random().toString(36).slice(2)+Date.now().toString(36); s('bb_bid',bid)}
var DAY=864e5, days=C.codeDays||30;
/* ---- code from an affiliate / card link: remember it and count the visit ---- */
var urlCode=''; try{urlCode=(new URLSearchParams(location.search).get('code')||'').trim().slice(0,40)}catch(e){}
if(urlCode){
  s('bb_code',{c:urlCode,t:Date.now()});
  var dnt=(navigator.doNotTrack==='1'||window.doNotTrack==='1'||navigator.msDoNotTrack==='1');
  if(!dnt)try{fetch(C.api+'?visit=1&code='+encodeURIComponent(urlCode)+'&bid='+encodeURIComponent(bid)+'&page='+encodeURIComponent(location.pathname)).catch(function(){})}catch(e){}
}
function savedCode(){var o=g('bb_code'); return (o&&o.c&&Date.now()-o.t<days*DAY)?o.c:''}
var shopPage=!!document.querySelector('[data-shop]');
if(!shopPage) return;

/* ---- state ---- */
var cat={}, meta={open:true,postage:15,pickup:'',cats:[]}, code='', codeOk=false, codeMsg='', pickup=false, loadedOk=false;
var basket=g('bb_basket')||[];
function saveBasket(){s('bb_basket',basket)}
function isBO(it){return it.avail<=0&&!!it.bo}                                   // out of stock but offered on back-order
function maxQ(it){return isBO(it)?(it.boMax||5):it.avail}   // server sends the item's own limit
function sellable(it){return it.avail>0||isBO(it)}
function price(it){if(isBO(it))return it.boPrice; return (codeOk&&it.codePrice!=null)?it.codePrice:it.price}   // codes never discount back-orders
function leadTxt(it){return it.lead||'a few weeks'}
function api(p){var q=[];for(var k in p){if(p[k]!==''&&p[k]!=null)q.push(k+'='+encodeURIComponent(p[k]))}return fetch(C.api+'?'+q.join('&')).then(function(r){return r.json()})}
function bases(){
  var b={}; document.querySelectorAll('[data-base]').forEach(function(e){b[e.getAttribute('data-base')]=1});
  basket.forEach(function(l){b[l.sku]=1}); return Object.keys(b);
}
function load(){
  var sk=bases(); if(!sk.length) {loadedOk=true; return Promise.resolve()}
  return api({skus:sk.join(','),code:code}).then(function(d){
    if(!d||!d.ok) throw 0;
    cat={}; d.items.forEach(function(it){cat[it.sku]=it});
    meta={open:d.open,postage:d.postage,pickup:d.pickup,hold:d.hold||24,cats:d.cats||[]};
    if(code){codeOk=!!(d.code&&d.code.ok); codeMsg=codeOk?'Code '+code+' applied.':((d.code&&d.code.msg)||'')}
    loadedOk=true;
  }).catch(function(){loadedOk=false});
}
function itemsFor(base){return Object.keys(cat).map(function(k){return cat[k]}).filter(function(it){return it.base===base})}   // keeps the order of the rows in the Stock tab
/* ---- store page cards ---- */
function renderCards(){
  document.querySelectorAll('.shop-live[data-base]').forEach(function(el){
    var its=itemsFor(el.getAttribute('data-base'));
    if(!loadedOk){return}                       // keep the file's price text as the fallback
    if(!its.length){el.textContent='Enquire for price';el.className='shop-live out';return}
    var av=its.filter(function(i){return i.avail>0});
    if(!av.length){
      var bo=its.filter(isBO);
      if(!bo.length){el.textContent='Sold out';el.className='shop-live out';return}
      el.textContent='Back-order from '+money(Math.min.apply(null,bo.map(price)));el.className='shop-live';return}
    var ps=av.map(price), mn=Math.min.apply(null,ps), mx=Math.max.apply(null,ps);
    el.textContent=(mn<mx?'From ':'')+money(mn); el.className='shop-live';
  });
}
/* ---- item page ---- */
var cur=null;
function stockText(it){return isBO(it)?'Out of stock. Available on back-order, ships in about '+leadTxt(it)+'.':(it.avail<=0?'Sold out':(it.avail<=3?'Only '+it.avail+' left':'In stock'))}
function renderItem(){
  var root=$('shop-item'); if(!root||!window.BB_ITEM) return;
  if(window.BB_ITEM.soon!=null){var sd=String(window.BB_ITEM.soon||'').trim();$('shop-price').textContent='Coming soon'+(sd&&!/^(yes|y|true|on)$/i.test(sd)?', expected '+sd:'');$('shop-stock').textContent='Message us if you would like to hear when it arrives.';$('shop-add').disabled=true;return}
  var its=itemsFor(root.getAttribute('data-base')), sel=$('shop-select'), P=$('shop-price'), add=$('shop-add');
  if(!loadedOk){P.textContent='Prices are not available right now. Please message us.';add.disabled=true;return}
  if(!its.length){P.textContent='Not available online right now. Message us to enquire.';$('shop-stock').textContent='';add.disabled=true;return}
  var prev=cur||(its.filter(function(i){return i.avail>0})[0]||its.filter(sellable)[0]||its[0]).sku;
  sel.innerHTML=its.map(function(it){return '<option value="'+esc(it.sku)+'"'+(!sellable(it)?' disabled':'')+'>'+esc(it.option||'Standard')+' - '+money(price(it))+(isBO(it)?' - back-order':(it.avail<=0?' - sold out':''))+'</option>'}).join('');
  $('shop-opt').hidden=its.length<2 && !its[0].option;
  sel.value=prev; cur=sel.value||prev; showOpt();
}
function showOpt(){
  var it=cat[cur]; if(!it) return;
  var shown=price(it), std=it.std;
  $('shop-price').innerHTML=money(shown)+(isBO(it)?'<span class="std">Back-order price (a one-off order from our supplier)</span>':(shown<std?'<span class="std">Standard price '+money(std)+'</span>':''));
  $('shop-stock').textContent=stockText(it);
  $('shop-sku').textContent='SKU: '+it.sku;
  var q=$('shop-qty'); q.max=Math.max(1,maxQ(it)); if(+q.value>maxQ(it))q.value=Math.max(1,maxQ(it));
  $('shop-add').disabled=!sellable(it)||!meta.open;
  if(!$('shop-add').getAttribute('data-t'))$('shop-add').setAttribute('data-t',$('shop-add').textContent);
  $('shop-add').textContent=isBO(it)?'Add back-order to basket':$('shop-add').getAttribute('data-t');
  if(!meta.open)$('shop-msg').textContent='Ordering is paused right now.';
  var I=window.BB_ITEM, imgs=(I.variants[it.sku]&&I.variants[it.sku].length)?I.variants[it.sku]:I.images;
  var all=(I.variants[it.sku]||[]).concat(I.images.filter(function(x){return (I.variants[it.sku]||[]).indexOf(x)<0}));
  if(imgs.length)$('shop-main').src=imgs[0];
  $('shop-thumbs').innerHTML=all.length>1?all.map(function(u,i){return '<img src="'+esc(u)+'" data-i="'+i+'" class="'+(u===$('shop-main').getAttribute('src')?'on':'')+'" alt="">'}).join(''):'';
}
function wireItem(){
  var sel=$('shop-select'); if(!sel) return;
  sel.addEventListener('change',function(){cur=sel.value;showOpt()});
  $('shop-thumbs').addEventListener('click',function(e){var t=e.target; if(t.tagName==='IMG'){$('shop-main').src=t.getAttribute('src');[].forEach.call($('shop-thumbs').children,function(c){c.classList.toggle('on',c===t)})}});
  $('shop-add').addEventListener('click',function(){
    var it=cat[cur]; if(!it) return; var q=Math.max(1,Math.floor(+$('shop-qty').value||1));
    var l=basket.filter(function(b){return b.sku===it.sku})[0]; var have=l?l.qty:0;
    if(have+q>maxQ(it)){$('shop-msg').textContent=isBO(it)?'Back-orders are limited to '+maxQ(it)+' per order.':'Only '+it.avail+' available.';return}
    if(l)l.qty+=q; else basket.push({sku:it.sku,qty:q});
    saveBasket(); $('shop-msg').textContent='Added to your basket.'; cartBtn();
  });
}
/* ---- basket / checkout ---- */
function totals(){
  var sub=0,save=0; basket.forEach(function(l){var it=cat[l.sku]; if(!it)return; sub+=price(it)*l.qty; if(!isBO(it))save+=(it.price-price(it))*l.qty});
  var post=(+meta.postage||0); return {sub:sub,save:save,post:post,total:sub+post};
}
function cartBtn(){
  var b=$('bb-cart-btn'), n=basket.reduce(function(a,l){return a+l.qty},0);
  if(!b){b=document.createElement('button');b.id='bb-cart-btn';b.type='button';document.body.appendChild(b);b.addEventListener('click',openCart)}
  b.hidden=n===0; b.textContent='Basket ('+n+')';
}
var done=null;
function openCart(){var c=$('bb-cart'); if(!c){c=document.createElement('div');c.id='bb-cart';document.body.appendChild(c);
  c.addEventListener('click',function(e){if(e.target===c)closeCart()})}
  c.classList.add('open'); load().then(function(){drawCart()}); drawCart()}
function closeCart(){var c=$('bb-cart'); if(c)c.classList.remove('open')}
function drawCart(){
  var c=$('bb-cart'); if(!c) return;
  if(done){c.innerHTML='<div class="panel"><button class="x" aria-label="Close" id="bb-x">&times;</button><h3>Thank you</h3><p>'+esc(done)+'</p><p><button class="btn" id="bb-done">Close</button></p></div>';
    $('bb-x').onclick=$('bb-done').onclick=function(){done=null;closeCart();location.reload()};return}
  var h='<div class="panel"><button class="x" aria-label="Close" id="bb-x">&times;</button><h3>Your basket</h3>';
  if(!basket.length) h+='<p class="note">Your basket is empty.</p>';
  basket.forEach(function(l,i){
    var it=cat[l.sku];
    if(!it){h+='<div class="bb-line"><div class="nm">'+esc(l.sku)+'</div><div class="pr">unavailable</div><div class="ctl"><button class="rm" data-rm="'+i+'">Remove</button></div></div>';return}
    h+='<div class="bb-line"><div><div class="nm">'+esc(it.name)+(it.option?' - '+esc(it.option):'')+'</div><div class="sk">SKU: '+esc(it.sku)+'</div>'+(isBO(it)?'<div class="sk"><b>Back-order</b>, ships in about '+esc(leadTxt(it))+'</div>':'')+'</div><div class="pr">'+money(price(it)*l.qty)+'</div>'
     +'<div class="ctl"><button data-m="'+i+'" aria-label="Less">&minus;</button><span>'+l.qty+'</span><button data-p="'+i+'" aria-label="More">+</button><button class="rm" data-rm="'+i+'">Remove</button>'+(l.qty>maxQ(it)?' <span class="err">'+(isBO(it)?'Back-orders are limited to '+maxQ(it):'Only '+it.avail+' left')+'</span>':'')+'</div></div>';
  });
  if(basket.length){
    var t=totals();
    h+='<div class="bb-code"><input type="text" id="bb-code" placeholder="Discount code" value="'+esc(code)+'" autocomplete="off"><button class="btn" id="bb-apply" type="button">'+(codeOk?'Remove':'Apply')+'</button></div>';
    h+='<div class="'+(codeOk?'ok':'err')+'" id="bb-codemsg">'+esc(codeMsg)+'</div>';
    var anyBO=basket.some(function(l){var i=cat[l.sku];return i&&isBO(i)});
    if(anyBO)h+='<div class="note" style="margin:8px 0">Your basket has back-ordered items. We order them from our supplier once you pay, and send everything together when they arrive.'+(codeOk?' Discount codes do not apply to back-order items.':'')+'</div>';
    h+='<div class="bb-tot"><span>Items</span><span>'+money(t.sub)+'</span></div>';
    if(codeOk&&t.save>0.004)h+='<div class="bb-tot save"><span>Code '+esc(code)+' saves you</span><span>&minus;'+money(t.save)+'</span></div>';
    h+='<div class="bb-tot"><span>Postage</span><span>'+money(t.post)+'</span></div>';
    h+='<div class="bb-tot big"><span>Total</span><span>'+money(t.total)+'</span></div>';
    h+='<h3 style="margin-top:22px">Your details</h3>';
    h+='<input type="text" id="bb-name" placeholder="Full name" autocomplete="name"><input type="email" id="bb-email" placeholder="Email" autocomplete="email"><input type="tel" id="bb-phone" placeholder="Phone (optional)" autocomplete="tel">';
    h+='<textarea id="bb-addr" rows="3" placeholder="Delivery address" autocomplete="street-address"></textarea>';
    h+='<label class="chk"><input type="checkbox" id="bb-keep"><span>Keep my details for next time</span></label>';
    h+='<label class="chk"><input type="checkbox" id="bb-news"><span>Email me news and offers</span></label>';
    h+='<div class="hp"><label>Website<input type="text" id="bb-web" tabindex="-1" autocomplete="off"></label></div>';
    h+='<p class="note">We email your invoice with PayID and bank transfer details. Please pay within '+(meta.hold||24)+' hours or the order is released. Orders keep your name and address so we can post them. See our <a href="terms.html#privacy">Terms and privacy</a>.</p>';
    h+='<div class="err" id="bb-err"></div><button class="btn primary" id="bb-send" type="button"'+((!loadedOk||!meta.open)?' disabled':'')+'>Place order</button>';
    if(!loadedOk)h+='<p class="err">Prices could not be loaded. Please try again, or message us.</p>';
    if(!meta.open)h+='<p class="err">Ordering is paused right now.</p>';
  }
  c.innerHTML=h+'</div>';
  restoreForm(); wireCart();
}
var form={name:'',email:'',phone:'',addr:'',keep:false,news:false};
function readForm(){['name','email','phone','addr'].forEach(function(k){var e=$('bb-'+(k==='addr'?'addr':k));if(e)form[k]=e.value});var a=$('bb-keep'),b=$('bb-news');if(a)form.keep=a.checked;if(b)form.news=b.checked}
function restoreForm(){['name','email','phone','addr'].forEach(function(k){var e=$('bb-'+k);if(e)e.value=form[k]});var a=$('bb-keep'),b=$('bb-news');if(a)a.checked=form.keep;if(b)b.checked=form.news}
function wireCart(){
  $('bb-x').onclick=closeCart;
  var c=$('bb-cart');
  c.querySelectorAll('[data-m]').forEach(function(b){b.onclick=function(){readForm();var l=basket[+b.getAttribute('data-m')];l.qty--;if(l.qty<1)basket.splice(+b.getAttribute('data-m'),1);saveBasket();cartBtn();drawCart()}});
  c.querySelectorAll('[data-p]').forEach(function(b){b.onclick=function(){readForm();var l=basket[+b.getAttribute('data-p')],it=cat[l.sku];if(it&&l.qty<maxQ(it))l.qty++;saveBasket();cartBtn();drawCart()}});
  c.querySelectorAll('[data-rm]').forEach(function(b){b.onclick=function(){readForm();basket.splice(+b.getAttribute('data-rm'),1);saveBasket();cartBtn();drawCart()}});
  var ap=$('bb-apply'); if(!ap) return;
  ap.onclick=function(){readForm();
    if(codeOk){code='';codeOk=false;codeMsg='';s('bb_code',null);load().then(function(){renderAll();drawCart()});return}
    var v=($('bb-code').value||'').trim(); if(!v)return; code=v; s('bb_code',{c:v,t:Date.now()}); codeMsg='Checking...';
    load().then(function(){renderAll();drawCart()});
  };
  $('bb-send').onclick=send;
}
function send(){
  readForm(); var err=$('bb-err'); err.textContent='';
  if(!form.name.trim()||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())){err.textContent='Please enter your name and a valid email.';return}
  if(!form.addr.trim()){err.textContent='Please enter a delivery address.';return}
  var t=totals(), btn=$('bb-send'); btn.disabled=true; btn.textContent='Sending...';
  var body={items:basket.map(function(l){return{sku:l.sku,qty:l.qty}}),name:form.name,email:form.email,phone:form.phone,address:form.addr,pickup:false,
    code:codeOk?code:'',keep:form.keep,newsletter:form.news,website:($('bb-web')||{}).value||'',clientTotal:Math.round(t.total*100)/100,bid:bid};
  fetch(C.api,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body)}).then(function(r){return r.json()}).then(function(d){
    if(d&&d.ok){basket=[];saveBasket();cartBtn();
      done='Order '+d.ref+' received. '+(d.status==='invoiced'?'Your invoice is on its way to your email now (check junk mail).':'We are just checking your order and will email your invoice shortly.');drawCart();return}
    btn.disabled=false;btn.textContent='Place order';
    err.textContent=(d&&d.error)||'Something went wrong. Please try again.';
    if(d&&d.changed)load().then(function(){renderAll();drawCart();var e2=$('bb-err');if(e2)e2.textContent=d.error});
  }).catch(function(){btn.disabled=false;btn.textContent='Place order';err.textContent='Could not reach the store. Please try again, or message us.'});
}
function renderAll(){renderCards();renderItem();cartBtn();renderShop()}
/* ---- store page: gallery-style shop ---- */
var SG=null, SYN={};
(C.syn||[]).forEach(function(g){var w=g.map(norm).filter(Boolean);w.forEach(function(a){SYN[a]=(SYN[a]||[]).concat(w)})});
function norm(t){return String(t||'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim()}
function lev(a,b,m){
  if(Math.abs(a.length-b.length)>m) return m+1;
  var p=[],i,j; for(j=0;j<=b.length;j++)p[j]=j;
  for(i=1;i<=a.length;i++){var c=[i],lo=i; for(j=1;j<=b.length;j++){c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a.charAt(i-1)===b.charAt(j-1)?0:1)); if(c[j]<lo)lo=c[j]} if(lo>m)return m+1; p=c}
  return p[b.length];
}
function maxd(a){return a.length>=8?2:(a.length>=4?1:0)}
function tokHit(tok,P){          // 1 exact, 2 close spelling / synonym, 0 none
  var alts=[tok].concat(SYN[tok]||[]), k, i, a, m, w;
  for(k=0;k<alts.length;k++){a=alts[k]; if(P.hay.indexOf(a)>=0) return k?2:1;}
  for(k=0;k<alts.length;k++){a=alts[k]; m=maxd(a); if(!m) continue;
    for(i=0;i<P.words.length;i++){w=P.words[i]; if(lev(a,w,m)<=m) return 2; if(w.length>a.length&&lev(a,w.slice(0,a.length),m)<=m) return 2}}
  return 0;
}
function didYouMean(q){
  var toks=norm(q).split(' ').filter(Boolean), out=[], changed=false;
  toks.forEach(function(t){
    if(SG.vocab[t]){out.push(t);return}
    var best='',bd=9,m=t.length>=5?2:1;
    Object.keys(SG.vocab).forEach(function(v){var d=lev(t,v,m); if(d<bd){bd=d;best=v}});
    if(best&&bd<=m){out.push(best);changed=true}else out.push(t);
  });
  return changed?out.join(' '):'';
}
function pinfo(P){
  if(P.soon!==null) return {k:'soon'};
  if(!loadedOk) return {k:'fb'};
  var its=itemsFor(P.base); if(!its.length) return {k:'enq'};
  var av=its.filter(function(i){return i.avail>0}), ps;
  if(!av.length){
    var bo=its.filter(isBO);
    if(!bo.length) return {k:'out',price:Math.min.apply(null,its.map(price))};
    ps=bo.map(price); return {k:'bo',price:Math.min.apply(null,ps),from:Math.min.apply(null,ps)<Math.max.apply(null,ps)};
  }
  ps=av.map(price); var mn=Math.min.apply(null,ps), mx=Math.max.apply(null,ps), pct=0;
  av.forEach(function(i){var p=price(i); if(i.std>0&&p<i.std-0.004) pct=Math.max(pct,Math.round((1-p/i.std)*100))});
  return {k:pct>0?'sale':'in',price:mn,from:mn<mx,pct:pct,one:(its.length===1?av[0]:null)};
}
function prLine(txt,dim){return '<div class="sg-pr'+(dim?' dim':'')+'"><b>'+txt+'</b> plus postage $$</div>'}
function cardHtml(P){
  var f=pinfo(P), tag='', pr='', add='';
  if(f.k==='soon'){var d=(P.soon||'').trim(); tag='<span class="sg-t soon">Coming soon</span>'; pr='<div class="sg-line">'+(d&&!/^(yes|y|true|on)$/i.test(d)?'Expected '+esc(d):'Coming soon')+'</div>'}
  else if(f.k==='bo'){tag='<span class="sg-t bo">Back-order</span>'; pr=prLine((f.from?'From ':'')+money(f.price))}
  else if(f.k==='out'){tag='<span class="sg-t out">Sold out</span>'; pr=prLine(money(f.price),1)}
  else if(f.k==='sale'||f.k==='in'){
    if(f.k==='sale') tag='<span class="sg-t sale">'+f.pct+'% off</span>';
    pr=prLine((f.from?'From ':'')+money(f.price));
    add=f.one?'<button type="button" class="sg-add" data-add="'+esc(f.one.sku)+'">Add to basket</button>':'<a class="sg-add" href="'+esc(P.href)+'">Choose options</a>';
  }
  else if(f.k==='enq') pr='<div class="sg-pr"><b>Enquire for price</b></div>';
  else if(P.fb) pr='<div class="sg-pr"><b>'+esc(P.fb)+'</b></div>';
  return '<div class="sg-card"><div class="sg-imgw"><a href="'+esc(P.href)+'" tabindex="-1" aria-hidden="true"><img src="'+esc(P.img)+'" alt="" loading="lazy"></a>'+tag+add+'</div>'
    +'<a class="sg-name" href="'+esc(P.href)+'">'+esc(P.title)+'</a>'+pr+'</div>';
}
function pcats(P){var its=loadedOk?itemsFor(P.base):[], o=[]; its.forEach(function(x){[x.cat,x.cat2].forEach(function(c){if(c&&o.indexOf(c)<0)o.push(c)})}); return o}
function drawTabs(){
  var have={}, i; SG.P.forEach(function(p){var cs=pcats(p); p.hay=norm(p.hay0+' '+cs.join(' ')); p.words=p.hay.split(' '); cs.forEach(function(c){have[c]=1}); p.words.forEach(function(w){if(w.length>=3)SG.vocab[w]=1})});
  var order=(meta.cats||[]).filter(function(c){return have[c]}); Object.keys(have).forEach(function(c){if(order.indexOf(c)<0)order.push(c)});
  var key=order.join('|'); if(SG.S.tab!=='all'&&order.indexOf(SG.S.tab)<0) SG.S.tab='all';
  SG.tabs=order.map(function(c){return {id:c,name:c,sub:''}});
  var nav=$('sg-tabs'); if(!nav) return;
  if(SG.tabKey!==key){SG.tabKey=key;
    nav.innerHTML='<button type="button" class="btn pv-jump" data-tab="all" aria-pressed="true">All</button>'+order.map(function(c){return '<button type="button" class="btn pv-jump" data-tab="'+esc(c)+'" aria-pressed="false">'+esc(c)+'</button>'}).join('')}
  nav.hidden=!order.length;
}
function sgMatch(P){
  var S=SG.S;
  if(S.tab!=='all'&&pcats(P).indexOf(S.tab)<0) return false;
  var f=pinfo(P);
  if(S.stock&&f.k!=='in'&&f.k!=='sale') return false;
  if(S.sale&&f.k!=='sale') return false;
  if(S.bo&&f.k!=='bo') return false;
  var bs=Object.keys(S.brands).filter(function(b){return S.brands[b]});
  if(bs.length&&bs.indexOf(P.brand)<0) return false;
  if(S.q){var toks=norm(S.q).split(' ').filter(Boolean); P._x=1;
    for(var i=0;i<toks.length;i++){var h=tokHit(toks[i],P); if(!h) return false; if(h===2) P._x=0}}
  return true;
}
function sgList(){
  var S=SG.S, L=SG.P.filter(sgMatch);
  var key={pop:function(a,b){return a.order-b.order},az:function(a,b){return a.title.localeCompare(b.title)},
    lo:function(a,b){return (pinfo(a).price||1e9)-(pinfo(b).price||1e9)},hi:function(a,b){return (pinfo(b).price||-1)-(pinfo(a).price||-1)}}[S.sort];
  return L.sort(key);
}
function renderShop(){
  if(!SG) return;
  drawTabs();
  var S=SG.S, L=sgList(), note='', i;
  var t=SG.tabs.filter(function(x){return x.id===S.tab})[0];
  SG.bt.textContent=t?t.name:'Store'; SG.bs.textContent=t?'':SG.sub;
  [].forEach.call(SG.head.querySelectorAll('.pv-jump'),function(b){b.setAttribute('aria-pressed',b.getAttribute('data-tab')===S.tab?'true':'false')});
  SG.wrap.classList.toggle('sg-list',S.view==='list');
  SG.head.querySelector('[data-view=grid]').classList.toggle('on',S.view!=='list');
  SG.head.querySelector('[data-view=list]').classList.toggle('on',S.view==='list');
  if(S.q){
    var sug=didYouMean(S.q);
    if(!L.length) note='';
    else if(sug&&!L.some(function(p){return p._x})) note='Showing results for <b>'+esc(sug)+'</b> &middot; '+L.length+' item'+(L.length===1?'':'s');
    else note=L.length+' item'+(L.length===1?'':'s');
  } else note='Showing '+Math.min(L.length,S.shown)+' of '+L.length;
  if(!L.length){
    var s2=S.q?didYouMean(S.q):'';
    SG.grid.innerHTML='';
    SG.note.innerHTML='';
    SG.empty.hidden=false;
    SG.empty.innerHTML='<div class="sg-empty"><b>No results'+(S.q?' for &quot;'+esc(S.q)+'&quot;':'')+'</b>'+(s2?'<div style="margin-top:8px">Did you mean <button type="button" data-q="'+esc(s2)+'">'+esc(s2)+'</button>?</div>':'')
      +'<div class="row">'+SG.tabs.map(function(x){return '<button type="button" class="btn small" data-tab="'+x.id+'">'+esc(x.name)+'</button>'}).join('')+'</div><p style="margin-top:16px;color:var(--text-dim);font-size:14px">Cannot find it? Message us and we will look for you.</p></div>';
    return;
  }
  SG.empty.hidden=true; SG.note.innerHTML=note;
  SG.list=L; SG.grid.innerHTML=L.slice(0,S.shown).map(cardHtml).join('');
}
function sgMore(){var S=SG.S; if(!SG.list||S.shown>=SG.list.length) return; S.shown+=12;
  SG.grid.insertAdjacentHTML('beforeend',SG.list.slice(S.shown-12,S.shown).map(cardHtml).join(''));
  if(!SG.S.q) SG.note.innerHTML='Showing '+Math.min(SG.list.length,S.shown)+' of '+SG.list.length}
function addFromGrid(btn){
  var it=cat[btn.getAttribute('data-add')]; if(!it) return;
  var l=basket.filter(function(b){return b.sku===it.sku})[0], have=l?l.qty:0;
  if(have+1>maxQ(it)){btn.textContent='Only '+maxQ(it)+' available';return}
  if(l)l.qty++; else basket.push({sku:it.sku,qty:1});
  saveBasket(); cartBtn(); btn.textContent='Added';
  setTimeout(function(){btn.textContent='Add to basket'},1400);
}
function buildStore(){
  var secs=[['spare-deals','Spare Deals'],['used-blasters','Used Blasters']], P=[], tabs=[], n=0, brands={};   // sections only say which cards to pick up; the tabs come from the sheet's Category column
  secs.forEach(function(s){
    var sec=$(s[0]); if(!sec) return; var cs=sec.querySelectorAll('.shop-card'); if(!cs.length) return;
    [].forEach.call(cs,function(c){
      var a=c.querySelector('a[href]'), im=c.querySelector('img'), h=c.querySelector('h3'), d=c.querySelector('.card-body p'), lv=c.querySelector('.shop-live');
      if(!a||!lv) return;
      var o={base:lv.getAttribute('data-base'),title:(h?h.textContent:'').trim(),desc:(d?d.textContent:'').trim(),href:a.getAttribute('href'),img:im?im.getAttribute('src'):'',
        kw:c.getAttribute('data-keywords')||'',brand:(c.getAttribute('data-brand')||'').trim(),sec:s[0],order:n++,soon:c.hasAttribute('data-soon')?c.getAttribute('data-soon'):null,fb:(lv.textContent||'').trim()};
      o.hay0=norm([o.title,o.desc,o.base,o.brand,o.kw].join(' ')); o.hay=o.hay0; o.words=o.hay.split(' ');
      if(o.brand) brands[o.brand]=1;
      P.push(o);
    });
  });
  if(!P.length) return;
  var vocab={}; P.forEach(function(p){p.words.forEach(function(w){if(w.length>=3)vocab[w]=1})}); Object.keys(SYN).forEach(function(w){vocab[w]=1});
  var old=document.querySelector('main>.page-banner')||document.querySelector('.page-banner'), oi=old?old.querySelector('img'):null;
  var sub=old?((old.querySelector('p')||{}).textContent||'').trim():'';
  var nv=document.querySelector('header.nav'); if(nv&&/sticky|fixed/.test(getComputedStyle(nv).position)) document.documentElement.style.setProperty('--pv-nav',nv.offsetHeight+'px');
  var chev='<svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M2 5l5 5 5-5"/></svg>';
  var jumps='<button type="button" class="btn pv-jump" data-tab="all" aria-pressed="true">All</button>';
  var bl=Object.keys(brands).sort().map(function(b){return '<label><input type="checkbox" data-brand="'+esc(b)+'">'+esc(b.replace(/(^|\s)\S/g,function(c){return c.toUpperCase()}))+'</label>'}).join('');
  var head=document.createElement('div'); head.className='pv-header sg-head';
  head.innerHTML='<div class="pv-inner pv-header-inner"><div class="pv-main"><div class="pv-title"><h1>Store</h1><p>Spare deals, used blasters and more.</p></div>'
    +'<nav class="pv-jumps" id="sg-tabs" aria-label="Store categories">'+jumps+'</nav>'
    +'<div class="pv-controls"><button type="button" class="btn pv-fbtn" id="sg-fb" aria-expanded="false">Filter</button>'
    +'<button type="button" class="btn pv-fbtn on" data-view="grid" aria-label="Grid view">Grid</button><button type="button" class="btn pv-fbtn" data-view="list" aria-label="List view">List</button>'
    +'<input type="search" class="sg-q" id="sg-q" placeholder="Search the store" aria-label="Search the store" autocomplete="off">'
    +'<select class="sg-sort" id="sg-sort" aria-label="Sort by"><option value="pop">Sort: Popular</option><option value="lo">Price: low to high</option><option value="hi">Price: high to low</option><option value="az">A to Z</option></select></div></div></div>'
    +'<div class="sg-panel" id="sg-panel" hidden><div class="in"><b>Show</b><label><input type="checkbox" id="sg-stock">In stock only</label><label><input type="checkbox" id="sg-sale">On sale</label><label><input type="checkbox" id="sg-bo">Back-order</label>'
    +(bl?'<b>Brand</b>'+bl:'')+'<button type="button" class="btn small" id="sg-clear">Clear</button></div></div>';
  var banner=document.createElement('div'); banner.className='page-banner pv-banner';
  banner.innerHTML=(oi?'<img src="'+esc(oi.getAttribute('src'))+'" alt="'+esc(oi.getAttribute('alt')||'')+'">':'')+'<div class="page-banner-content"><h2 id="sg-bt">Store</h2><p id="sg-bs"></p></div>';
  var wrap=document.createElement('div'); wrap.className='wrap sg-wrap'; wrap.id='shop-app'; wrap.setAttribute('data-shop','');
  wrap.innerHTML='<div class="sg-note" id="sg-note" aria-live="polite"></div><div class="sg-grid" id="sg-grid"></div><div id="sg-empty" hidden></div><div class="sg-more" id="sg-more"></div>';
  var at=old||document.querySelector('main>section'); if(!at) return;
  at.parentNode.insertBefore(head,at); at.parentNode.insertBefore(banner,at); at.parentNode.insertBefore(wrap,at);
  document.documentElement.classList.add('shop-ui');
  SG={P:P,tabs:[],tabKey:null,vocab:vocab,sub:sub,head:head,wrap:wrap,grid:$('sg-grid'),note:$('sg-note'),empty:$('sg-empty'),bt:$('sg-bt'),bs:$('sg-bs'),list:[],
    S:{tab:'all',q:'',sort:'pop',view:'grid',stock:false,sale:false,bo:false,brands:{},shown:24}};
  function again(){SG.S.shown=24;renderShop()}
  head.addEventListener('click',function(e){
    var b=e.target.closest('button'); if(!b) return;
    if(b.hasAttribute('data-tab')){SG.S.tab=b.getAttribute('data-tab');again()}
    else if(b.hasAttribute('data-view')){SG.S.view=b.getAttribute('data-view');renderShop()}
    else if(b.id==='sg-fb'){var p=$('sg-panel');p.hidden=!p.hidden;b.setAttribute('aria-expanded',String(!p.hidden))}
    else if(b.id==='sg-clear'){SG.S.stock=SG.S.sale=SG.S.bo=false;SG.S.brands={};[].forEach.call(head.querySelectorAll('#sg-panel input'),function(i){i.checked=false});again()}
  });
  $('sg-q').addEventListener('input',function(){SG.S.q=this.value.trim();again()});
  $('sg-sort').addEventListener('change',function(){SG.S.sort=this.value;again()});
  $('sg-stock').onchange=function(){SG.S.stock=this.checked;again()}; $('sg-sale').onchange=function(){SG.S.sale=this.checked;again()}; $('sg-bo').onchange=function(){SG.S.bo=this.checked;again()};
  [].forEach.call(head.querySelectorAll('[data-brand]'),function(i){i.onchange=function(){SG.S.brands[i.getAttribute('data-brand')]=i.checked;again()}});
  wrap.addEventListener('click',function(e){
    var b=e.target.closest('button'); if(!b) return;
    if(b.hasAttribute('data-add')) addFromGrid(b);
    else if(b.hasAttribute('data-q')){SG.S.q=b.getAttribute('data-q');$('sg-q').value=SG.S.q;again()}
    else if(b.hasAttribute('data-tab')){SG.S.tab=b.getAttribute('data-tab');SG.S.q='';$('sg-q').value='';again()}
  });
  if('IntersectionObserver' in window) new IntersectionObserver(function(es){if(es[0].isIntersecting)sgMore()},{rootMargin:'600px'}).observe($('sg-more'));
  renderShop();
}
/* ---- start ---- */
code=savedCode(); if(code)codeMsg='Checking...';
wireItem(); cartBtn(); buildStore();
load().then(function(){renderAll()});
})();
