"""Online store (version 1).

Reads User Input/store/store.txt. If the file is missing or Enabled is off, the site is built exactly as before.
When on, it:
  - writes shop.css and shop.js at the site root
  - writes one item page per product that has a SKU: shop/<sku>.html (option dropdown, SKU label, option photos)
  - adds the basket / checkout (shop.js) and the ?code= capture to every page
Prices, stock and orders live in the Google Sheet behind the Apps Script web app named in store.txt.
"""
import html
import json
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "User Input", "store")
KEYS = ("Enabled", "Script URL", "Code Days")


def load():
    """Returns {'api': url, 'code_days': n} or None when the store is switched off / not set up."""
    path = os.path.join(ROOT, "store.txt")
    if not os.path.exists(path):
        return None
    f = {}
    with open(path, "r", encoding="utf-8") as fh:
        for raw in fh:
            m = re.match(r"^(" + "|".join(re.escape(k) for k in KEYS) + r"):\s*(.*)$", raw.strip())
            if m:
                f[m.group(1)] = m.group(2).strip()
    if f.get("Enabled", "no").lower() not in ("yes", "y", "true", "on", "1"):
        return None
    api = f.get("Script URL", "")
    if not re.match(r"^https://script\.google(usercontent)?\.com/", api):
        print("WARNING: User Input/store/store.txt: Script URL must be the https://script.google.com/... web app address. Store left off.")
        return None
    try:
        days = max(1, int(float(f.get("Code Days", "30"))))
    except ValueError:
        days = 30
    return {"api": api, "code_days": days}


def head_html(shop):
    return '\n<link rel="stylesheet" href="shop.css">' if shop else ""


def body_html(shop):
    """Config + script, added before </body> on every page."""
    if not shop:
        return ""
    cfg = json.dumps({"api": shop["api"], "codeDays": shop["code_days"]}).replace("</", "<\\/")
    return f'\n<script>window.BB_SHOP={cfg};</script>\n<script src="shop.js" defer></script>'


def item_slug(product):
    return product["sku"].lower()


def patch_store_body(body, shop):
    """Replaces the 'under construction' notice on the Store page with the shop intro (only when the store is on)."""
    if not shop:
        return body
    new = ('<div class="shop-intro" data-shop>'
           '<span class="kicker">Online store</span>'
           '<h3>Order online</h3>'
           '<p>Tap an item to choose options and add it to your basket. We email your invoice with PayID and bank transfer details. '
           'Prices and stock update live.</p></div>')
    out, n = re.subn(r'<div class="promo-banner construction-banner">.*?</div>\s*</div>', new, body, count=1, flags=re.S)
    return out if n else body


def _jpath(prefix, section, raw_name, filename, img_src):
    return prefix + img_src(section, raw_name, filename)


def item_page_body(p, img_src):
    pre = "../"
    gen = [_jpath(pre, p["section"], p["raw_name"], f, img_src) for f in p["images"]]
    var = {sku: [_jpath(pre, p["section"], p["raw_name"], f, img_src) for f in files]
           for sku, files in p.get("variant_images", {}).items()}
    data = {"base": p["sku"], "title": p["title"], "images": gen, "variants": var}
    dj = json.dumps(data).replace("</", "<\\/")
    first = gen[0] if gen else ""
    thumbs = ""
    return f'''<section class="page-banner detail-banner">
  <div class="page-banner-content">
    <span class="kicker">Store</span>
    <h1>{html.escape(p["title"])}</h1>
  </div>
</section>
<section class="detail-section">
  <div class="wrap shop-item" id="shop-item" data-shop data-base="{html.escape(p["sku"])}">
    <div class="shop-gallery">
      <img id="shop-main" src="{html.escape(first, quote=True)}" alt="{html.escape(p["title"], quote=True)}">
      <div class="shop-thumbs" id="shop-thumbs">{thumbs}</div>
      <div class="shop-sku" id="shop-sku">SKU: {html.escape(p["sku"])}</div>
    </div>
    <div class="shop-buy">
      <p class="shop-desc">{p["description"]}</p>
      <div class="shop-opt" id="shop-opt" hidden>
        <label for="shop-select">Option</label>
        <select id="shop-select"></select>
      </div>
      <div class="shop-price" id="shop-price">Checking price&hellip;</div>
      <div class="shop-stock" id="shop-stock"></div>
      <div class="shop-qtyrow">
        <label for="shop-qty">Qty</label>
        <input id="shop-qty" type="number" min="1" value="1" inputmode="numeric">
        <button class="btn primary" id="shop-add" type="button" disabled>Add to basket</button>
      </div>
      <div class="shop-msg" id="shop-msg" aria-live="polite"></div>
      <noscript><p>Please turn on JavaScript to order, or message us.</p></noscript>
      <p style="margin-top:22px;"><a href="store.html" class="btn">&larr; Back to Store</a></p>
    </div>
  </div>
</section>
<script>window.BB_ITEM={dj};</script>'''


