(function () {
  "use strict";
  const ADMIN_EMAIL = "akhmedhalimov649@gmail.com";
  const ROOT = "shopdroxCore";
  const db = firebase.database();
  const storage = firebase.storage();
  let currentUser = null;
  let isAdmin = false;
  let coreData = { catalog: {}, promos: {}, tournaments: {}, orders: {}, wallets: {}, walletRequests: {}, withdrawalRequests: {}, accountListings: {}, reviews: {}, communityChat: {}, profiles: {} };
  let activeAdminTab = "catalog";
  let activeChatRef = null;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const id = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : "sdx-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9));
  const adminUser = (u) => !!u && u.email === ADMIN_EMAIL && u.emailVerified === true && Array.isArray(u.providerData) && u.providerData.some((p) => p.providerId === "google.com");
  const ref = (path) => db.ref(ROOT + "/" + path);
  const now = () => Date.now();
  const toast = (msg, type) => { if (typeof showToast === "function") showToast(msg, type || "info"); else alert(msg); };
  const safeImage = (url) => /^https:\/\/[^ ]+$/i.test(String(url || "")) ? String(url) : "";
  const arg = (v) => esc(JSON.stringify(v));

  function addStyles() {
    if ($("shopdrox-core-style")) return;
    const s = document.createElement("style");
    s.id = "shopdrox-core-style";
    s.textContent = "#shopdrox-admin-overlay,#shopdrox-user-overlay{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.82);backdrop-filter:blur(12px);display:none;align-items:center;justify-content:center;padding:14px}#shopdrox-admin-box,#shopdrox-user-box{width:min(1100px,100%);max-height:94vh;overflow:auto;background:#10141f;border:1px solid rgba(139,92,246,.4);border-radius:22px;padding:18px;box-shadow:0 20px 80px #000}#shopdrox-admin-box input,#shopdrox-admin-box textarea,#shopdrox-admin-box select,#shopdrox-user-box input,#shopdrox-user-box textarea{width:100%;background:#090b10;border:1px solid rgba(255,255,255,.13);border-radius:10px;padding:10px;color:#fff;font-size:13px}#shopdrox-admin-box label,#shopdrox-user-box label{display:block;color:#94a3b8;font-size:11px;margin:8px 0 5px}#shopdrox-admin-box button,#shopdrox-user-box button{cursor:pointer} .sdx-btn{padding:9px 12px;border-radius:10px;background:#2563eb;color:#fff;font-size:12px;font-weight:700}.sdx-btn.alt{background:#334155}.sdx-btn.good{background:#059669}.sdx-btn.bad{background:#be123c}.sdx-tabs{display:flex;gap:7px;flex-wrap:wrap;margin:14px 0}.sdx-tabs button{padding:8px 11px;border-radius:10px;background:#1e293b;color:#cbd5e1;font-size:12px}.sdx-tabs button.active{background:#6d28d9;color:#fff}.sdx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.sdx-item{background:#090b10;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:12px;margin:8px 0}.sdx-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.sdx-muted{font-size:11px;color:#94a3b8}.sdx-hidden{display:none!important}";
    document.head.appendChild(s);
  }

  function ensureOverlays() {
    addStyles();
    if (!$("shopdrox-admin-overlay")) {
      const a = document.createElement("div");
      a.id = "shopdrox-admin-overlay";
      a.innerHTML = '<div id="shopdrox-admin-box"><div class="sdx-row" style="justify-content:space-between"><div><div style="font-weight:900;font-size:20px;color:#fff">Админ ⚙️</div><div class="sdx-muted">Управление магазином и заявками</div></div><button class="sdx-btn alt" onclick="shopdroxCloseAdmin()">Закрыть ✕</button></div><div id="shopdrox-admin-tabs" class="sdx-tabs"></div><div id="shopdrox-admin-content"></div></div>';
      a.addEventListener("click", (e) => { if (e.target === a) shopdroxCloseAdmin(); });
      document.body.appendChild(a);
    }
    if (!$("shopdrox-user-overlay")) {
      const u = document.createElement("div");
      u.id = "shopdrox-user-overlay";
      u.innerHTML = '<div id="shopdrox-user-box"><div class="sdx-row" style="justify-content:space-between"><div style="font-weight:900;font-size:19px;color:#fff">Личный кабинет</div><button class="sdx-btn alt" onclick="shopdroxCloseUser()">Закрыть ✕</button></div><div id="shopdrox-user-content"></div></div>';
      u.addEventListener("click", (e) => { if (e.target === u) shopdroxCloseUser(); });
      document.body.appendChild(u);
    }
  }

  function renderHeaderActions() {
    const box = $("auth-container");
    if (!box || !currentUser) return;
    const adminButton = isAdmin ? '<button type="button" class="sdx-btn" onclick="shopdroxOpenAdmin()">Админ ⚙️</button>' : "";
    box.insertAdjacentHTML("beforeend", '<div class="sdx-header-actions flex flex-wrap gap-1.5 mt-1">' + adminButton + '<button type="button" class="sdx-btn alt" onclick="shopdroxOpenUser()">Кабинет</button><button type="button" class="sdx-btn alt" onclick="signOutShopDrox()">Выйти из аккаунта</button></div>');
  }

  function onAuth(user) {
    currentUser = user || null;
    isAdmin = adminUser(user);
    const box = $("auth-container");
    if (box) {
      box.querySelectorAll(".sdx-header-actions").forEach((n) => n.remove());
      if (user) {
        const wrap = document.createElement("div");
        wrap.className = "sdx-header-actions flex flex-wrap gap-1.5 mt-1";
        wrap.innerHTML = (isAdmin ? '<button type="button" class="sdx-btn" onclick="shopdroxOpenAdmin()">Админ ⚙️</button>' : "") +
          '<button type="button" class="sdx-btn alt" onclick="shopdroxOpenUser()">Кабинет</button><button type="button" class="sdx-btn alt" onclick="signOutShopDrox()">Выйти из аккаунта</button>';
        box.appendChild(wrap);
      }
    }
    if (user) {
      ref("wallets/" + user.uid).on("value", (s) => { const w=s.val()||{balance:0}; const el=$("wallet-balance"); if(el) el.textContent=Number(w.balance||0).toFixed(2)+" TJS"; });
    } else { const el=$("wallet-balance"); if(el) el.textContent="0.00 TJS"; }
    if (user) {
      const provider=(user.providerData||[]).find((p)=>["google.com","facebook.com","custom"].includes(p.providerId));
      const profileRef=ref("profiles/"+user.uid);
      profileRef.once("value").then((snap)=>{const old=snap.val()||{};return profileRef.set({uid:user.uid,email:user.email||"",displayName:(user.displayName||"Пользователь").slice(0,80),provider:provider?provider.providerId:"custom",createdAt:old.createdAt||now(),lastSeen:now(),photoURL:user.photoURL||""});}).catch(()=>toast("Не удалось сохранить профиль. Проверьте правила Firebase.","error"));
    }
    if (isAdmin) {
      ref("promos").once("value").then((snap)=>{if(!snap.exists()){const initial={};promoSlides.forEach((p,i)=>{initial["slide-"+(i+1)]={id:"slide-"+(i+1),badge:p.badge,title:p.title,desc:p.desc,cta:p.cta,glow:p.glow,enabled:true};});return ref("promos").set(initial);}}).catch(()=>{});
      ref("orders").on("value", (s) => { coreData.orders = s.val() || {}; if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "orders") renderAdmin(); });
      ref("walletRequests").on("value", (s) => { coreData.walletRequests = s.val() || {}; if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "wallets") renderAdmin(); });
      ref("withdrawalRequests").on("value", (s) => { coreData.withdrawalRequests = s.val() || {}; if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "wallets") renderAdmin(); });
      ref("accountListings").on("value", (s) => { coreData.accountListings = s.val() || {}; if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "accounts") renderAdmin(); });
      ref("profiles").on("value", (s) => { coreData.profiles = s.val() || {}; if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "users") renderAdmin(); });
    }
  }

  function listenPublicData() {
    ref("catalog").on("value", (s) => {
      coreData.catalog = s.val() || {};
      Object.keys(coreData.catalog).forEach((gameId) => {
        const saved = coreData.catalog[gameId] || {};
        let game = gamesData.find((g) => g.id === gameId);
        if (!game && saved.name) { game = { id: gameId, name: saved.name, currency: saved.currency || "", category: saved.category || "mobile", badge: saved.badge || "", gradient: saved.gradient || "from-blue-500 to-purple-600", emoji: saved.emoji || "🎮", idLabel: saved.idLabel || "Введите ID игрока", packages: saved.packages || [{ amount:"Пакет", price:0 }] }; gamesData.push(game); }
        if (game) Object.assign(game, saved);
      });
      if (typeof renderGames === "function") renderGames(gamesData.filter((g) => g.enabled !== false));
      if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "catalog") renderAdmin();
    });
    ref("promos").on("value", (s) => {
      coreData.promos = s.val() || {};
      const rows = Object.keys(coreData.promos).sort().map((k) => coreData.promos[k]).filter((x) => x && x.enabled !== false);
      if (rows.length) {
        const existingActions = promoSlides.map((p) => p.action);
        promoSlides.splice(0, promoSlides.length);
        rows.forEach((p, i) => promoSlides.push({ badge:p.badge || "SHOPDROX", title:p.title || "", desc:p.desc || "", cta:p.cta || "Подробнее", glow:p.glow || "bg-purple-500/30", action: existingActions[i] || (() => document.getElementById("donate-catalog").scrollIntoView({behavior:"smooth"})) }));
        currentSlideIndex = 0;
        if (typeof renderPromoSlide === "function") renderPromoSlide();
      }
    });
    ref("accountListings").on("value", (s) => {
      coreData.accountListings = s.val() || {};
      const items = [];
      Object.keys(coreData.accountListings).forEach((sellerUid) => Object.keys(coreData.accountListings[sellerUid] || {}).forEach((listingId) => {
        const x = coreData.accountListings[sellerUid][listingId];
        if (!x || x.status !== "approved") return;
        items.push({ id:x.id, title:x.title, game:x.game, screenshots:Array.isArray(x.photos) ? x.photos : Object.values(x.photos || {}), level:x.category || "Игровой аккаунт", seller:x.sellerName, price:x.price, specs:[x.description || "Описание отсутствует"], sellerUid:x.sellerUid });
      }));
      accountsData.splice(0, accountsData.length, ...items);
      ensureAccountFilters();
      if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "accounts") renderAdmin();
      if (typeof renderAccounts === "function") renderAccounts(accountsData);
    });
    ref("reviews").on("value", (s) => {
      coreData.reviews = s.val() || {};
      const rows = Object.values(coreData.reviews).filter((r) => r && r.status === "published").sort((a,b) => b.createdAt-a.createdAt);
      reviewsData.splice(0, reviewsData.length, ...rows.map((r) => ({ author:r.author, game:r.game, rating:r.rating, text:r.text, date:new Date(r.createdAt).toLocaleDateString("ru-RU") })));
      if (typeof renderReviews === "function") renderReviews();
      if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "reviews") renderAdmin();
    });
    ref("communityChat").limitToLast(80).on("value", (s) => {
      coreData.communityChat = s.val() || {};
      communityMessages.splice(0, communityMessages.length, ...Object.values(coreData.communityChat).sort((a,b) => a.createdAt-b.createdAt).map((m) => ({ user:m.author, role:m.role || "Игрок", text:m.text, time:new Date(m.createdAt).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"}) })));
      if (typeof renderCommunityChat === "function") renderCommunityChat();
      if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "chat") renderAdmin();
    });
    ref("tournaments").on("value", (s) => { coreData.tournaments = s.val() || {}; renderTournaments(); if ($("shopdrox-admin-overlay") && $("shopdrox-admin-overlay").style.display === "flex" && activeAdminTab === "tournaments") renderAdmin(); });
  }


  function ensureAccountFilters() {
    const first=document.querySelector("[data-acc-cat]");
    const wrap=first&&first.parentElement;
    if(!wrap)return;
    gamesData.forEach((g)=>{
      const exists=Array.from(wrap.querySelectorAll("[data-acc-cat]")).some((b)=>b.dataset.accCat===g.name);
      if(exists)return;
      const button=document.createElement("button");
      button.type="button";button.dataset.accCat=g.name;
      button.className="acc-filter-btn px-3.5 py-2 rounded-xl text-xs font-semibold glass text-slate-300 hover:text-white transition-all";
      button.textContent=g.name;
      button.addEventListener("click",()=>filterAccounts(g.name));
      wrap.appendChild(button);
    });
  }

  function renderTournaments() {
    const section = $("tournaments-section");
    if (!section) return;
    let host = $("shopdrox-tournament-list");
    if (!host) { host = document.createElement("div"); host.id = "shopdrox-tournament-list"; host.className = "space-y-3"; section.appendChild(host); }
    const rows = Object.keys(coreData.tournaments || {}).map((k) => coreData.tournaments[k]).filter((t) => t && t.status !== "draft");
    if (!rows.length) { host.innerHTML = '<div class="glass rounded-2xl p-5 text-sm text-slate-400">Опубликованных турниров пока нет.</div>'; return; }
    host.innerHTML = rows.map((t) => {
      const registrations = Object.values(t.registrations || {});
      const count = registrations.length;
      const slots = Array.from({length:Math.min(256,Number(t.maxPlayers||48))},(_,i)=>registrations[i] ? esc(registrations[i].displayName) : "Свободно");
      const joined = currentUser && t.registrations && t.registrations[currentUser.uid];
      return '<div class="glass rounded-2xl p-5 space-y-2"><div class="flex justify-between gap-3"><strong class="text-white">' + esc(t.title) + '</strong><span class="text-xs text-purple-300">' + esc(t.game) + '</span></div><p class="text-xs text-slate-300">' + esc(t.description || "") + '</p><div class="text-xs text-slate-400">' + count + ' / ' + Number(t.maxPlayers || 48) + ' участников • Приз: ' + esc(t.prize || "Не указан") + '</div><div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-2">' + slots.map((name,i)=>'<div class="rounded-lg bg-black/30 border border-white/5 px-2 py-1 text-[10px] text-slate-300">#' + (i+1) + ' ' + name + '</div>').join("") + '</div><button class="sdx-btn ' + (joined ? "good" : "") + '" onclick="shopdroxJoinTournament(' + arg(t.id) + ')" ' + (joined || t.status !== "open" || count >= Number(t.maxPlayers || 48) ? "disabled" : "") + '>' + (joined ? "Вы зарегистрированы" : "Участвовать") + '</button></div>';
    }).join("");
  }

  window.shopdroxJoinTournament = async function (tournamentId) {
    if (!currentUser) return toast("Сначала войдите в аккаунт.", "error");
    const t = coreData.tournaments[tournamentId];
    if (!t || t.status !== "open") return toast("Регистрация сейчас закрыта.", "error");
    const displayName = currentUser.displayName || currentUser.email || "Игрок";
    try {
      await ref("tournaments/" + tournamentId + "/registrations/" + currentUser.uid).set({ uid:currentUser.uid, displayName:displayName.slice(0,60), createdAt:now() });
      toast("Вы зарегистрированы на турнир.", "success");
    } catch (e) { toast("Не удалось зарегистрироваться. Проверьте правила Firebase.", "error"); }
  };

  window.shopdroxOpenAdmin = function () {
    if (!adminUser(currentUser)) return toast("Доступ запрещён.", "error");
    ensureOverlays();
    $("shopdrox-admin-overlay").style.display = "flex";
    renderAdmin();
  };
  window.shopdroxCloseAdmin = function () { if ($("shopdrox-admin-overlay")) $("shopdrox-admin-overlay").style.display = "none"; };
  window.shopdroxAdminTab = function (tab) { activeAdminTab = tab; renderAdmin(); };

  function renderAdmin() {
    if (!isAdmin) return;
    const tabs = [["catalog","Товары"],["promos","Реклама"],["accounts","Аккаунты"],["tournaments","Турниры"],["orders","Заказы"],["wallets","Кошелёк"],["reviews","Отзывы"],["chat","Чат"],["users","Пользователи"]];
    $("shopdrox-admin-tabs").innerHTML = tabs.map((t) => '<button class="' + (activeAdminTab === t[0] ? "active" : "") + '" onclick="shopdroxAdminTab(' + arg(t[0]) + ')">' + t[1] + '</button>').join("");
    const host = $("shopdrox-admin-content");
    if (activeAdminTab === "catalog") renderAdminCatalog(host);
    if (activeAdminTab === "promos") renderAdminPromos(host);
    if (activeAdminTab === "accounts") renderAdminAccounts(host);
    if (activeAdminTab === "tournaments") renderAdminTournaments(host);
    if (activeAdminTab === "orders") renderAdminOrders(host);
    if (activeAdminTab === "wallets") renderAdminWallets(host);
    if (activeAdminTab === "reviews") renderAdminReviews(host);
    if (activeAdminTab === "chat") renderAdminChat(host);
    if (activeAdminTab === "users") renderAdminUsers(host);
  }

  function renderAdminCatalog(host) {
    host.innerHTML = '<h3 class="text-white font-bold mb-3">Добавить или изменить товар</h3><form id="sdx-product-form" class="sdx-grid"><div><label>ID (латиницей)</label><input name="id" required placeholder="pubg"></div><div><label>Название</label><input name="name" required></div><div><label>Валюта / описание</label><input name="currency"></div><div><label>Категория</label><select name="category"><option value="mobile">Мобильная</option><option value="pc">ПК</option><option value="services">Сервис</option></select></div><div><label>Эмодзи</label><input name="emoji" value="🎮"></div><div><label>Обложка (URL HTTPS)</label><input name="coverUrl" placeholder="https://..."></div><div><label>Загрузить обложку с устройства</label><input name="coverFile" type="file" accept="image/png,image/jpeg,image/webp"></div><div><label>Пакеты JSON [{\"amount\":\"60 UC\",\"price\":10.5}]</label><textarea name="packages" rows="4" required>[{\"amount\":\"60 UC\",\"price\":10.5}]</textarea></div><div class="sdx-row"><button class="sdx-btn" type="submit">Сохранить товар</button><button class="sdx-btn alt" type="reset">Очистить</button></div></form><div class="mt-5"><h3 class="text-white font-bold">Текущие товары</h3>' + gamesData.map((g) => '<div class="sdx-item sdx-row"><strong class="text-white">' + esc(g.name) + '</strong><span class="sdx-muted">' + esc(g.id) + '</span><span class="sdx-muted">' + (g.packages && g.packages[0] ? esc(g.packages[0].price) + " TJS" : "") + '</span><button class="sdx-btn alt" onclick="shopdroxEditProduct(' + arg(g.id) + ')">Изменить</button><button class="sdx-btn bad" onclick="shopdroxDeleteProduct(' + arg(g.id) + ')">Удалить</button></div>').join("") + '</div>';
    $("sdx-product-form").onsubmit = saveProduct;
  }

  window.shopdroxEditProduct = function (gameId) {
    const g = gamesData.find((x) => x.id === gameId); if (!g) return;
    const f = $("sdx-product-form");
    ["id","name","currency","category","emoji","coverUrl"].forEach((k) => { if (f.elements[k]) f.elements[k].value = g[k] || ""; });
    f.elements.packages.value = arg(g.packages || [], null, 2);
  };
  window.shopdroxDeleteProduct = async function (gameId) {
    if (!confirm("Удалить товар " + gameId + "?")) return;
    try { await ref("catalog/" + gameId + "/enabled").set(false); toast("Товар скрыт из каталога.", "success"); } catch(e) { toast("Не удалось удалить товар.", "error"); }
  };

  async function saveProduct(e) {
    e.preventDefault();
    const f = e.currentTarget, v = Object.fromEntries(new FormData(f).entries());
    let packages;
    try { packages = JSON.parse(v.packages); if (!Array.isArray(packages) || !packages.length || packages.some((p) => !p.amount || !Number.isFinite(Number(p.price)) || Number(p.price) < 0)) throw new Error(); }
    catch (_) { return toast("Проверьте JSON пакетов и цены.", "error"); }
    const gameId = String(v.id || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g,"");
    if (!gameId || !v.name.trim()) return toast("Заполните ID и название.", "error");
    let coverUrl = safeImage(v.coverUrl);
    const file = f.elements.coverFile.files[0];
    try {
      if (file) coverUrl = await uploadFile(file, "product-covers/" + currentUser.uid + "/" + gameId + "-" + now());
      const existing = gamesData.find((g) => g.id === gameId) || {};
      const payload = { id:gameId, enabled:true, name:v.name.trim().slice(0,80), currency:v.currency.trim().slice(0,80), category:v.category, emoji:v.emoji || "🎮", coverUrl:coverUrl || existing.coverUrl || "", gradient:existing.gradient || "from-blue-500 to-purple-600", badge:existing.badge || "", idLabel:existing.idLabel || "Введите ID игрока", packages:packages.map((p) => ({ amount:String(p.amount).slice(0,60), price:Number(p.price) })) };
      await ref("catalog/" + gameId).set(payload);
      toast("Товар сохранён.", "success");
      renderAdmin();
    } catch (err) { toast("Ошибка сохранения товара. Проверьте Firebase Database и Storage.", "error"); }
  }

  function renderAdminPromos(host) {
    host.innerHTML = '<h3 class="text-white font-bold mb-3">Реклама и баннеры</h3><form id="sdx-promo-form" class="sdx-grid"><div><label>ID слайда</label><input name="id" required placeholder="promo1"></div><div><label>Бейдж</label><input name="badge"></div><div><label>Заголовок</label><input name="title" required></div><div><label>Текст</label><textarea name="desc" rows="3"></textarea></div><div><label>Текст кнопки</label><input name="cta" value="Подробнее"></div><div class="sdx-row"><button class="sdx-btn">Сохранить / обновить рекламу</button><button class="sdx-btn alt" type="reset">Очистить</button></div></form><div class="mt-4">' + Object.keys(coreData.promos).map((k) => { const p=coreData.promos[k]; return '<div class="sdx-item sdx-row"><div class="flex-1"><strong class="text-white">' + esc(p.title) + '</strong><div class="sdx-muted">' + esc(k) + ' • ' + (p.enabled === false ? "выключена" : "активна") + '</div></div><button class="sdx-btn" onclick="shopdroxEditPromo(' + arg(k) + ')">Изменить</button><button class="sdx-btn alt" onclick="shopdroxTogglePromo(' + arg(k) + ')">' + (p.enabled === false ? "Включить" : "Выключить") + '</button><button class="sdx-btn bad" onclick="shopdroxDeletePromo(' + arg(k) + ')">Удалить</button></div>'; }).join("") + '</div>';
    $("sdx-promo-form").onsubmit = async (e) => { e.preventDefault(); const v=Object.fromEntries(new FormData(e.currentTarget).entries()); const key=v.id.toLowerCase().replace(/[^a-z0-9_-]/g,""); if(!key) return; try { await ref("promos/"+key).set({id:key,badge:v.badge,title:v.title,desc:v.desc,cta:v.cta,enabled:true}); toast("Реклама сохранена.","success"); renderAdmin(); } catch(err){toast("Не удалось сохранить рекламу.","error");} };
  }
  window.shopdroxEditPromo = function(key) {
    const p = coreData.promos[key];
    const form = $("sdx-promo-form");
    if (!p || !form) return;
    form.elements.id.value = key;
    form.elements.badge.value = p.badge || "";
    form.elements.title.value = p.title || "";
    form.elements.desc.value = p.desc || "";
    form.elements.cta.value = p.cta || "Подробнее";
    form.scrollIntoView({behavior:"smooth",block:"center"});
    toast("Реклама загружена в форму. Измени поля и сохрани.","info");
  };
  window.shopdroxTogglePromo = async (k) => { const p=coreData.promos[k]; if(p) await ref("promos/"+k+"/enabled").set(p.enabled === false); };
  window.shopdroxDeletePromo = async (k) => { if(confirm("Удалить слайд?")) await ref("promos/"+k).remove(); };

  function flattenListings() {
    const out=[]; Object.keys(coreData.accountListings || {}).forEach((uid) => Object.keys(coreData.accountListings[uid] || {}).forEach((key) => { const x=coreData.accountListings[uid][key]; if(x) out.push(x); })); return out;
  }
  function renderAdminAccounts(host) {
    const rows=flattenListings();
    host.innerHTML = '<h3 class="text-white font-bold">Объявления аккаунтов (' + rows.length + ')</h3>' + (rows.map((x) => '<div class="sdx-item"><div class="sdx-row justify-between"><strong class="text-white">' + esc(x.title) + '</strong><span class="sdx-muted">' + esc(x.status) + '</span></div><p class="sdx-muted">' + esc(x.game) + ' • ' + esc(x.sellerName) + ' • ' + esc(x.price) + ' TJS</p><p class="text-xs text-slate-300">' + esc(x.description) + '</p><div class="sdx-row mt-2"><button class="sdx-btn good" onclick="shopdroxModerateListing(' + arg(x.sellerUid) + ',' + arg(x.id) + ',\'approved\')">Одобрить</button><button class="sdx-btn bad" onclick="shopdroxModerateListing(' + arg(x.sellerUid) + ',' + arg(x.id) + ',\'rejected\')">Отклонить</button><button class="sdx-btn alt" onclick="shopdroxModerateListing(' + arg(x.sellerUid) + ',' + arg(x.id) + ',\'sold\')">Продано</button></div></div>').join("") || '<p class="sdx-muted">Объявлений пока нет.</p>');
  }
  window.shopdroxModerateListing = async (uid, listingId, status) => { try { await ref("accountListings/"+uid+"/"+listingId+"/status").set(status); await notify(uid,"Объявление обновлено","Статус вашего объявления: "+status); toast("Статус объявления изменён.","success"); } catch(e){toast("Не удалось изменить объявление.","error");} };

  function renderAdminTournaments(host) {
    host.innerHTML = '<h3 class="text-white font-bold mb-3">Создать турнир</h3><form id="sdx-tournament-form" class="sdx-grid"><div><label>Название</label><input name="title" required></div><div><label>Игра</label><select name="game">' + gamesData.map((g)=>'<option>'+esc(g.name)+'</option>').join("") + '</select></div><div><label>Максимум участников</label><input name="maxPlayers" type="number" min="2" max="256" value="48"></div><div><label>Приз</label><input name="prize"></div><div><label>Описание</label><textarea name="description" rows="2"></textarea></div><div><label>Статус</label><select name="status"><option value="open">Открыть регистрацию</option><option value="draft">Черновик</option><option value="closed">Закрыть</option></select></div><button class="sdx-btn">Создать турнир</button></form><h3 class="text-white font-bold mt-5">Текущие турниры</h3>' + Object.keys(coreData.tournaments).map((k)=>{const t=coreData.tournaments[k];return '<div class="sdx-item"><div class="sdx-row justify-between"><strong class="text-white">'+esc(t.title)+'</strong><span class="sdx-muted">'+Object.keys(t.registrations||{}).length+'/'+t.maxPlayers+'</span></div><div class="sdx-row mt-2"><button class="sdx-btn alt" onclick="shopdroxSetTournamentStatus('+arg(k)+',\'open\')">Открыть</button><button class="sdx-btn alt" onclick="shopdroxSetTournamentStatus('+arg(k)+',\'closed\')">Закрыть</button><button class="sdx-btn bad" onclick="shopdroxDeleteTournament('+arg(k)+')">Удалить</button></div></div>';}).join("");
    $("sdx-tournament-form").onsubmit=async(e)=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget).entries());const key=id();try{await ref("tournaments/"+key).set({id:key,title:v.title,game:v.game,maxPlayers:Math.min(256,Math.max(2,Number(v.maxPlayers)||48)),prize:v.prize,description:v.description,status:v.status,createdAt:now()});toast("Турнир создан.","success");}catch(err){toast("Не удалось создать турнир.","error");}};
  }
  window.shopdroxSetTournamentStatus=async(k,s)=>ref("tournaments/"+k+"/status").set(s);
  window.shopdroxDeleteTournament=async(k)=>{if(confirm("Удалить турнир?"))await ref("tournaments/"+k).remove();};

  function renderAdminOrders(host) {
    const rows=[]; Object.keys(coreData.orders||{}).forEach((uid)=>Object.keys(coreData.orders[uid]||{}).forEach((k)=>rows.push({...coreData.orders[uid][k],uid})));
    host.innerHTML='<h3 class="text-white font-bold">Заказы ('+rows.length+')</h3>'+ (rows.map((o)=>'<div class="sdx-item"><div class="sdx-row justify-between"><strong class="text-white">'+esc(o.title)+'</strong><span class="sdx-muted">'+esc(o.status)+'</span></div><p class="sdx-muted">'+esc(o.uid)+' • '+esc(o.amount)+' TJS • '+esc(o.paymentMethod||"")+'</p><p class="text-xs text-slate-300">'+esc(o.playerId||"")+' • '+new Date(o.createdAt).toLocaleString("ru-RU")+'</p><div class="sdx-row mt-2"><button class="sdx-btn good" onclick="shopdroxSetOrderStatus('+arg(o.uid)+','+arg(o.id)+',\'paid\')">Оплата получена</button><button class="sdx-btn" onclick="shopdroxSetOrderStatus('+arg(o.uid)+','+arg(o.id)+',\'processing\')">В работе</button><button class="sdx-btn alt" onclick="shopdroxSetOrderStatus('+arg(o.uid)+','+arg(o.id)+',\'completed\')">Завершить</button><button class="sdx-btn bad" onclick="shopdroxSetOrderStatus('+arg(o.uid)+','+arg(o.id)+',\'cancelled\')">Отменить</button></div></div>').join("")||'<p class="sdx-muted">Заказов пока нет.</p>');
  }
  window.shopdroxSetOrderStatus=async(uid,orderId,status)=>{try{await ref("orders/"+uid+"/"+orderId+"/status").set(status);await notify(uid,"Обновление заказа","Статус заказа "+orderId+": "+status);toast("Статус заказа обновлён.","success");}catch(e){toast("Ошибка обновления заказа.","error");}};


  function renderAdminWallets(host) {
    const deposits=[];
    Object.keys(coreData.walletRequests||{}).forEach((uid)=>Object.keys(coreData.walletRequests[uid]||{}).forEach((k)=>deposits.push({...coreData.walletRequests[uid][k],uid})));
    const withdrawals=[];
    Object.keys(coreData.withdrawalRequests||{}).forEach((uid)=>Object.keys(coreData.withdrawalRequests[uid]||{}).forEach((k)=>withdrawals.push({...coreData.withdrawalRequests[uid][k],uid})));
    host.innerHTML='<h3 class="text-white font-bold">Изменить баланс пользователя</h3><form id="sdx-wallet-admin-form" class="sdx-grid"><div><label>UID пользователя</label><input name="uid" required></div><div><label>Новый баланс TJS</label><input name="balance" type="number" min="0" step="0.01" required></div><button class="sdx-btn">Сохранить баланс</button></form>'+
      '<h3 class="text-white font-bold mt-5">Заявки на пополнение</h3>'+(deposits.map((r)=>'<div class="sdx-item"><div class="sdx-row justify-between"><strong class="text-white">'+esc(r.amount)+' TJS</strong><span class="sdx-muted">'+esc(r.status)+'</span></div><p class="sdx-muted">'+esc(r.uid)+' • '+esc(r.method)+'</p>'+(r.status==='pending'?'<div class="sdx-row mt-2"><button class="sdx-btn good" onclick="shopdroxApproveWallet('+arg(r.uid)+','+arg(r.id)+')">Подтвердить и зачислить</button><button class="sdx-btn bad" onclick="shopdroxRejectWallet('+arg(r.uid)+','+arg(r.id)+')">Отклонить</button></div>':'')+'</div>').join('')||'<p class="sdx-muted">Заявок на пополнение пока нет.</p>')+
      '<h3 class="text-white font-bold mt-5">Заявки на вывод</h3><p class="sdx-muted">Перед подтверждением проверьте заявку и выполните выплату вручную в выбранном сервисе. Баланс списывается только после отметки «Выплачено».</p>'+
      (withdrawals.map((r)=>'<div class="sdx-item"><div class="sdx-row justify-between"><strong class="text-white">'+esc(r.amount)+' TJS</strong><span class="sdx-muted">'+esc(r.status)+'</span></div><p class="sdx-muted">'+esc(r.uid)+' • '+esc(r.method)+'</p><p class="sdx-muted">'+esc(r.recipientName)+' • '+esc(r.phone)+'</p>'+(r.status==='pending'?'<div class="sdx-row mt-2"><button class="sdx-btn good" onclick="shopdroxPayWithdrawal('+arg(r.uid)+','+arg(r.id)+')">Отметить выплаченным</button><button class="sdx-btn bad" onclick="shopdroxRejectWithdrawal('+arg(r.uid)+','+arg(r.id)+')">Отклонить</button></div>':'')+'</div>').join('')||'<p class="sdx-muted">Заявок на вывод пока нет.</p>');
    $("sdx-wallet-admin-form").onsubmit=async(e)=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget).entries());try{await ref("wallets/"+v.uid).set({balance:Number(v.balance),updatedAt:now()});await notify(v.uid,"Баланс обновлён","Администратор изменил баланс кошелька.");toast("Баланс сохранён.","success");}catch(err){toast("Не удалось изменить баланс.","error");}};
  }
  window.shopdroxApproveWallet=async(uid,rid)=>{
    const requestRef=ref("walletRequests/"+uid+"/"+rid);
    try {
      const requestSnap=await requestRef.once("value"), req=requestSnap.val();
      if(!req || req.status!=="pending") return toast("Эта заявка уже обработана.","info");
      const claim=await requestRef.child("status").transaction((status)=>status==="pending"?"processing":undefined);
      if(!claim.committed) return toast("Заявка уже обрабатывается.","info");
      const walletRef=ref("wallets/"+uid);
      const credit=await walletRef.transaction((old)=>({balance:Number(old&&old.balance||0)+Number(req.amount),updatedAt:now()}));
      if(!credit.committed){await requestRef.child("status").set("pending");return toast("Не удалось зачислить баланс.","error");}
      await requestRef.child("status").set("approved");
      await notify(uid,"Баланс пополнен","На кошелёк зачислено "+req.amount+" TJS.");
      toast("Баланс зачислен.","success");
    } catch(e) { toast("Не удалось обработать заявку. Проверьте Firebase Rules.","error"); }
  };
  window.shopdroxRejectWallet=async(uid,rid)=>{await ref("walletRequests/"+uid+"/"+rid+"/status").set("rejected");await notify(uid,"Заявка отклонена","Администратор отклонил заявку на пополнение.");};



  function renderAdminUsers(host) {
    const rows=Object.values(coreData.profiles||{}).sort((a,b)=>(b.lastSeen||0)-(a.lastSeen||0));
    host.innerHTML='<h3 class="text-white font-bold">Пользователи ('+rows.length+')</h3>'+(rows.map((u)=>'<div class="sdx-item"><strong class="text-white">'+esc(u.displayName||"Пользователь")+'</strong><p class="sdx-muted">'+esc(u.email)+' • '+esc(u.provider)+'</p><p class="sdx-muted">UID: '+esc(u.uid)+'</p><p class="sdx-muted">Последний вход: '+(u.lastSeen?new Date(u.lastSeen).toLocaleString("ru-RU"):"—")+'</p><button class="sdx-btn" onclick="shopdroxAdminNotifyUser('+arg(u.uid)+')">Отправить уведомление</button></div>').join("")||'<p class="sdx-muted">Пользователей пока нет.</p>');
  }
  window.shopdroxAdminNotifyUser=async(uid)=>{const title=prompt("Заголовок уведомления");if(!title)return;const message=prompt("Текст уведомления");if(!message)return;try{await notify(uid,title,message);toast("Уведомление отправлено.","success");}catch(e){toast("Не удалось отправить уведомление.","error");}};

  function renderAdminChat(host) {
    const rows=Object.values(coreData.communityChat||{}).sort((a,b)=>b.createdAt-a.createdAt);
    host.innerHTML='<h3 class="text-white font-bold">Сообщения общего чата</h3>'+(rows.map((m)=>'<div class="sdx-item"><div class="sdx-row justify-between"><strong class="text-white">'+esc(m.author)+'</strong><span class="sdx-muted">'+new Date(m.createdAt).toLocaleString("ru-RU")+'</span></div><p class="text-xs text-slate-300">'+esc(m.text)+'</p><button class="sdx-btn bad mt-2" onclick="shopdroxDeleteChatMessage('+arg(m.id)+')">Удалить сообщение</button></div>').join("")||'<p class="sdx-muted">Сообщений нет.</p>');
  }
  window.shopdroxDeleteChatMessage=async(k)=>{if(confirm("Удалить сообщение?"))await ref("communityChat/"+k).remove();};
  window.shopdroxDeleteReview=async(k)=>{if(confirm("Удалить отзыв?"))await ref("reviews/"+k).remove();};


  function renderAdminReviews(host) {
    const rows=Object.values(coreData.reviews||{}).sort((a,b)=>b.createdAt-a.createdAt);
    host.innerHTML='<h3 class="text-white font-bold">Отзывы</h3>'+(rows.map((r)=>'<div class="sdx-item"><div class="sdx-row justify-between"><strong class="text-white">'+esc(r.author)+' • '+esc(r.game)+'</strong><span class="sdx-muted">'+esc(r.status)+'</span></div><p class="text-xs text-slate-300 mt-2">'+esc(r.text)+'</p><div class="sdx-row mt-2"><button class="sdx-btn good" onclick="shopdroxModerateReview('+arg(r.id)+',\'published\')">Опубликовать</button><button class="sdx-btn bad" onclick="shopdroxModerateReview('+arg(r.id)+',\'rejected\')">Отклонить</button><button class="sdx-btn alt" onclick="shopdroxDeleteReview('+arg(r.id)+')">Удалить</button></div></div>').join("")||'<p class="sdx-muted">Отзывов пока нет.</p>');
  }
  window.shopdroxModerateReview=async(k,s)=>{const review=coreData.reviews[k];await ref("reviews/"+k+"/status").set(s);if(review&&review.ownerUid)await notify(review.ownerUid,"Модерация отзыва","Статус вашего отзыва: "+s);toast("Отзыв обновлён.","success");};

  async function uploadFile(file,path) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size>8*1024*1024) throw new Error("invalid image");
    const task=storage.ref(path).put(file,{contentType:file.type});
    const snap=await task;
    return await snap.ref.getDownloadURL();
  }
  async function notify(uid,title,text) {
    const key=id(); return ref("notifications/"+uid+"/"+key).set({id:key,title:String(title).slice(0,100),text:String(text).slice(0,500),createdAt:now(),read:false});
  }

  window.shopdroxOpenUser=async function(){
    if(!currentUser)return toast("Войдите в аккаунт.","error");
    ensureOverlays();$("shopdrox-user-overlay").style.display="flex";
    const [wallet,orders,requests,withdrawals,listings]=await Promise.all([ref("wallets/"+currentUser.uid).once("value"),ref("orders/"+currentUser.uid).once("value"),ref("walletRequests/"+currentUser.uid).once("value"),ref("withdrawalRequests/"+currentUser.uid).once("value"),ref("accountListings/"+currentUser.uid).once("value")]);
    const w=wallet.val()||{balance:0}, o=orders.val()||{}, r=requests.val()||{}, wr=withdrawals.val()||{}, mine=listings.val()||{};
    $("shopdrox-user-content").innerHTML='<div class="sdx-item mt-4"><div class="sdx-muted">Баланс кошелька</div><div class="text-2xl font-black text-emerald-400">'+Number(w.balance||0).toFixed(2)+' TJS</div><div class="sdx-row mt-3"><button type="button" class="sdx-btn" onclick="openWalletModal();setTimeout(()=>document.getElementById(\'sdx-deposit-tab\')?.click(),0)">＋ Пополнить</button><button type="button" class="sdx-btn alt" onclick="openWalletModal();setTimeout(()=>document.getElementById(\'sdx-withdraw-tab\')?.click(),0)">↗ Вывести</button></div><p class="sdx-muted mt-2">Платёжные заявки обрабатываются отдельно; автоматические платежи ещё не подключены.</p></div><h3 class="text-white font-bold mt-4">Мои заказы</h3>'+Object.values(o).map((x)=>'<div class="sdx-item"><strong class="text-white">'+esc(x.title)+'</strong><p class="sdx-muted">'+esc(x.amount)+' TJS • '+esc(x.status)+'</p></div>').join("")+'<h3 class="text-white font-bold mt-4">Заявки на пополнение</h3>'+Object.values(r).map((x)=>'<div class="sdx-item"><span class="text-white">'+esc(x.amount)+' TJS</span><span class="sdx-muted"> • '+esc(x.status)+'</span></div>').join("")+'<h3 class="text-white font-bold mt-4">Заявки на вывод</h3>'+Object.values(wr).map((x)=>'<div class="sdx-item"><span class="text-white">'+esc(x.amount)+' TJS</span><span class="sdx-muted"> • '+esc(x.method)+' • '+esc(x.status)+'</span></div>').join("")+'<h3 class="text-white font-bold mt-4">Кабинет продавца — мои объявления</h3>'+Object.values(mine).map((x)=>'<div class="sdx-item"><strong class="text-white">'+esc(x.title)+'</strong><p class="sdx-muted">'+esc(x.game)+' • '+esc(x.status)+' • '+esc(x.price)+' TJS</p></div>').join("")+'<h3 class="text-white font-bold mt-4">Продать аккаунт</h3><form id="sdx-listing-form" class="sdx-grid"><div><label>Игра</label><select name="game">'+gamesData.map((g)=>'<option>'+esc(g.name)+'</option>').join("")+'</select></div><div><label>Название объявления</label><input name="title" required maxlength="120"></div><div><label>Категория / уровень</label><input name="category" required maxlength="80"></div><div><label>Цена TJS</label><input name="price" type="number" min="1" step="0.01" required></div><div><label>Описание</label><textarea name="description" rows="3" maxlength="2000"></textarea></div><div><label>Фото аккаунта</label><input name="photos" type="file" accept="image/png,image/jpeg,image/webp" multiple></div><button class="sdx-btn">Отправить на проверку</button></form>';
    $("sdx-listing-form").onsubmit=submitListing;
  };
  window.shopdroxCloseUser=()=>{if($("shopdrox-user-overlay"))$("shopdrox-user-overlay").style.display="none";};

  async function submitListing(e) {
    e.preventDefault(); if(!currentUser)return;
    const f=e.currentTarget,v=Object.fromEntries(new FormData(f).entries()),files=Array.from(f.elements.photos.files||[]);
    if(!files.length)return toast("Добавьте хотя бы одно фото.","error");
    if(files.some((file)=>!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024))return toast("Можно загрузить только JPG, PNG или WEBP до 8 МБ на фото.","error");
    try{
      const key=id(),photos=[];
      for(let i=0;i<Math.min(files.length,8);i++)photos.push(await uploadFile(files[i],"marketplace-listings/"+currentUser.uid+"/"+key+"-"+i));
      const listing={id:key,sellerUid:currentUser.uid,sellerName:(currentUser.displayName||currentUser.email||"Продавец").slice(0,60),game:v.game,title:v.title,category:v.category,price:Number(v.price),description:v.description||"",photos,status:"pending_review",createdAt:now()};
      await ref("accountListings/"+currentUser.uid+"/"+key).set(listing);
      
      toast("Объявление отправлено на проверку модератору.","success");shopdroxOpenUser();
    }catch(err){toast("Не удалось отправить объявление. Проверьте Storage Rules.","error");}
  }

  window.shopdroxOpenNotifications=async function(){
    if(!currentUser)return toast("Войдите в аккаунт.","error");
    const s=await ref("notifications/"+currentUser.uid).once("value"),items=Object.values(s.val()||{}).sort((a,b)=>b.createdAt-a.createdAt);
    ensureOverlays();$("shopdrox-user-overlay").style.display="flex";
    $("shopdrox-user-content").innerHTML='<h3 class="text-white font-bold mt-4">Уведомления</h3>'+(items.map((n)=>'<div class="sdx-item"><strong class="text-white">'+esc(n.title)+'</strong><p class="text-xs text-slate-300">'+esc(n.text)+'</p><span class="sdx-muted">'+new Date(n.createdAt).toLocaleString("ru-RU")+'</span>'+(n.type==="account_message"?'<div class="mt-2"><button class="sdx-btn" onclick="shopdroxOpenChatFromNotification('+arg(n.listingId)+','+arg(n.sellerUid)+','+arg(n.buyerUid)+')">Открыть чат</button></div>':'')+'</div>').join("")||'<p class="sdx-muted mt-4">Новых уведомлений нет.</p>');
  };

  window.submitOrder=async function(){
    if(!currentUser)return toast("Для оформления заказа войдите в аккаунт.","error");
    if(!selectedGame)return;
    const playerId=$("modal-player-id").value.trim(); if(!playerId)return toast("Укажите Player ID или логин.","error");
    const pkg=selectedGame.packages[selectedPackageIndex],pm=paymentMethods.find((p)=>p.id===selectedPaymentId);
    let amount=Number(pkg.price);if(tgDiscountActive)amount*=.98;
    const key=id(),order={id:key,ownerUid:currentUser.uid,type:"topup",title:selectedGame.name+" • "+pkg.amount,amount:Number(amount.toFixed(2)),currency:"TJS",status:"pending_payment",paymentMethod:pm?pm.name:"Не выбран",playerId:playerId.slice(0,120),productId:selectedGame.id,createdAt:now()};
    try{await ref("orders/"+currentUser.uid+"/"+key).set(order);closeModal("order-modal");toast("Заявка создана. Оплата будет подтверждена администратором после проверки.","success");}
    catch(e){toast("Не удалось создать заказ. Проверьте подключение Firebase.","error");}
  };

  window.topUpWallet=async function(amount){
    if(!currentUser)return toast("Войдите в аккаунт, чтобы пополнить кошелёк.","error");
    const method=paymentMethods.find((p)=>p.id===selectedPaymentId)||paymentMethods[0],key=id();
    try{await ref("walletRequests/"+currentUser.uid+"/"+key).set({id:key,ownerUid:currentUser.uid,amount:Number(amount),method:method.name,status:"pending",createdAt:now()});closeModal("wallet-modal");toast("Заявка на пополнение создана. Баланс изменится после подтверждения администратором.","success");}
    catch(e){toast("Не удалось создать заявку на пополнение.","error");}
  };


  // Wallet UI and manual request workflow. Payment provider APIs are intentionally not called here.
  function installWalletRequestUi() {
    const modal=$("wallet-modal");
    if(!modal || $("sdx-wallet-request-ui")) return;
    const panel=document.createElement("section");
    panel.id="sdx-wallet-request-ui";
    panel.className="mt-5 space-y-3";
    panel.innerHTML='<div class="grid grid-cols-2 gap-2"><button type="button" id="sdx-deposit-tab" class="sdx-btn">＋ Пополнение</button><button type="button" id="sdx-withdraw-tab" class="sdx-btn alt">↗ Вывод</button></div>'+
      '<div id="sdx-deposit-form" class="sdx-item"><label>Сумма пополнения (TJS)</label><input id="sdx-deposit-amount" type="number" min="1" max="10000" step="0.01" value="50"><label>Способ оплаты</label><select id="sdx-deposit-method"><option>Dushanbe City</option><option>Alif Mobi</option><option>Corti Milli</option><option>Eskhata Online</option><option>Amonatbonk</option><option>Visa / MasterCard</option></select><p class="sdx-muted">Заявка сохраняется как ожидающая проверки. Баланс не пополняется до подтверждения оплаты администратором.</p><button type="button" class="sdx-btn" id="sdx-submit-deposit">Создать заявку на пополнение</button></div>'+
      '<div id="sdx-withdraw-form" class="sdx-item" style="display:none"><label>Сумма вывода (TJS)</label><input id="sdx-withdraw-amount" type="number" min="1" max="10000" step="0.01" placeholder="Например, 50"><label>Способ вывода</label><select id="sdx-withdraw-method"><option>Alif</option><option>Dushanbe City</option></select><label>Имя и фамилия получателя</label><input id="sdx-withdraw-name" maxlength="100" autocomplete="name" placeholder="Имя Фамилия"><label>Номер телефона кошелька</label><input id="sdx-withdraw-phone" maxlength="24" autocomplete="tel" placeholder="+992 ..."><label class="sdx-row"><input id="sdx-withdraw-consent" type="checkbox" style="width:auto"> Подтверждаю правильность данных</label><p class="sdx-muted">Заявка отправляется администратору на проверку. Это не автоматическая выплата. Не вводите PIN, CVV, пароль или SMS-код.</p><button type="button" class="sdx-btn" id="sdx-submit-withdraw">Отправить заявку на вывод</button></div>'+
      '<div id="sdx-wallet-history" class="sdx-muted"></div>';
    const body=modal.querySelector(".glass");
    if(body) body.appendChild(panel); else modal.appendChild(panel);
    $("sdx-deposit-tab").onclick=()=>{$("sdx-deposit-form").style.display="block";$("sdx-withdraw-form").style.display="none";$("sdx-deposit-tab").className="sdx-btn";$("sdx-withdraw-tab").className="sdx-btn alt";};
    $("sdx-withdraw-tab").onclick=()=>{$("sdx-deposit-form").style.display="none";$("sdx-withdraw-form").style.display="block";$("sdx-deposit-tab").className="sdx-btn alt";$("sdx-withdraw-tab").className="sdx-btn";renderOwnWithdrawalHistory();};
    $("sdx-submit-deposit").onclick=async()=>{
      if(!currentUser)return toast("Войдите в аккаунт, чтобы пополнить кошелёк.","error");
      const amount=Number($("sdx-deposit-amount").value),method=$("sdx-deposit-method").value;
      if(!Number.isFinite(amount)||amount<1||amount>10000)return toast("Введите сумму от 1 до 10000 TJS.","error");
      const key=id();
      try{await ref("walletRequests/"+currentUser.uid+"/"+key).set({id:key,ownerUid:currentUser.uid,amount,method,status:"pending",createdAt:now()});toast("Заявка на пополнение отправлена администратору.","success");renderOwnWithdrawalHistory();}
      catch(e){toast("Не удалось создать заявку. Проверьте Firebase Rules.","error");}
    };
    $("sdx-submit-withdraw").onclick=async()=>{
      if(!currentUser)return toast("Войдите в аккаунт, чтобы отправить заявку.","error");
      const amount=Number($("sdx-withdraw-amount").value),method=$("sdx-withdraw-method").value,name=$("sdx-withdraw-name").value.trim(),phone=$("sdx-withdraw-phone").value.trim();
      if(!Number.isFinite(amount)||amount<1||amount>10000)return toast("Введите сумму от 1 до 10000 TJS.","error");
      if(!name||name.length>100||!/^\+?[0-9 ()-]{7,24}$/.test(phone))return toast("Проверьте имя и номер телефона.","error");
      if(!$("sdx-withdraw-consent").checked)return toast("Подтвердите правильность данных.","error");
      const walletSnap=await ref("wallets/"+currentUser.uid).once("value"),balance=Number((walletSnap.val()||{}).balance||0);
      if(amount>balance)return toast("Недостаточно средств на балансе.","error");
      const key=id();
      try{await ref("withdrawalRequests/"+currentUser.uid+"/"+key).set({id:key,ownerUid:currentUser.uid,amount,method,recipientName:name,phone,status:"pending",createdAt:now()});toast("Заявка на вывод отправлена на проверку. Средства пока не списаны.","success");renderOwnWithdrawalHistory();}
      catch(e){toast("Не удалось отправить заявку. Проверьте Firebase Rules.","error");}
    };
  }
  function renderOwnWithdrawalHistory(){
    const host=$("sdx-wallet-history");if(!host||!currentUser)return;
    ref("withdrawalRequests/"+currentUser.uid).once("value").then(s=>{
      const rows=Object.values(s.val()||{}).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
      host.innerHTML='<strong class="text-white">История заявок на вывод</strong>'+(rows.map(r=>'<div class="sdx-item">'+esc(r.amount)+' TJS • '+esc(r.method)+'<div class="sdx-muted">Статус: '+esc(r.status)+'</div></div>').join('')||'<p class="sdx-muted">Заявок пока нет.</p>');
    }).catch(()=>{host.textContent="Не удалось загрузить историю заявок.";});
  }
  window.shopdroxPayWithdrawal=async(uid,rid)=>{
    const requestRef=ref("withdrawalRequests/"+uid+"/"+rid);
    try{
      const snap=await requestRef.once("value"),req=snap.val();
      if(!req||req.status!=="pending")return toast("Заявка уже обработана.","info");
      const claim=await requestRef.child("status").transaction(v=>v==="pending"?"processing":undefined);
      if(!claim.committed)return toast("Заявка уже обрабатывается.","info");
      const walletRef=ref("wallets/"+uid);
      const debit=await walletRef.transaction(old=>{
        const balance=Number(old&&old.balance||0);
        if(balance<Number(req.amount))return;
        return {balance:balance-Number(req.amount),updatedAt:now()};
      });
      if(!debit.committed){await requestRef.child("status").set("pending");return toast("Недостаточно средств или не удалось списать баланс.","error");}
      await requestRef.update({status:"paid",processedAt:now()});
      await notify(uid,"Заявка на вывод обработана","Заявка на "+req.amount+" TJS отмечена как выплаченная.");
      toast("Заявка отмечена выплаченной, баланс списан.","success");renderAdmin();
    }catch(e){toast("Не удалось обработать выплату. Проверьте Firebase Rules.","error");}
  };
  window.shopdroxRejectWithdrawal=async(uid,rid)=>{
    try{const r=ref("withdrawalRequests/"+uid+"/"+rid);const snap=await r.once("value");if(!snap.exists()||snap.val().status!=="pending")return toast("Заявка уже обработана.","info");await r.child("status").set("rejected");await notify(uid,"Заявка на вывод отклонена","Администратор отклонил заявку. Баланс не изменён.");toast("Заявка отклонена.","success");renderAdmin();}
    catch(e){toast("Не удалось отклонить заявку.","error");}
  };
  document.addEventListener("DOMContentLoaded",installWalletRequestUi);
  window.sendCommunityMessage=async function(e){
    e.preventDefault();if(!currentUser)return toast("Войдите в аккаунт, чтобы писать в чат.","error");
    const input=$("chat-input"),text=input.value.trim();if(!text)return;
    const key=id();try{await ref("communityChat/"+key).set({id:key,ownerUid:currentUser.uid,author:(currentUser.displayName||"Игрок").slice(0,60),text:text.slice(0,500),createdAt:now(),});input.value="";}catch(err){toast("Не удалось отправить сообщение.","error");}
  };

  window.submitNewReview=async function(e){
    e.preventDefault();if(!currentUser)return toast("Войдите в аккаунт, чтобы оставить отзыв.","error");
    const author=$("rev-name").value.trim(),game=$("rev-game").value.trim(),text=$("rev-text").value.trim();if(!author||!game||!text)return;
    const key=id();try{await ref("reviews/"+key).set({id:key,ownerUid:currentUser.uid,author:author.slice(0,60),game:game.slice(0,100),rating:5,text:text.slice(0,1000),status:"pending",createdAt:now()});closeModal("info-modal");toast("Отзыв отправлен на модерацию.","success");}catch(err){toast("Не удалось отправить отзыв.","error");}
  };

  window.openAccountModal=async function(accId){
    if(!currentUser)return toast("Войдите в аккаунт, чтобы связаться с продавцом.","error");
    const acc=accountsData.find((x)=>x.id===accId);if(!acc)return;
    const sellerUid=acc.sellerUid;if(!sellerUid)return toast("Не удалось определить продавца.","error");
    const buyerUid=currentUser.uid,chatRef=ref("accountChats/"+accId+"/"+sellerUid+"/"+buyerUid);activeChatRef=chatRef;
    const body=$("account-modal-body");
    body.innerHTML='<div class="space-y-3"><h3 class="text-white font-bold text-xl">'+esc(acc.title)+'</h3><p class="text-xs text-slate-400">'+esc(acc.game)+' • '+esc(acc.price)+' TJS • Продавец: '+esc(acc.seller)+'</p><div class="grid grid-cols-2 gap-2">'+(acc.screenshots||[]).map((x)=>'<img src="'+esc(safeImage(x))+'" class="w-full h-36 object-cover rounded-xl" alt="Фото аккаунта">').join("")+'</div><p class="text-sm text-slate-300">'+esc((acc.specs||[]).join(" • "))+'</p><div id="sdx-account-chat" class="max-h-52 overflow-y-auto space-y-2 bg-black/30 rounded-xl p-3"></div><form id="sdx-account-chat-form" class="flex gap-2"><input id="sdx-account-chat-input" class="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/40 text-white" placeholder="Написать продавцу..." required><button class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Отправить</button></form><button class="sdx-btn" onclick="shopdroxBuyAccount('+arg(acc.id)+')">Оставить заявку на покупку</button></div>';
    chatRef.limitToLast(60).on("value",(s)=>{const msgs=Object.values(s.val()||{}).sort((a,b)=>a.createdAt-b.createdAt);$("sdx-account-chat").innerHTML=msgs.map((m)=>'<div class="rounded-lg bg-white/5 p-2 text-xs"><strong class="text-blue-300">'+esc(m.senderName)+'</strong><p class="text-slate-200">'+esc(m.text)+'</p></div>').join("");});
    $("sdx-account-chat-form").onsubmit=async(e)=>{e.preventDefault();const text=$("sdx-account-chat-input").value.trim();if(!text)return;const key=id();try{await chatRef.child(key).set({id:key,senderUid:currentUser.uid,senderName:(currentUser.displayName||"Пользователь").slice(0,60),text:text.slice(0,1000),createdAt:now()});$("sdx-account-chat-input").value="";const notificationId=id();await ref("notifications/"+sellerUid+"/"+notificationId).set({id:notificationId,title:"Новое сообщение по аккаунту",text:acc.title,createdAt:now(),read:false,senderUid:currentUser.uid,recipientUid:sellerUid,type:"account_message",listingId:accId,sellerUid:sellerUid,buyerUid:buyerUid,messageId:key});}catch(err){toast("Не удалось отправить сообщение.","error");}};
    $("account-modal").classList.remove("hidden");$("account-modal").classList.add("flex");
  };


  window.shopdroxOpenChatFromNotification = async function(listingId,sellerUid,buyerUid) {
    if(!currentUser || (currentUser.uid!==sellerUid && currentUser.uid!==buyerUid)) return toast("Нет доступа к этому чату.","error");
    const listing=(await ref("accountListings/"+sellerUid+"/"+listingId).once("value")).val();
    if(!listing) return toast("Объявление больше не найдено.","error");
    const chatRef=ref("accountChats/"+listingId+"/"+sellerUid+"/"+buyerUid);
    const body=$("account-modal-body");
    body.innerHTML='<div class="space-y-3"><h3 class="text-white font-bold text-xl">'+esc(listing.title)+'</h3><p class="text-xs text-slate-400">'+esc(listing.game)+' • Продавец: '+esc(listing.sellerName)+'</p><div id="sdx-account-chat" class="max-h-60 overflow-y-auto space-y-2 bg-black/30 rounded-xl p-3"></div><form id="sdx-account-chat-form" class="flex gap-2"><input id="sdx-account-chat-input" class="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/40 text-white" placeholder="Написать сообщение..." required><button class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Отправить</button></form></div>';
    chatRef.limitToLast(60).on("value",(s)=>{$("sdx-account-chat").innerHTML=Object.values(s.val()||{}).sort((a,b)=>a.createdAt-b.createdAt).map((m)=>'<div class="rounded-lg bg-white/5 p-2 text-xs"><strong class="text-blue-300">'+esc(m.senderName)+'</strong><p class="text-slate-200">'+esc(m.text)+'</p></div>').join("");});
    $("sdx-account-chat-form").onsubmit=async(e)=>{e.preventDefault();const text=$("sdx-account-chat-input").value.trim();if(!text)return;const key=id(),recipient=currentUser.uid===sellerUid?buyerUid:sellerUid;try{await chatRef.child(key).set({id:key,senderUid:currentUser.uid,senderName:(currentUser.displayName||"Пользователь").slice(0,60),text:text.slice(0,1000),createdAt:now()});const nid=id();await ref("notifications/"+recipient+"/"+nid).set({id:nid,title:"Новое сообщение по аккаунту",text:listing.title,createdAt:now(),read:false,senderUid:currentUser.uid,recipientUid:recipient,type:"account_message",listingId:listingId,sellerUid:sellerUid,buyerUid:buyerUid,messageId:key});$("sdx-account-chat-input").value="";}catch(err){toast("Не удалось отправить сообщение.","error");}};
    shopdroxCloseUser();$("account-modal").classList.remove("hidden");$("account-modal").classList.add("flex");
  };

  window.shopdroxBuyAccount=async function(accId){
    const acc=accountsData.find((x)=>x.id===accId);if(!acc||!currentUser)return;
    const key=id(),order={id:key,ownerUid:currentUser.uid,type:"account",title:acc.title,amount:Number(acc.price),currency:"TJS",status:"pending_payment",createdAt:now(),productId:accId};
    try{await ref("orders/"+currentUser.uid+"/"+key).set(order);closeModal("account-modal");toast("Заявка отправлена. Администратор свяжется для подтверждения сделки.","success");}catch(e){toast("Не удалось создать заявку.","error");}
  };


  function ensureGameStoreView() {
    if ($("shopdrox-game-store")) return;
    const view = document.createElement("section");
    view.id = "shopdrox-game-store";
    view.style.cssText = "display:none;position:fixed;inset:0;z-index:85;overflow-y:auto;background:#080b14;padding:clamp(14px,3vw,32px)";
    view.innerHTML = '<div style="max-width:1180px;margin:0 auto"><button type="button" class="sdx-btn alt" onclick="shopdroxCloseGameStore()">← Назад в каталог</button><div id="shopdrox-game-store-content" style="margin-top:20px"></div></div>';
    document.body.appendChild(view);
  }

  window.shopdroxCloseGameStore = function () {
    const view = $("shopdrox-game-store");
    if (view) view.style.display = "none";
    const catalog = $("donate-catalog");
    if (catalog) catalog.scrollIntoView({behavior:"smooth",block:"start"});
  };

  window.shopdroxOpenGameStore = function (gameId) {
    const game = gamesData.find((g) => g.id === gameId);
    if (!game) return;
    ensureGameStoreView();
    const view = $("shopdrox-game-store");
    const host = $("shopdrox-game-store-content");
    const cover = safeImage(game.coverUrl);
    const visual = cover
      ? '<img src="' + esc(cover) + '" alt="' + esc(game.name) + '" style="width:100%;height:100%;object-fit:cover">'
      : '<span style="font-size:54px">' + esc(game.emoji || "🎮") + '</span>';
    const packages = Array.isArray(game.packages) ? game.packages : [];
    host.innerHTML = '<div class="glass rounded-3xl p-5 sm:p-7 border border-white/10"><div class="flex flex-col sm:flex-row gap-5 items-start"><div class="w-28 h-28 rounded-2xl overflow-hidden flex items-center justify-center bg-gradient-to-br ' + esc(game.gradient || "from-blue-500 to-purple-600") + '">' + visual + '</div><div class="flex-1"><div class="text-xs uppercase tracking-widest text-blue-400 font-bold">Каталог игры</div><h1 class="text-2xl sm:text-3xl font-extrabold text-white mt-2">' + esc(game.name) + '</h1><p class="text-sm text-slate-400 mt-2">' + esc(game.currency || "Выберите нужный товар") + '</p><p class="text-xs text-slate-500 mt-2">Все доступные товары и пакеты для этой игры</p></div></div></div><div class="mt-6"><h2 class="text-xl font-bold text-white mb-3">Товары и пакеты</h2><div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">' +
      (packages.length ? packages.map((pkg, index) => '<div class="glass rounded-2xl p-4 border border-white/10 flex flex-col gap-3"><div><div class="text-base font-bold text-white">' + esc(pkg.amount || ("Пакет " + (index+1))) + '</div><div class="text-lg font-extrabold text-blue-400 mt-1">' + (Number(pkg.price) || 0).toFixed(2) + ' TJS</div></div><button type="button" class="sdx-btn w-full" onclick="shopdroxChooseGamePackage(' + arg(game.id) + ',' + index + ')">Купить</button></div>').join("") : '<div class="glass rounded-2xl p-5 text-sm text-slate-400">Товары пока не добавлены.</div>') +
      '</div></div>';
    view.style.display = "block";
    view.scrollTop = 0;
  };

  window.shopdroxChooseGamePackage = function (gameId, packageIndex) {
    const game = gamesData.find((g) => g.id === gameId);
    if (!game || !Array.isArray(game.packages) || !game.packages[packageIndex]) return;
    shopdroxCloseGameStore();
    if (typeof openOrderModal === "function") {
      openOrderModal(gameId);
      if (typeof selectPackage === "function") selectPackage(packageIndex);
    } else {
      toast("Окно оформления заказа пока недоступно.", "error");
    }
  };

  // Escape all public database fields before rendering them as HTML.
  window.renderGames = function(list) {
    const grid = document.getElementById("games-grid"); if (!grid) return;
    grid.innerHTML = (list || []).map(function(g) {
      const cover = safeImage(g.coverUrl);
      const visual = cover ? '<img src="' + esc(cover) + '" alt="' + esc(g.name) + '" class="w-full h-full object-cover">' : esc(g.emoji || "🎮");
      const price = g.packages && g.packages[0] ? esc(g.packages[0].price) : "—";
      return '<div data-game-id="' + esc(g.id) + '" onclick="shopdroxOpenGameStore(' + arg(g.id) + ')" class="glass glass-hover rounded-2xl p-3.5 cursor-pointer flex flex-col justify-between group relative overflow-hidden">' +
        (g.badge ? '<span class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-blue-600/90 text-[9px] font-extrabold text-white z-10">' + esc(g.badge) + '</span>' : '') +
        '<div><div class="w-full aspect-square rounded-xl bg-gradient-to-br ' + esc(g.gradient || "from-blue-500 to-purple-600") + ' flex items-center justify-center text-4xl mb-3 overflow-hidden">' + visual + '</div><h3 class="font-display font-bold text-xs sm:text-sm text-white">' + esc(g.name) + '</h3><p class="text-[11px] text-slate-400">' + esc(g.currency) + '</p></div>' +
        '<div class="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px]"><span class="text-slate-400">от <strong class="text-white">' + price + ' TJS</strong></span><span class="text-blue-400">Купить →</span></div></div>';
    }).join("");
  };
  window.renderAccounts = function(list) {
    const grid = document.getElementById("accounts-grid"); if (!grid) return;
    grid.innerHTML = (list || []).map(function(a) {
      const photo = safeImage(a.screenshots && a.screenshots[0]);
      return '<div class="glass glass-hover rounded-3xl overflow-hidden flex flex-col"><div class="relative h-44 bg-slate-900 overflow-hidden">' +
        (photo ? '<img src="' + esc(photo) + '" alt="" class="w-full h-full object-cover">' : '') +
        '<span class="absolute top-3 left-3 px-3 py-1 rounded-xl bg-black/70 text-xs font-bold">' + esc(a.game) + '</span></div>' +
        '<div class="p-5 space-y-3 flex-1"><div class="text-xs text-slate-400">Продавец: ' + esc(a.seller) + '</div><h3 class="font-bold text-white">' + esc(a.title) + '</h3><p class="text-xs text-slate-300">' + esc((a.specs || []).join(" • ")) + '</p></div>' +
        '<div class="px-5 pb-5 flex items-center justify-between"><strong class="text-white">' + esc(a.price) + ' TJS</strong><button onclick="openAccountModal(' + arg(a.id) + ')" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Чат и покупка</button></div></div>';
    }).join("") || '<div class="col-span-full glass rounded-2xl p-8 text-center text-slate-400 text-sm">Пока нет одобренных объявлений.</div>';
  };
  window.renderReviews = function() {
    const grid = document.getElementById("reviews-list"); if (!grid) return;
    grid.innerHTML = (reviewsData || []).map(function(r) {
      return '<div class="p-4 rounded-2xl bg-[#090b10]/75 border border-white/10 space-y-2"><div class="flex justify-between"><span class="text-xs font-bold text-white">' + esc(r.author) + '</span><span class="text-amber-400 text-xs">' + "★".repeat(Math.max(1, Math.min(5, Number(r.rating) || 5))) + '</span></div><div class="text-[11px] font-semibold text-blue-400">' + esc(r.game) + '</div><p class="text-xs text-slate-300">' + esc(r.text) + '</p><div class="text-[10px] text-slate-500">' + esc(r.date) + '</div></div>';
    }).join("") || '<p class="col-span-full text-xs text-slate-400 text-center py-8">Пока нет опубликованных отзывов.</p>';
  };
  window.renderCommunityChat = function() {
    const box = document.getElementById("community-chat-messages"); if (!box) return;
    box.innerHTML = (communityMessages || []).map(function(m) {
      return '<div class="p-3 rounded-2xl bg-[#090b10]/80 border border-white/5 space-y-1"><div class="flex justify-between"><span class="text-xs font-bold text-blue-300">' + esc(m.user) + '</span><span class="text-[10px] text-slate-500">' + esc(m.time) + '</span></div><p class="text-xs text-slate-300">' + esc(m.text) + '</p></div>';
    }).join("") || '<p class="text-xs text-slate-400 text-center py-8">Сообщений пока нет.</p>';
    box.scrollTop = box.scrollHeight;
  };


  window.renderPromoSlide = function() {
    if (!promoSlides.length) return;
    const slide = promoSlides[currentSlideIndex] || promoSlides[0];
    const container = $("promo-slide-content"), glow = $("promo-glow"), dots = $("promo-dots");
    if (!container || !glow || !dots) return;
    glow.className = "absolute -top-16 -right-16 w-48 h-48 " + esc(slide.glow || "bg-purple-500/30") + " rounded-full blur-2xl transition-colors duration-500";
    container.innerHTML = '<span class="inline-block px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-bold text-blue-300">' + esc(slide.badge) + '</span><h3 class="font-display font-extrabold text-xl sm:text-2xl text-white">' + esc(slide.title) + '</h3><p class="text-xs sm:text-sm text-slate-300">' + esc(slide.desc) + '</p><div class="pt-2"><button id="promo-cta-btn" class="px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs sm:text-sm font-bold">' + esc(slide.cta) + '</button></div>';
    $("promo-cta-btn").onclick = typeof slide.action === "function" ? slide.action : function(){ document.getElementById("donate-catalog").scrollIntoView({behavior:"smooth"}); };
    dots.innerHTML = promoSlides.map(function(_, i){ return '<button onclick="goToPromoSlide(' + i + ')" class="h-2 rounded-full ' + (i === currentSlideIndex ? "w-7 bg-blue-500" : "w-2 bg-white/25") + '"></button>'; }).join("");
  };


  function ensureCommunityUI() {
    const chat = $("community-chat-messages");
    if (chat && !$("shopdrox-chat-form")) {
      const form = document.createElement("form");
      form.id = "shopdrox-chat-form";
      form.className = "flex gap-2 mt-3";
      form.innerHTML = '<input id="chat-input" class="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-white text-xs" placeholder="Написать сообщение..." maxlength="500" required><button class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Отправить</button>';
      form.onsubmit = window.sendCommunityMessage;
      chat.parentElement.appendChild(form);
    }
    const reviews = $("reviews-list");
    if (reviews && !$("shopdrox-review-button")) {
      const button = document.createElement("button");
      button.id = "shopdrox-review-button";
      button.className = "sdx-btn mt-4";
      button.textContent = "Оставить отзыв";
      button.onclick = function(){ if(!currentUser) return toast("Войдите в аккаунт, чтобы оставить отзыв.","error"); openReviewModal(); };
      reviews.parentElement.appendChild(button);
    }
    const wallet = $("wallet-modal");
    if (wallet && !$("shopdrox-wallet-method")) {
      const content = wallet.querySelector(".glass");
      const p = content && content.querySelector("p");
      if (p) {
        const select = document.createElement("select");
        select.id = "shopdrox-wallet-method";
        select.className = "w-full my-3 px-3 py-2 rounded-xl bg-[#090b10] border border-white/10 text-white text-xs";
        select.innerHTML = paymentMethods.map(function(pm){return '<option value="'+esc(pm.id)+'">'+esc(pm.name)+'</option>';}).join("");
        select.value = selectedPaymentId;
        select.onchange = function(){selectedPaymentId=select.value;};
        p.after(select);
      }
    }
  }


  window.verifyPlayerId = function() {
    const value=$("modal-player-id").value.trim(),status=$("player-id-status");
    if(value.length<3){status.textContent="Введите корректный Player ID или логин.";status.className="text-[11px] text-amber-400 mt-1.5";return;}
    status.textContent="Формат ID принят. Проверка игрока через поставщика станет доступна после подключения API.";
    status.className="text-[11px] text-slate-300 mt-1.5";
  };

  document.addEventListener("DOMContentLoaded", function () {
    ensureOverlays();
    ensureCommunityUI();
    listenPublicData();
    shopdroxAuth.onAuthStateChanged(onAuth);
  });
})();