def write_item_pages(output_dir, page_fn, products, shop, img_src):
    """products: {section: [product,...]}. Returns number of pages written. Removes stale ones."""
    shop_dir = os.path.join(output_dir, "shop")
    if not shop:
        if os.path.isdir(shop_dir):
            for f in os.listdir(shop_dir):
                if f.endswith(".html"):
                    os.remove(os.path.join(shop_dir, f))
        return 0
    os.makedirs(shop_dir, exist_ok=True)
    keep = set()
    n = 0
    for section, items in products.items():
        for p in items:
            if not p.get("sku"):
                continue
            fname = item_slug(p) + ".html"
            keep.add(fname)
            body = item_page_body(p, img_src)
            page = page_fn(f"{p['title']} — Bitchin' Blasters", p["description"][:150], "store", body)
            from render_dynamic import _fix_relative_paths
            page = _fix_relative_paths(page)
            with open(os.path.join(shop_dir, fname), "w", encoding="utf-8") as f:
                f.write(page)
            n += 1
    for f in os.listdir(shop_dir):
        if f.endswith(".html") and f not in keep:
            os.remove(os.path.join(shop_dir, f))
    return n


def write_assets(output_dir, shop):
    """shop.css / shop.js at the site root. Removed again if the store is switched off."""
    for name, text in (("shop.css", CSS), ("shop.js", JS)):
        path = os.path.join(output_dir, name)
        if shop:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
        elif os.path.exists(path):
            os.remove(path)


CSS = r"""
.shop-intro{padding:18px 20px;border:1px solid var(--line);border-radius:12px;background:var(--panel);margin-bottom:8px}
.shop-intro h3{margin:4px 0 6px}.shop-intro p{margin:0;color:var(--text-dim)}
.shop-live{margin:6px 0 10px;font-weight:700;color:var(--lime)}
.shop-live.out{color:var(--text-dim)}
.shop-card .card-body .btn{margin-top:4px}
.shop-item{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:32px;align-items:start}
.shop-gallery img#shop-main{width:100%;border-radius:12px;border:1px solid var(--line);background:#000;display:block}
.shop-thumbs{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.shop-thumbs img{width:64px;height:64px;object-fit:cover;border-radius:8px;border:2px solid var(--line);cursor:pointer;opacity:.8}
.shop-thumbs img.on{border-color:var(--lime);opacity:1}
.shop-sku{margin-top:10px;font-size:13px;color:var(--text-dim);letter-spacing:.04em}
.shop-buy label{display:block;font-size:13px;color:var(--text-dim);margin:14px 0 6px}
.shop-buy select,.shop-buy input[type=number]{background:var(--ink);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:11px 12px;font-size:16px}
.shop-buy select{width:100%}
.shop-price{font-size:28px;font-weight:800;margin-top:14px}
.shop-price .std{display:block;font-size:13px;font-weight:400;color:var(--text-dim)}
.shop-stock{margin-top:4px;color:var(--text-dim)}
.shop-qtyrow{display:flex;gap:12px;align-items:flex-end;margin-top:6px}
.shop-qtyrow label{margin:0 0 6px}.shop-qtyrow input{width:84px}
.shop-msg{min-height:22px;margin-top:10px;color:var(--lime)}
@media(max-width:760px){.shop-item{grid-template-columns:1fr}}
#bb-cart-btn{position:fixed;right:16px;bottom:16px;z-index:60;background:var(--lime);color:#071100;border:0;border-radius:999px;padding:13px 20px;font-weight:800;font-size:16px;box-shadow:0 6px 20px rgba(0,0,0,.5);cursor:pointer}
#bb-cart-btn[hidden]{display:none}
#bb-cart{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.65);display:none}
#bb-cart.open{display:block}
#bb-cart .panel{position:absolute;right:0;top:0;bottom:0;width:min(480px,100%);background:var(--panel);border-left:1px solid var(--line);overflow:auto;padding:18px 18px 40px}
#bb-cart,#bb-cart *{box-sizing:border-box}
#bb-cart h3{margin:0 0 12px}
#bb-cart .x{float:right;background:none;border:0;color:var(--text);font-size:26px;cursor:pointer}
.bb-line{display:grid;grid-template-columns:1fr auto;gap:4px 10px;padding:10px 0;border-bottom:1px solid var(--line-soft)}
.bb-line .nm{font-weight:600}.bb-line .sk{font-size:12px;color:var(--text-dim)}
.bb-line .pr{text-align:right;font-weight:700}
.bb-line .ctl{grid-column:1/-1;display:flex;gap:8px;align-items:center}
.bb-line button{background:var(--ink);color:var(--text);border:1px solid var(--line);border-radius:8px;width:34px;height:34px;font-size:18px;cursor:pointer}
.bb-line button.rm{width:auto;padding:0 10px;font-size:13px}
.bb-tot{display:flex;justify-content:space-between;padding:5px 0;color:var(--text-dim)}
.bb-tot.big{color:var(--text);font-weight:800;font-size:18px;border-top:1px solid var(--line);margin-top:6px;padding-top:10px}
.bb-tot.save{color:var(--lime)}
.bb-code{display:flex;gap:8px;margin:14px 0 4px}
.bb-code input{flex:1}
#bb-cart input[type=text],#bb-cart input[type=email],#bb-cart input[type=tel],#bb-cart textarea{width:100%;box-sizing:border-box;background:var(--ink);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:11px 12px;font-size:16px;margin:4px 0 10px}
#bb-cart label.chk{display:flex;gap:10px;align-items:flex-start;margin:8px 0;font-size:14px;color:var(--text)}
#bb-cart label.chk input{margin-top:3px;width:18px;height:18px}
#bb-cart .note{font-size:13px;color:var(--text-dim)}
#bb-cart .err{color:#ff8a80;margin:8px 0}
#bb-cart .ok{color:var(--lime);margin:6px 0}
#bb-cart .hp{position:absolute;left:-9999px;opacity:0;height:0;overflow:hidden}
#bb-cart .btn[disabled]{opacity:.5;cursor:not-allowed}
"""

JS = r"""(function(){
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
var cat={}, meta={open:true,postage:15,pickup:''}, code='', codeOk=false, codeMsg='', pickup=false, loadedOk=false;
var basket=g('bb_basket')||[];
function saveBasket(){s('bb_basket',basket)}
function price(it){return (codeOk&&it.codePrice!=null)?it.codePrice:it.price}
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
    meta={open:d.open,postage:d.postage,pickup:d.pickup};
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
    if(!av.length){el.textContent='Sold out';el.className='shop-live out';return}
    var ps=av.map(price), mn=Math.min.apply(null,ps), mx=Math.max.apply(null,ps);
    el.textContent=(mn<mx?'From ':'')+money(mn); el.className='shop-live';
  });
}
/* ---- item page ---- */
var cur=null;
function stockText(it){return it.avail<=0?'Sold out':(it.avail<=3?'Only '+it.avail+' left':'In stock')}
function renderItem(){
  var root=$('shop-item'); if(!root||!window.BB_ITEM) return;
  var its=itemsFor(root.getAttribute('data-base')), sel=$('shop-select'), P=$('shop-price'), add=$('shop-add');
  if(!loadedOk){P.textContent='Prices are not available right now. Please message us.';add.disabled=true;return}
  if(!its.length){P.textContent='Not available online right now. Message us to enquire.';$('shop-stock').textContent='';add.disabled=true;return}
  var prev=cur||(its.filter(function(i){return i.avail>0})[0]||its[0]).sku;
  sel.innerHTML=its.map(function(it){return '<option value="'+esc(it.sku)+'"'+(it.avail<=0?' disabled':'')+'>'+esc(it.option||'Standard')+' - '+money(price(it))+(it.avail<=0?' - sold out':'')+'</option>'}).join('');
  $('shop-opt').hidden=its.length<2 && !its[0].option;
  sel.value=prev; cur=sel.value||prev; showOpt();
}
function showOpt(){
  var it=cat[cur]; if(!it) return;
  var shown=price(it), std=it.std;
  $('shop-price').innerHTML=money(shown)+(shown<std?'<span class="std">Standard price '+money(std)+'</span>':'');
  $('shop-stock').textContent=stockText(it);
  $('shop-sku').textContent='SKU: '+it.sku;
  var q=$('shop-qty'); q.max=Math.max(1,it.avail); if(+q.value>it.avail)q.value=Math.max(1,it.avail);
  $('shop-add').disabled=it.avail<=0||!meta.open;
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
    if(have+q>it.avail){$('shop-msg').textContent='Only '+it.avail+' available.';return}
    if(l)l.qty+=q; else basket.push({sku:it.sku,qty:q});
    saveBasket(); $('shop-msg').textContent='Added to your basket.'; cartBtn();
  });
}
/* ---- basket / checkout ---- */
function totals(){
  var sub=0,save=0; basket.forEach(function(l){var it=cat[l.sku]; if(!it)return; sub+=price(it)*l.qty; save+=(it.price-price(it))*l.qty});
  var post=pickup?0:(+meta.postage||0); return {sub:sub,save:save,post:post,total:sub+post};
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
    h+='<div class="bb-line"><div><div class="nm">'+esc(it.name)+(it.option?' - '+esc(it.option):'')+'</div><div class="sk">SKU: '+esc(it.sku)+'</div></div><div class="pr">'+money(price(it)*l.qty)+'</div>'
     +'<div class="ctl"><button data-m="'+i+'" aria-label="Less">&minus;</button><span>'+l.qty+'</span><button data-p="'+i+'" aria-label="More">+</button><button class="rm" data-rm="'+i+'">Remove</button>'+(l.qty>it.avail?' <span class="err">Only '+it.avail+' left</span>':'')+'</div></div>';
  });
  if(basket.length){
    var t=totals();
    h+='<div class="bb-code"><input type="text" id="bb-code" placeholder="Discount code" value="'+esc(code)+'" autocomplete="off"><button class="btn" id="bb-apply" type="button">'+(codeOk?'Remove':'Apply')+'</button></div>';
    h+='<div class="'+(codeOk?'ok':'err')+'" id="bb-codemsg">'+esc(codeMsg)+'</div>';
    h+='<div class="bb-tot"><span>Items</span><span>'+money(t.sub)+'</span></div>';
    if(codeOk&&t.save>0.004)h+='<div class="bb-tot save"><span>Code '+esc(code)+' saves you</span><span>&minus;'+money(t.save)+'</span></div>';
    h+='<div class="bb-tot"><span>Postage'+(pickup?' (pickup)':'')+'</span><span>'+money(t.post)+'</span></div>';
    h+='<div class="bb-tot big"><span>Total</span><span>'+money(t.total)+'</span></div>';
    h+='<h3 style="margin-top:22px">Your details</h3>';
    h+='<input type="text" id="bb-name" placeholder="Full name" autocomplete="name"><input type="email" id="bb-email" placeholder="Email" autocomplete="email"><input type="tel" id="bb-phone" placeholder="Phone (optional)" autocomplete="tel">';
    h+='<label class="chk"><input type="checkbox" id="bb-pick"'+(pickup?' checked':'')+'><span>I will pick up'+(meta.pickup?' ('+esc(meta.pickup)+')':'')+'. No postage.</span></label>';
    h+='<textarea id="bb-addr" rows="3" placeholder="Delivery address"'+(pickup?' style="display:none"':'')+' autocomplete="street-address"></textarea>';
    h+='<label class="chk"><input type="checkbox" id="bb-keep"><span>Keep my details for next time</span></label>';
    h+='<label class="chk"><input type="checkbox" id="bb-news"><span>Email me news and offers</span></label>';
    h+='<div class="hp"><label>Website<input type="text" id="bb-web" tabindex="-1" autocomplete="off"></label></div>';
    h+='<p class="note">We email your invoice with PayID and bank transfer details. Your items are held for 48 hours. Orders keep your name and address so we can post them. See our <a href="terms.html#privacy">Terms and privacy</a>.</p>';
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
  c.querySelectorAll('[data-p]').forEach(function(b){b.onclick=function(){readForm();var l=basket[+b.getAttribute('data-p')],it=cat[l.sku];if(it&&l.qty<it.avail)l.qty++;saveBasket();cartBtn();drawCart()}});
  c.querySelectorAll('[data-rm]').forEach(function(b){b.onclick=function(){readForm();basket.splice(+b.getAttribute('data-rm'),1);saveBasket();cartBtn();drawCart()}});
  var ap=$('bb-apply'); if(!ap) return;
  ap.onclick=function(){readForm();
    if(codeOk){code='';codeOk=false;codeMsg='';s('bb_code',null);load().then(function(){renderAll();drawCart()});return}
    var v=($('bb-code').value||'').trim(); if(!v)return; code=v; s('bb_code',{c:v,t:Date.now()}); codeMsg='Checking...';
    load().then(function(){renderAll();drawCart()});
  };
  $('bb-pick').onchange=function(){readForm();pickup=$('bb-pick').checked;drawCart()};
  $('bb-send').onclick=send;
}
function send(){
  readForm(); var err=$('bb-err'); err.textContent='';
  if(!form.name.trim()||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())){err.textContent='Please enter your name and a valid email.';return}
  if(!pickup&&!form.addr.trim()){err.textContent='Please enter a delivery address, or choose pickup.';return}
  var t=totals(), btn=$('bb-send'); btn.disabled=true; btn.textContent='Sending...';
  var body={items:basket.map(function(l){return{sku:l.sku,qty:l.qty}}),name:form.name,email:form.email,phone:form.phone,address:pickup?'':form.addr,pickup:pickup,
    code:codeOk?code:'',keep:form.keep,newsletter:form.news,website:($('bb-web')||{}).value||'',clientTotal:Math.round(t.total*100)/100,bid:bid};
  fetch(C.api,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body)}).then(function(r){return r.json()}).then(function(d){
    if(d&&d.ok){basket=[];saveBasket();cartBtn();
      done='Order '+d.ref+' received. '+(d.status==='invoiced'?'Your invoice is on its way to your email now (check junk mail). It includes PayID and bank transfer details.':'We are just checking your order and will email your invoice shortly.');drawCart();return}
    btn.disabled=false;btn.textContent='Place order';
    err.textContent=(d&&d.error)||'Something went wrong. Please try again.';
    if(d&&d.changed)load().then(function(){renderAll();drawCart();var e2=$('bb-err');if(e2)e2.textContent=d.error});
  }).catch(function(){btn.disabled=false;btn.textContent='Place order';err.textContent='Could not reach the store. Please try again, or message us.'});
}
function renderAll(){renderCards();renderItem();cartBtn()}
/* ---- start ---- */
code=savedCode(); if(code)codeMsg='Checking...';
wireItem(); cartBtn();
load().then(function(){renderAll()});
})();
"""
