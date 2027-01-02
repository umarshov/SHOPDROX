const API = window.__SDX_MARKET_API__;
if (!API) throw new Error('ShopDrox marketplace bridge is not ready.');

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const ADMIN = () => API.isAdmin();
const state = () => API.getState();
let currentUser = null;
let listingsBySeller = {};
let submissionsBySeller = {};
let stopSubmissions = null;
let reportsData = {};
let inboxData = {};
let selectedGame = 'ALL';
let selectedStatus = 'all';
let selectedListing = null;
let activeThread = null;
let currentMarketView = 'list';
let activeInboxRender = null;
let stopChat = null;
let stopInbox = null;
let stopBuyerInbox = null;
let stopReports = null;
let sellerInboxData = {};
let buyerInboxData = {};
let photoFiles = [];
let allListings = [];
let publicListingsLoaded = false;
let selectedSellerUid = null;
let profileRecord = null;
let profileReviews = {};
let profileComments = {};
let marketProfiles = {};
let stopProfile = null;
let stopProfileReviews = null;
let stopProfileComments = null;

function marketUser() { return Boolean(currentUser && currentUser.uid); }
function marketplaceGames() {
  return (Array.isArray(state().games) ? state().games : []).filter(g => API.isAllowedGame(g));
}
function flattenListings() {
  const rows = [];
  Object.entries(listingsBySeller || {}).forEach(([sellerUid, bucket]) => {
    Object.entries(bucket || {}).forEach(([id, item]) => {
      if (item && item.id && item.sellerUid === sellerUid) rows.push({...item,isSubmission:false});
    });
  });
  Object.entries(submissionsBySeller || {}).forEach(([sellerUid, bucket]) => {
    Object.entries(bucket || {}).forEach(([id, item]) => {
      if (item && item.id && item.sellerUid === sellerUid) rows.push({...item,isSubmission:true});
    });
  });
  allListings = rows.sort((a,b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  return allListings;
}
function statusLabel(status) {
  return ({pending_review:'На проверке',approved:'Активно',rejected:'Отклонено',paused:'Скрыто продавцом',sold:'Продано'})[status] || 'Неизвестно';
}
function photoDataUrl(file) {
  return new Promise((resolve,reject) => {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8*1024*1024) {
      reject(new Error('Выберите JPG, PNG или WebP до 8 МБ.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать изображение.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Не удалось открыть изображение.'));
      image.onload = () => {
        const scale = Math.min(1, 1100 / Math.max(image.width,image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1,Math.round(image.width*scale));
        canvas.height = Math.max(1,Math.round(image.height*scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Браузер не поддерживает обработку фото.'));
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        let quality=.76, data=canvas.toDataURL('image/jpeg',quality);
        while(data.length>280000 && quality>.42){quality-=.06;data=canvas.toDataURL('image/jpeg',quality);}
        if(data.length>300000) return reject(new Error('Фото слишком большое после сжатия.'));
        resolve(data);
      };
      image.src=String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
function specOptions(values, placeholder) {
  const list = Array.isArray(values) ? values.filter(v => v && v !== placeholder && !String(v).startsWith('Все') && !String(v).startsWith('Выберите')) : [];
  return '<option value="">'+esc(placeholder)+'</option>'+list.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
}
function syncSpecFields() {
  const gameId=$('sdx-market-game')?.value || 'pubg';
  const spec=API.getAccountSpec(gameId) || {};
  const fields=$('sdx-market-spec-fields');
  if(!fields)return;
  const platformOptions=Array.isArray(spec.platformOptions)&&spec.platformOptions.length?spec.platformOptions:['Android','iOS','PC'];
  fields.innerHTML =
    '<div class="sdx-market-field"><label>Категория аккаунта</label><select id="sdx-market-category">'+specOptions(spec.sel1Options,'Выберите категорию')+'</select></div>'+
    '<div class="sdx-market-field"><label>Предметы / коллекция</label><select id="sdx-market-item-category">'+specOptions(spec.sel2Options,'Выберите предметы')+'</select></div>'+
    '<div class="sdx-market-field"><label>'+esc(spec.rankLabel || 'Ранг / звание')+'</label><select id="sdx-market-rank">'+specOptions(spec.sel3Options,'Укажите ранг')+'</select></div>'+
    '<div class="sdx-market-field"><label>'+esc(spec.levelLabel || 'Уровень аккаунта')+'</label><input id="sdx-market-level" maxlength="60" required placeholder="Укажите уровень / прогресс"></div>'+
    '<div class="sdx-market-field"><label>Платформа</label><select id="sdx-market-platform"><option value="">Не указано</option>'+platformOptions.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></div>'+
    '<div class="sdx-market-field"><label>'+esc(spec.mythicsLabel || 'Редкие предметы / скины')+'</label><select id="sdx-market-mythics">'+specOptions(spec.mythicOptions,'Не указано')+'</select></div>'+
    '<div class="sdx-market-field"><label>'+esc(spec.passLabel || 'Пропуск / подписка')+'</label><select id="sdx-market-pass">'+specOptions(spec.passOptions,'Не указано')+'</select></div>';
}
function mount() {
  const root=$('sdx-marketplace-root');
  if(!root) return;
  root.innerHTML = `
    <div class="sdx-market-topbar">
      <div class="sdx-market-trust"><span>🛡️</span><div><b>Продажа аккаунтов</b><small>Публикации проходят проверку модератора</small></div></div>
      <div class="sdx-market-top-actions">
        <button type="button" class="sdx-market-secondary" id="sdx-market-sell-btn" data-market-action="sell">＋ Продать свой аккаунт</button>
        <button type="button" class="sdx-market-secondary" data-market-tab="inbox">Сообщения <span id="sdx-market-inbox-count">0</span></button>
        <button type="button" class="sdx-market-secondary" data-market-tab="mine">Мои обновления</button>
        <button type="button" class="sdx-market-primary sdx-market-cabinet-button" id="sdx-market-cabinet-btn" data-market-action="cabinet">👤 Личный кабинет</button>
      </div>
    </div>
    <div class="sdx-market-games" id="sdx-market-games"></div>
    <div class="sdx-market-toolbar">
      <input id="sdx-market-search" type="search" placeholder="Поиск по игре, рангу, уровню или описанию">
      <select id="sdx-market-sort"><option value="newest">Сначала новые</option><option value="price_asc">Сначала дешевле</option><option value="price_desc">Сначала дороже</option></select>
    </div>
    <div class="sdx-market-tabs" id="sdx-market-tabs">
      <button type="button" data-market-tab="list" class="active">Объявления</button>
    </div>
    <div class="sdx-market-modal" id="sdx-market-compose-modal" hidden>
      <div class="sdx-market-modal-card">
        <button class="sdx-market-close" data-market-close="compose" aria-label="Закрыть">×</button>
    <section class="sdx-market-compose">
      <div class="sdx-market-compose-head"><div><b>＋ Продать свой аккаунт</b><small>Публикуйте только собственный аккаунт. Не добавляйте пароли, коды входа и чужие личные данные.</small></div><span class="sdx-market-secure">Вход через аккаунт ShopDrox</span></div>
      <div id="sdx-market-login-note" class="sdx-market-login-note">Войдите через Google, Telegram или Facebook, чтобы создать профиль и публиковать объявления.</div>
      <form id="sdx-market-form" hidden>
        <div class="sdx-market-form-grid">
          <div class="sdx-market-field"><label>Игра</label><select id="sdx-market-game" required></select></div>
          <div class="sdx-market-field"><label>Цена (TJS)</label><input id="sdx-market-price" type="number" min="1" max="1000000" step="0.01" placeholder="Например: 250" required></div>
          <div id="sdx-market-spec-fields" class="sdx-market-spec-grid"></div>
          <div class="sdx-market-field"><label>Короткое название объявления</label><input id="sdx-market-title" maxlength="90" placeholder="Например: Аккаунт с редкими скинами" required></div>
          <div class="sdx-market-field"><label>Краткое описание</label><input id="sdx-market-short" maxlength="120" placeholder="Главные преимущества аккаунта" required></div>
          <div class="sdx-market-field sdx-market-wide"><label>Подробное описание</label><textarea id="sdx-market-description" maxlength="1600" rows="4" placeholder="Опишите уровень, достижения, предметы и состояние аккаунта. Не указывайте пароль или коды." required></textarea></div>
          <div class="sdx-market-field sdx-market-wide"><label>Фотографии аккаунта (до 5)</label><input id="sdx-market-photo-files" type="file" accept="image/jpeg,image/png,image/webp" multiple required><small>Фото будут сжаты перед сохранением. Не загружайте скриншоты с паролями, почтой или личными данными.</small><div id="sdx-market-photo-preview" class="sdx-market-photo-preview"></div></div>
        </div>
        <label class="sdx-market-consent"><input id="sdx-market-consent" type="checkbox" required><span>Подтверждаю, что аккаунт принадлежит мне и информация в объявлении правдивая.</span></label>
        <button class="sdx-market-primary" type="submit" id="sdx-market-submit">Опубликовать на проверку</button>
        <div id="sdx-market-form-status" role="status"></div>
      </form>
    </section>
      </div>
    </div>
    <div class="sdx-market-layout">
      <main><div class="sdx-market-results-head"><b id="sdx-market-results-title">Объявления</b><span id="sdx-market-results-count"></span></div><div id="sdx-market-listings" class="sdx-market-listings"></div></main>
    </div>
    <section class="sdx-market-guide" aria-labelledby="sdx-market-guide-title">
      <div class="sdx-market-guide-heading"><span>SHOPDROX · КРАТКОЕ РУКОВОДСТВО</span><h2 id="sdx-market-guide-title">Продажа и покупка игровых аккаунтов</h2><p>Как войти, разместить объявление, найти продавца и общаться по сделке.</p></div>
      <div class="sdx-market-guide-grid">
        <article class="sdx-market-guide-card"><div class="sdx-market-guide-number">01 · ВХОД</div><h3>Зарегистрируйтесь и откройте кабинет</h3><p>Нажмите «Личный кабинет» и войдите через доступный способ: Google, Telegram или Facebook. После входа профиль и ваши действия будут связаны с этим аккаунтом.</p><ul><li>Используйте свой аккаунт и проверьте имя профиля.</li><li>В кабинете доступны «Мои объявления» и «Сообщения».</li><li>Никому не сообщайте пароль и одноразовые коды авторизации.</li></ul></article>
        <article class="sdx-market-guide-card"><div class="sdx-market-guide-number">02 · ПРОДАЖА</div><h3>Создайте объявление</h3><p>Нажмите отдельную кнопку «Продать свой аккаунт». Выберите игру и доступные для неё категории, укажите цену в TJS, название, характеристики и описание.</p><ul><li>Добавьте до пяти понятных фотографий без личных данных.</li><li>Укажите только актуальные характеристики и честно опишите состояние аккаунта.</li><li>Отправьте объявление на проверку и следите за статусом в «Мои объявления».</li></ul></article>
        <article class="sdx-market-guide-card"><div class="sdx-market-guide-number">03 · ПОКУПКА</div><h3>Изучите объявление перед решением</h3><p>Выберите игру, просмотрите карточку, описание, цену и фотографии. Если информации недостаточно, сначала задайте продавцу вопросы во внутреннем чате.</p><ul><li>Уточните, что именно входит в предложение и актуально ли оно.</li><li>Сравните описание с тем, что продавец может подтвердить.</li><li>Не торопитесь и не переводите деньги, пока не проверили условия и получателя.</li></ul></article>
        <article class="sdx-market-guide-card"><div class="sdx-market-guide-number">04 · ОБЩЕНИЕ</div><h3>Обсудите детали в чате</h3><p>Откройте объявление и используйте чат, чтобы связаться с продавцом. Уточните характеристики, порядок действий и все условия заранее. Историю переписки можно найти во вкладке «Сообщения».</p><ul><li>Не отправляйте пароли от почты, коды входа, банковские данные или документы.</li><li>Остерегайтесь сторонних ссылок, просьб о предоплате и подозрительных предложений.</li><li>Проверьте правила издателя игры: передача аккаунтов может быть ограничена или запрещена.</li></ul></article>
      </div>
      <div class="sdx-market-guide-note"><b>Важно:</b> ShopDrox предоставляет каталог объявлений, модерацию публикаций и чат. Модерация не является гарантией сделки или подтверждением владения аккаунтом. Не передавайте доступ и не совершайте оплату, пока самостоятельно не проверите продавца, предложение и правила игры. Условия оплаты и передачи стороны должны проверить заранее.</div>
    </section>
    <div class="sdx-market-modal" id="sdx-market-detail" hidden><div class="sdx-market-modal-card"><button class="sdx-market-close" data-market-close="detail">×</button><div id="sdx-market-detail-body"></div></div></div>
    <div class="sdx-market-modal" id="sdx-market-chat" hidden><div class="sdx-market-modal-card sdx-market-chat-card"><button class="sdx-market-close" data-market-close="chat">×</button><h3 id="sdx-market-chat-title">Чат по объявлению</h3><p id="sdx-market-chat-sub"></p><div id="sdx-market-chat-messages" class="sdx-market-chat-messages"></div><form id="sdx-market-chat-form"><input id="sdx-market-chat-text" maxlength="1000" placeholder="Напишите продавцу..." required><button class="sdx-market-primary">Отправить</button></form><small class="sdx-market-chat-warning">Не отправляйте пароли, коды входа, банковские данные или личные документы.</small></div></div>
    <div class="sdx-market-modal" id="sdx-market-report" hidden><div class="sdx-market-modal-card"><button class="sdx-market-close" data-market-close="report">×</button><h3>Пожаловаться на объявление</h3><textarea id="sdx-market-report-reason" maxlength="240" rows="3" placeholder="Кратко опишите нарушение"></textarea><button class="sdx-market-primary" id="sdx-market-report-send">Отправить жалобу</button><div id="sdx-market-report-status"></div></div></div>
    <div class="sdx-market-modal" id="sdx-market-profile" hidden><div class="sdx-market-modal-card"><button class="sdx-market-close" data-market-close="profile">×</button><div id="sdx-market-profile-body"></div></div></div>\n    <div class="sdx-market-modal sdx-market-inbox-modal" id="sdx-market-inbox-modal" hidden><div class="sdx-market-modal-card sdx-market-inbox-modal-card"><button class="sdx-market-close" data-market-close="inbox">×</button><div class="sdx-market-inbox-modal-head"><span>SHOPDROX · ЛИЧНЫЕ СООБЩЕНИЯ</span><h2>Все чаты</h2><p>Переписки с покупателями и продавцами в одном месте.</p></div><div id="sdx-market-inbox-modal-body"></div></div></div>
  `;
  const mobileViews=document.createElement('div');
  mobileViews.id='sdx-market-mobile-views';
  mobileViews.innerHTML='<div class="sdx-market-mobile-view" id="sdx-market-mine-view" hidden><div class="sdx-market-mobile-view-head"><b>Мои обновления</b><button type="button" data-market-mobile-close="mine" aria-label="Закрыть">×</button></div><div id="sdx-market-mine-view-content"></div></div>';
  root.appendChild(mobileViews);
  const listingLayout=root.querySelector('.sdx-market-layout');
  const mineHost=$('sdx-market-mine-view-content');
  const mineOriginalParent=listingLayout?.parentNode;
  const mineOriginalNext=listingLayout?.nextSibling;
  const restoreMineLayout=()=>{
    if(listingLayout&&mineOriginalParent&&listingLayout.parentNode!==mineOriginalParent){
      mineOriginalParent.insertBefore(listingLayout,mineOriginalNext);
    }
    const mineView=$('sdx-market-mine-view');if(mineView)mineView.hidden=true;
  };
  root._sdxRestoreMineLayout=restoreMineLayout;
  const gameSelect=$('sdx-market-game');
  gameSelect.innerHTML=marketplaceGames().map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+'</option>').join('');
  syncSpecFields();
  $('sdx-market-game').addEventListener('change',syncSpecFields);
  $('sdx-market-photo-files').addEventListener('change',handlePhotoSelect);
  $('sdx-market-form').addEventListener('submit',publishListing);
  $('sdx-market-chat-form').addEventListener('submit',sendMarketMessage);
  $('sdx-market-report-send').addEventListener('click',sendReport);
  $('sdx-market-profile-body').addEventListener('submit',handleProfileSubmit);
  $('sdx-market-profile-body').addEventListener('change',handleProfileFileChange);
  $('sdx-market-search').addEventListener('input',renderListings);
  $('sdx-market-sort').addEventListener('change',renderListings);
  document.addEventListener('click',handleClick);
  render();
}
async function handlePhotoSelect(event) {
  const files=Array.from(event.target.files || []);
  const status=$('sdx-market-form-status');
  if(files.length>5){if(status)status.textContent='Можно добавить не более 5 фотографий.';event.target.value='';return;}
  photoFiles=[];
  try{
    for(const file of files) photoFiles.push(await photoDataUrl(file));
    $('sdx-market-photo-preview').innerHTML=photoFiles.map((src,i)=>'<img src="'+src+'" alt="Фото '+(i+1)+'">').join('');
    if(status)status.textContent='Фото готовы: '+photoFiles.length;
  }catch(error){photoFiles=[];$('sdx-market-photo-preview').innerHTML='';if(status)status.textContent=error.message;event.target.value='';}
}
async function publishListing(event) {
  event.preventDefault();
  if(!marketUser()){ $('sdx-market-form-status').textContent='Войдите через Google, Telegram или Facebook.';return; }
  if(!photoFiles.length){$('sdx-market-form-status').textContent='Добавьте хотя бы одну фотографию.';return;}
  if(!$('sdx-market-consent').checked)return;
  const uid=currentUser.uid, gameId=$('sdx-market-game').value;
  const game=marketplaceGames().find(g=>g.id===gameId);
  if(!game){$('sdx-market-form-status').textContent='Выберите игру из каталога ShopDrox.';return;}
  const price=Number($('sdx-market-price').value);
  if(!Number.isFinite(price)||price<=0||price>1000000){$('sdx-market-form-status').textContent='Укажите корректную цену.';return;}
  const id='mkt_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8);
  const listing={
    id,sellerUid:uid,sellerName:'Продавец',
    gameId,gameName:game.name,title:$('sdx-market-title').value.trim().slice(0,90),
    level:$('sdx-market-level')?.value.trim().slice(0,60)||'Не указано',
    rank:$('sdx-market-rank')?.value||'',
    category:$('sdx-market-category')?.value||'',
    itemCategory:$('sdx-market-item-category')?.value||'',
    platform:$('sdx-market-platform')?.value||'',
    mythics:$('sdx-market-mythics')?.value||'',
    pass:$('sdx-market-pass')?.value||'',
    price,currency:'TJS',shortDesc:$('sdx-market-short').value.trim().slice(0,120),
    description:$('sdx-market-description').value.trim().slice(0,1600),
    photos:photoFiles.slice(0,5),status:'pending_review',createdAt:Date.now(),updatedAt:Date.now()
  };
  const button=$('sdx-market-submit');button.disabled=true;button.textContent='Отправляем…';
  try{
    const profile=await ensureMarketplaceProfile(currentUser);
    listing.sellerName=profile.displayName;
    await API.set(API.ref(API.db,'publicCommunity/accountListings/'+uid+'/'+id),listing);
    $('sdx-market-form').reset();photoFiles=[];$('sdx-market-photo-preview').innerHTML='';syncSpecFields();
    $('sdx-market-form-status').textContent='Объявление сразу появилось в общем каталоге и отмечено «На проверке». После одобрения покупатели смогут написать вам.';
    await refreshListings();
  }catch(error){
    console.error('ShopDrox marketplace publish failed:',error);
    $('sdx-market-form-status').textContent='Не удалось отправить объявление: '+String(error.message||error.code||'ошибка Firebase');
  }finally{button.disabled=false;button.textContent='Опубликовать на проверку';}
}
async function refreshListings() {
  try{
    const publicSnap=await API.get(API.ref(API.db,'publicCommunity/accountListings'));
    listingsBySeller=publicSnap.exists()?publicSnap.val()||{}:{};
    if(marketUser()){
      const path=ADMIN()?'accountListingSubmissions':'accountListingSubmissions/'+currentUser.uid;
      const privateSnap=await API.get(API.ref(API.db,path));
      submissionsBySeller=ADMIN()?(privateSnap.val()||{}):{[currentUser.uid]:(privateSnap.val()||{})};
    }
    render();
  }catch(error){console.error('Marketplace listings read failed:',error);}
}
function render() {
  const cabinetButton=$('sdx-market-cabinet-btn');
  if(cabinetButton){
    const profile=marketUser()?(marketProfiles[currentUser.uid]||profileRecord||{}):{};
    const name=profile.displayName||profile.nicknameKey||'Профиль';
    const photo=profile.photoURL||currentUser?.photoURL||'';
    cabinetButton.innerHTML=marketUser()?(photo?'<img class="sdx-market-cabinet-avatar" src="'+esc(photo)+'" alt="">':'<span class="sdx-market-cabinet-avatar-fallback">👤</span>')+'<span>'+esc(name)+'</span>':'👤 Личный кабинет';
  }
  const form=$('sdx-market-form'), note=$('sdx-market-login-note');
  if(form)form.hidden=!marketUser();
  if(note)note.hidden=marketUser();
  renderGameTabs();
  if(currentMarketView==='inbox'&&activeInboxRender)activeInboxRender();else renderListings();
  renderSide();
}
function renderGameTabs(){
  const box=$('sdx-market-games');if(!box)return;
  const tabs=[{id:'ALL',name:'Все игры'},...marketplaceGames().map(g=>({id:g.id,name:g.name}))];
  box.innerHTML=tabs.map(g=>'<button type="button" class="'+(selectedGame===g.id?'active':'')+'" data-market-game="'+esc(g.id)+'">'+esc(g.name)+'</button>').join('');
}
function visibleListings(){
  const q=String($('sdx-market-search')?.value||'').trim().toLowerCase();
  return flattenListings().filter(item=>{
    const own=marketUser()&&item.sellerUid===currentUser.uid;
    if(ADMIN()){if(selectedStatus==='mine'&&(!marketUser()||!own))return false;if(selectedStatus==='pending'&&item.status!=='pending_review')return false;}
    else if(['rejected','paused','sold'].includes(item.status)&&!own)return false;
    if(selectedGame!=='ALL'&&item.gameId!==selectedGame)return false;
    if(selectedStatus==='mine'&&!own)return false;
    const hay=[item.gameName,item.title,item.level,item.rank,item.category,item.itemCategory,item.platform,item.mythics,item.pass,item.shortDesc,item.description,marketProfiles[item.sellerUid]?.displayName,item.sellerName].filter(Boolean).join(' ').toLowerCase();
    if(q&&!hay.includes(q))return false;
    return true;
  });
}
function renderListings(){
  const box=$('sdx-market-listings');if(!box)return;
  const list=visibleListings();
  const sort=$('sdx-market-sort')?.value||'newest';
  list.sort((a,b)=>sort==='price_asc'?a.price-b.price:sort==='price_desc'?b.price-a.price:Number(b.createdAt||0)-Number(a.createdAt||0));
  $('sdx-market-results-count').textContent=list.length+' объявлений';
  const title=selectedStatus==='mine'?'Мои объявления':selectedStatus==='pending'?'Объявления на проверке':'Игровые аккаунты';
  $('sdx-market-results-title').textContent=title;
  if(!list.length){box.innerHTML='<div class="sdx-market-empty">Объявлений пока нет. Измените фильтр или опубликуйте свой аккаунт.</div>';return;}
  box.innerHTML=list.map(item=>{
    const own=marketUser()&&item.sellerUid===currentUser.uid;
    const photo=Array.isArray(item.photos)?item.photos[0]:'';
    const seller=marketProfiles[item.sellerUid]||{};
    const ready=item.status==='approved'||item.status==='pending_review';
    const moderation=ADMIN()&&item.status==='pending_review'?'<button class="sdx-market-secondary" data-market-status="approved" data-market-seller="'+esc(item.sellerUid)+'" data-market-id="'+esc(item.id)+'">Одобрить</button><button class="sdx-market-secondary" data-market-status="rejected" data-market-seller="'+esc(item.sellerUid)+'" data-market-id="'+esc(item.id)+'">Отклонить</button>':'';
    return '<article class="sdx-market-card"><button class="sdx-market-card-main" data-market-open="'+esc(item.id)+'"><img src="'+esc(photo)+'" alt="Фото аккаунта" loading="lazy"><div class="sdx-market-card-info"><div class="sdx-market-card-game">'+esc(item.gameName)+' · '+esc(item.platform||'Аккаунт')+'</div><b>'+esc(item.title)+'</b><div class="sdx-market-card-meta">Уровень: '+esc(item.level||'—')+(item.rank?' · '+esc(item.rank):'')+(item.mythics?' · '+esc(item.mythics):'')+'</div><div class="sdx-market-card-desc">'+esc(item.shortDesc)+'</div><small>Продавец: '+esc(seller.displayName||item.sellerName||'Участник')+'</small></div><div class="sdx-market-card-price"><b>'+Number(item.price).toLocaleString('ru-RU')+' TJS</b><small>'+esc(statusLabel(item.status))+'</small></div></button><div class="sdx-market-card-foot"><span>'+[item.category,item.itemCategory].filter(Boolean).map(esc).join(' · ')+'</span><div class="sdx-market-card-actions"><button class="sdx-market-secondary" data-market-chat="'+esc(item.id)+'" '+(ready?'':'disabled')+'>Чат</button><button class="sdx-market-primary" data-market-buy="'+esc(item.id)+'" '+(ready?'':'disabled')+'>Купить</button><button class="sdx-market-secondary" data-market-open="'+esc(item.id)+'">Свойства</button>'+moderation+'</div></div></article>';
  }).join('');
}
function renderSide(){
  const inboxCount=Object.values(inboxData||{}).reduce((n,byListing)=>n+Object.values(byListing||{}).reduce((m,byBuyer)=>m+Object.keys(byBuyer||{}).length,0),0);
  const buyerCount=Object.keys(buyerInboxData||{}).length;
  const badge=$('sdx-market-inbox-count');
  if(badge)badge.textContent=String(Math.max(inboxCount,buyerCount));
}
const MARKET_NICK_RE=/^[a-z][a-z0-9_]{2,19}$/;
const RESERVED_NICK_RE=/^(admin|administrator|moderator|mod|shopdrox|support|staff|official)/;
function isReservedMarketplaceNick(name){return RESERVED_NICK_RE.test(String(name||''));}
async function claimMarketplaceNickname(uid,name){
  const key=String(name||'').trim().toLowerCase();
  if(!MARKET_NICK_RE.test(key))throw new Error('Ник должен содержать 3–20 английских символов, цифр или _. Начните с буквы.');
  if(isReservedMarketplaceNick(key)&&!(key==='admin'&&ADMIN()))throw new Error('Этот ник уже занят или зарезервирован. Выберите другой.');
  const result=await API.runTransaction(API.ref(API.db,'accountMarketNicknames/'+key),current=>current===null||current===uid?uid:undefined);
  if(!result.committed)throw new Error('Этот ник уже занят. Выберите другой.');
  return key;
}
async function releaseMarketplaceNickname(uid,key){
  const name=String(key||'').toLowerCase();
  if(!name)return;
  try{await API.runTransaction(API.ref(API.db,'accountMarketNicknames/'+name),current=>current===uid?null:undefined);}catch(error){console.warn('Marketplace nickname release failed:',error);}
}
async function ensureMarketplaceProfile(user){
  if(!user?.uid)return null;
  const ref=API.ref(API.db,'accountMarketProfiles/'+user.uid),snap=await API.get(ref),old=snap.val()||{};
  let name=String(old.nicknameKey||old.displayName||'').trim().toLowerCase();
  if(!MARKET_NICK_RE.test(name)||(isReservedMarketplaceNick(name)&&!(name==='admin'&&ADMIN())))name='';
  if(name){try{name=await claimMarketplaceNickname(user.uid,name);}catch(_){name='';}}
  if(!name){
    const suffix=String(user.uid).toLowerCase().replace(/[^a-z0-9]/g,'').slice(-13)||'member';
    const preferred=ADMIN()?'admin':'player_'+suffix;
    name=await claimMarketplaceNickname(user.uid,preferred);
  }
  const photoURL=String(old.photoURL||user.photoURL||'');
  const profile={uid:user.uid,displayName:name,nicknameKey:name,photoURL,createdAt:Number(old.createdAt||Date.now()),updatedAt:Date.now()};
  if(!snap.exists()||old.displayName!==name||old.nicknameKey!==name||old.photoURL!==photoURL)await API.set(ref,profile);
  const oldKey=String(old.nicknameKey||old.displayName||'').toLowerCase();
  if(oldKey&&oldKey!==name)await releaseMarketplaceNickname(user.uid,oldKey);
  return profile;
}
function profileStars(reviews){
  const rows=Object.values(reviews||{}).filter(x=>x&&Number(x.rating)>=1&&Number(x.rating)<=5);
  const avg=rows.length?rows.reduce((n,x)=>n+Number(x.rating),0)/rows.length:0;
  const cls=!rows.length?'sdx-market-rating-yellow':avg<2.5?'sdx-market-rating-red':avg<4?'sdx-market-rating-yellow':'sdx-market-rating-green';
  return {count:rows.length,avg,cls,stars:rows.length?'★'.repeat(Math.round(avg))+'☆'.repeat(5-Math.round(avg)):'☆☆☆☆☆'};
}
function openProfile(uid){
  if(!uid)return;
  selectedSellerUid=uid;profileRecord=null;profileReviews={};profileComments={};
  const modal=$('sdx-market-profile');modal.hidden=false;
  const body=$('sdx-market-profile-body');body.innerHTML='<div class="sdx-market-empty">Загружаем профиль продавца…</div>';
  [stopProfile,stopProfileReviews,stopProfileComments].forEach(fn=>{if(fn)fn();});
  stopProfile=API.onValue(API.ref(API.db,'accountMarketProfiles/'+uid),snap=>{profileRecord=snap.val()||{};renderProfile();},err=>{console.error(err);body.innerHTML='<div class="sdx-market-empty">Не удалось загрузить профиль.</div>';});
  stopProfileReviews=API.onValue(API.ref(API.db,'accountMarketReviews/'+uid),snap=>{profileReviews=snap.val()||{};renderProfile();},err=>console.warn('Profile reviews unavailable',err));
  stopProfileComments=API.onValue(API.ref(API.db,'accountMarketProfileComments/'+uid),snap=>{profileComments=snap.val()||{};renderProfile();},err=>console.warn('Profile comments unavailable',err));
}
function renderProfile(){
  const body=$('sdx-market-profile-body');if(!body||!selectedSellerUid)return;
  const uid=selectedSellerUid, own=marketUser()&&currentUser.uid===uid;
  const p=profileRecord||{},name=p.displayName||'Продавец ShopDrox',photo=p.photoURL||'';
  const rating=profileStars(profileReviews);
  const reviews=Object.values(profileReviews||{}).filter(Boolean).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
  const comments=Object.values(profileComments||{}).filter(Boolean).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
  const listings=flattenListings().filter(x=>x.sellerUid===uid&&x.status==='approved');
  body.innerHTML='<div class="sdx-market-profile-head">'+(photo?'<img src="'+esc(photo)+'" alt="Аватар продавца">':'<span class="sdx-market-avatar-fallback">👤</span>')+'<div><h2>'+esc(name)+'</h2><div class="sdx-market-stars '+rating.cls+'">'+rating.stars+'</div><small>'+rating.avg.toFixed(1)+' / 5 · '+rating.count+' отзывов · '+listings.length+' объявлений</small></div></div>'+

  (own?'<form id="sdx-market-profile-edit" class="sdx-market-profile-section"><h3>Настройки профиля</h3><label class="sdx-market-field">Никнейм (3–20 английских символов)<input id="sdx-market-profile-name" maxlength="20" pattern="[A-Za-z][A-Za-z0-9_]{2,19}" value="'+esc(name)+'" required></label><label class="sdx-market-field">Фото профиля<input id="sdx-market-profile-photo" type="file" accept="image/jpeg,image/png,image/webp"></label><small>Можно оставить фото Google, Facebook или Telegram либо загрузить своё.</small><button class="sdx-market-primary" type="submit">Сохранить профиль</button><div id="sdx-market-profile-status"></div></form>':'')+
  '<div class="sdx-market-profile-section"><h3>Объявления продавца</h3>'+(listings.map(x=>'<div class="sdx-market-profile-entry"><b>'+esc(x.gameName)+' · '+esc(x.title)+'</b><small>'+Number(x.price).toLocaleString('ru-RU')+' TJS</small><button class="sdx-market-secondary" data-market-open="'+esc(x.id)+'">Посмотреть</button></div>').join('')||'<small>Активных объявлений нет.</small>')+'</div>'+
  '<div class="sdx-market-profile-section"><h3>Отзывы участников</h3>'+(reviews.map(x=>'<div class="sdx-market-profile-entry"><b>'+esc(x.reviewerName||'Участник')+' · <span class="'+(Number(x.rating)<2.5?'sdx-market-rating-red':Number(x.rating)<4?'sdx-market-rating-yellow':'sdx-market-rating-green')+'">'+('★'.repeat(Number(x.rating))+'☆'.repeat(5-Number(x.rating)))+'</span></b><div>'+esc(x.text)+'</div><small>'+new Date(Number(x.createdAt||0)).toLocaleDateString('ru-RU')+'</small></div>').join('')||'<small>Отзывов пока нет.</small>')+'</div>'+
  (marketUser()&&!own?'<form id="sdx-market-review-form" class="sdx-market-profile-section"><h3>Оставить отзыв</h3><label class="sdx-market-field">Оценка<select id="sdx-market-review-rating"><option value="5">5 — Отлично</option><option value="4">4 — Хорошо</option><option value="3">3 — Нормально</option><option value="2">2 — Плохо</option><option value="1">1 — Очень плохо</option></select></label><textarea id="sdx-market-review-text" maxlength="500" rows="3" placeholder="Опишите свой опыт общения с продавцом" required></textarea><button class="sdx-market-primary">Отправить отзыв</button><small>Один отзыв на профиль от одного участника. Отзыв не считается подтверждением покупки.</small></form>':'')+
  '<div class="sdx-market-profile-section"><h3>Комментарии</h3>'+(comments.map(x=>'<div class="sdx-market-profile-entry"><b>'+esc(x.authorName||'Участник')+'</b><div>'+esc(x.text)+'</div><small>'+new Date(Number(x.createdAt||0)).toLocaleDateString('ru-RU')+'</small></div>').join('')||'<small>Комментариев пока нет.</small>')+'</div>'+
  (marketUser()?'<form id="sdx-market-comment-form" class="sdx-market-profile-section"><h3>Написать комментарий</h3><textarea id="sdx-market-comment-text" maxlength="500" rows="2" placeholder="Комментарий к профилю" required></textarea><button class="sdx-market-primary">Отправить комментарий</button></form>':'')+
  (marketUser()&&!own?'<div class="sdx-market-profile-section"><button class="sdx-market-secondary" data-market-seller-report="'+esc(uid)+'">Пожаловаться на продавца</button></div>':'');
}
async function handleProfileFileChange(event){
  if(event.target.id!=='sdx-market-profile-photo'||!event.target.files?.[0])return;
  const file=event.target.files[0];
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>2*1024*1024){alert('Выберите JPG, PNG или WebP до 2 МБ.');event.target.value='';return;}
}
async function handleProfileSubmit(event){
  const form=event.target;
  if(form.id==='sdx-market-profile-edit'){
    event.preventDefault();if(!marketUser()||currentUser.uid!==selectedSellerUid)return;
    const status=$('sdx-market-profile-status');status.textContent='Сохраняем…';
    try{
      const name=String($('sdx-market-profile-name').value||'').trim().toLowerCase();
      if(!MARKET_NICK_RE.test(name))throw new Error('Используйте 3–20 английских букв, цифр или _. Ник должен начинаться с буквы.');
      if(isReservedMarketplaceNick(name)&&!(name==='admin'&&ADMIN()))throw new Error('Этот ник уже занят или зарезервирован. Выберите другой.');
      let photoURL=profileRecord?.photoURL||currentUser.photoURL||'';
      const file=$('sdx-market-profile-photo').files?.[0];
      if(file){if(!API.uploadMarketplaceAvatar)throw new Error('Загрузка фото пока недоступна.');photoURL=await API.uploadMarketplaceAvatar(currentUser.uid,file);}
      const old=profileRecord||{};
      const oldKey=String(old.nicknameKey||old.displayName||'').toLowerCase();
      const newKey=await claimMarketplaceNickname(currentUser.uid,name);
      try{
        await API.set(API.ref(API.db,'accountMarketProfiles/'+currentUser.uid),{uid:currentUser.uid,displayName:newKey,nicknameKey:newKey,photoURL,createdAt:Number(old.createdAt||Date.now()),updatedAt:Date.now()});
      }catch(error){if(oldKey!==newKey)await releaseMarketplaceNickname(currentUser.uid,newKey);throw error;}
      if(oldKey&&oldKey!==newKey)await releaseMarketplaceNickname(currentUser.uid,oldKey);
      profileRecord={...(profileRecord||{}),uid:currentUser.uid,displayName:newKey,nicknameKey:newKey,photoURL};
      status.textContent='Профиль сохранён.';
    }catch(error){status.textContent='Ошибка: '+String(error.message||error);}
    return;
  }
  if(form.id==='sdx-market-review-form'){
    event.preventDefault();if(!marketUser()||!selectedSellerUid||currentUser.uid===selectedSellerUid)return;
    const ref=API.ref(API.db,'accountMarketReviews/'+selectedSellerUid+'/'+currentUser.uid);
    try{
      const existing=await API.get(ref);if(existing.exists()){alert('Вы уже оставляли отзыв этому продавцу.');return;}
      const rating=Number($('sdx-market-review-rating').value),text=String($('sdx-market-review-text').value||'').trim();
      if(!text) return;
      await API.set(ref,{sellerUid:selectedSellerUid,reviewerUid:currentUser.uid,reviewerName:String(currentUser.displayName||'Участник').slice(0,48),rating,text:text.slice(0,500),createdAt:Date.now()});
      form.reset();
    }catch(error){alert('Не удалось отправить отзыв: '+String(error.message||error));}
    return;
  }
  if(form.id==='sdx-market-comment-form'){
    event.preventDefault();if(!marketUser()||!selectedSellerUid)return;
    const text=String($('sdx-market-comment-text').value||'').trim();if(!text)return;
    const id='cmt_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7);
    try{await API.set(API.ref(API.db,'accountMarketProfileComments/'+selectedSellerUid+'/'+id),{id,sellerUid:selectedSellerUid,ownerUid:currentUser.uid,authorName:String(currentUser.displayName||'Участник').slice(0,48),text:text.slice(0,500),createdAt:Date.now()});form.reset();}
    catch(error){alert('Не удалось отправить комментарий: '+String(error.message||error));}
  }
}
async function deleteReport(key){
  if(!ADMIN())return;
  const [rawId,uid]=key.split('|');
  try{
    if(rawId.startsWith('seller:'))await API.remove(API.ref(API.db,'accountMarketSellerReports/'+rawId.slice(7)+'/'+uid));
    else await API.remove(API.ref(API.db,'accountMarketReports/'+rawId+'/'+uid));
  }catch(error){alert('Не удалось закрыть жалобу: '+String(error.message||error));}
}
function findListing(id){return flattenListings().find(x=>String(x.id)===String(id));}
function handleClick(event){
  const openCompose=event.target.closest('[data-market-open-compose]');
  if(openCompose){$('sdx-market-compose-modal').hidden=false;return;}
  const game=event.target.closest('[data-market-game]');
  if(game){selectedGame=game.dataset.marketGame;currentMarketView='list';activeInboxRender=null;renderGameTabs();renderListings();return;}
  const tab=event.target.closest('[data-market-tab]');
  if(tab){const key=tab.dataset.marketTab;selectedStatus=key==='mine'?'mine':'all';if(key==='inbox'){currentMarketView='inbox';openInbox();return;}currentMarketView=key==='mine'?'mine':'list';activeInboxRender=null;renderListings();if(key==='mine'&&window.matchMedia('(max-width:700px)').matches){const view=$('sdx-market-mine-view'),host=$('sdx-market-mine-view-content'),layout=$('sdx-market-listings')?.closest('.sdx-market-layout');if(view&&host&&layout){host.appendChild(layout);view.hidden=false;}}return;}
  const thread=event.target.closest('[data-market-open-thread]');
  if(thread){openInboxThread(thread.dataset.marketOpenThread);return;}
  const open=event.target.closest('[data-market-open]');
  if(open){const item=findListing(open.dataset.marketOpen);if(item)openDetail(item);return;}
  const action=event.target.closest('[data-market-action]');
  if(action?.dataset.marketAction==='login'){$('google-modal')?.classList.add('open');return;}
  if(action?.dataset.marketAction==='sell'){
    if(!marketUser()){
      const note=$('sdx-market-login-note');
      if(note)note.textContent='Чтобы продать аккаунт, сначала войдите через Google, Telegram или Facebook.';
      $('google-modal')?.classList.add('open');
      return;
    }
    $('sdx-market-compose-modal').hidden=false;
    return;
  }
  if(action?.dataset.marketAction==='cabinet'){
    if(!marketUser()){
      $('google-modal')?.classList.add('open');
      return;
    }
    selectedStatus='mine';currentMarketView='mine';activeInboxRender=null;
    document.querySelectorAll('#sdx-market-tabs [data-market-tab]').forEach(button=>button.classList.toggle('active',button.dataset.marketTab==='mine'));
    renderListings();
    openProfile(currentUser.uid);
    return;
  }
  const del=event.target.closest('[data-market-delete]');
  if(del){deleteOwnListing(del.dataset.marketDelete);return;}
  const status=event.target.closest('[data-market-status]');
  if(status){moderateListing(status.dataset.marketSeller,status.dataset.marketId,status.dataset.marketStatus);return;}
  const mobileClose=event.target.closest('[data-market-mobile-close]');
  if(mobileClose){if(mobileClose.dataset.marketMobileClose==='mine'){$('sdx-marketplace-root')?._sdxRestoreMineLayout?.();return;}}
    const close=event.target.closest('[data-market-close]');
  if(close){if(close.dataset.marketClose==='inbox'){$('sdx-market-inbox-modal').hidden=true;return;}closeModal(close.dataset.marketClose);return;}
  const report=event.target.closest('[data-market-report]');
  if(report){selectedListing=findListing(report.dataset.marketReport);selectedSellerUid=selectedListing?.sellerUid||null;$('sdx-market-report').hidden=false;return;}
  const sellerReport=event.target.closest('[data-market-seller-report]');
  if(sellerReport){selectedListing=null;selectedSellerUid=sellerReport.dataset.marketSellerReport;$('sdx-market-report').hidden=false;return;}
  const chat=event.target.closest('[data-market-chat]');
  if(chat){const item=findListing(chat.dataset.marketChat);if(item)openChat(item);return;}
  const buy=event.target.closest('[data-market-buy]');
  if(buy){const item=findListing(buy.dataset.marketBuy);if(item){openChat(item);const input=$('sdx-market-chat-text');if(input&&!$('sdx-market-chat').hidden){input.value='Здравствуйте! Хочу купить этот аккаунт. Подскажите, пожалуйста, условия сделки.';input.focus();}}return;}
  const profile=event.target.closest('[data-market-profile]');
  if(profile){openProfile(profile.dataset.marketProfile);return;}
  const reportChat=event.target.closest('[data-market-report-chat]');
  if(reportChat){const [sellerUid,listingId,buyerUid]=reportChat.dataset.marketReportChat.split('|');const item=findListing(listingId)||{id:listingId,sellerUid,gameName:'Игровой аккаунт',title:'Объявление'};openChat({...item,sellerUid,id:listingId},buyerUid);return;}
  const reportDelete=event.target.closest('[data-market-report-delete]');
  if(reportDelete){deleteReport(reportDelete.dataset.marketReportDelete);return;}
}
function openDetail(item){
  selectedListing=item;
  const body=$('sdx-market-detail-body');
  const photos=(item.photos||[]).map((src,i)=>'<img src="'+esc(src)+'" alt="Фото '+(i+1)+'">').join('');
  const own=marketUser()&&item.sellerUid===currentUser.uid;
  const specs=[
    ['Категория',item.category],['Предметы / коллекция',item.itemCategory],
    ['Ранг / звание',item.rank],['Уровень',item.level],['Платформа',item.platform],
    ['Редкие предметы / скины',item.mythics],['Пропуск / подписка',item.pass]
  ].filter(row=>row[1]);
  const seller=marketProfiles[item.sellerUid]||{};
  const ready=item.status==='approved'||item.status==='pending_review';
  body.innerHTML='<div class="sdx-market-detail-grid"><div><div class="sdx-market-detail-photos">'+(photos||'<div class="sdx-market-empty">Фотографии не добавлены</div>')+'</div></div><div><span class="sdx-market-pill">СВОЙСТВА АККАУНТА · '+esc(item.gameName||'Игра')+' · '+esc(statusLabel(item.status))+'</span><h2>'+esc(item.title)+'</h2><div class="sdx-market-detail-price">'+esc(Number(item.price||0).toLocaleString('ru-RU'))+' '+esc(item.currency||'TJS')+'</div><div class="sdx-market-specs">'+specs.map(row=>'<div><span>'+esc(row[0])+'</span><b>'+esc(row[1])+'</b></div>').join('')+'</div><p class="sdx-market-detail-description">'+esc(item.description||item.shortDesc||'Описание не добавлено')+'</p><p class="sdx-market-pill">Продавец: '+esc(seller.displayName||item.sellerName||'Участник')+'</p><button class="sdx-market-secondary" data-market-profile="'+esc(item.sellerUid)+'">Открыть профиль продавца</button><div class="sdx-market-detail-actions">'+(own?'<span class="sdx-market-pill">Это ваше объявление</span>':ready?'<button class="sdx-market-secondary" data-market-chat="'+esc(item.id)+'">Чат</button><button class="sdx-market-primary" data-market-buy="'+esc(item.id)+'">Купить</button>':'<span class="sdx-market-pill">Чат и покупка откроются после проверки объявления.</span>')+(own||ADMIN()?'<button class="sdx-market-secondary" data-market-delete="'+esc(item.id)+'">Удалить объявление</button>':'')+'<button class="sdx-market-secondary" data-market-report="'+esc(item.id)+'">Пожаловаться</button></div></div></div>';
  $('sdx-market-detail').hidden=false;
}
function closeModal(which){
  if(which==='compose')$('sdx-market-compose-modal').hidden=true;
  if(which==='detail')$('sdx-market-detail').hidden=true;
  if(which==='chat'){$('sdx-market-chat').hidden=true;if(stopChat){stopChat();stopChat=null;}activeThread=null;}
  if(which==='report')$('sdx-market-report').hidden=true;
  if(which==='profile'){$('sdx-market-profile').hidden=true;[stopProfile,stopProfileReviews,stopProfileComments].forEach(fn=>{if(fn)fn();});stopProfile=stopProfileReviews=stopProfileComments=null;}
}
function openChat(item,buyerUidOverride=''){
  if(!marketUser()){alert('Для переписки войдите через Google, Telegram или Facebook.');$('google-modal')?.classList.add('open');return;}
  const buyerUid=buyerUidOverride||currentUser.uid;
  if(!ADMIN()&&buyerUid===item.sellerUid){alert('Нельзя открыть чат с самим собой.');return;}
  activeThread={sellerUid:item.sellerUid,listingId:item.id,buyerUid,item};
  $('sdx-market-chat-title').textContent='Чат: '+item.gameName+' · '+item.title;
  $('sdx-market-chat-sub').textContent='Продавец: '+(marketProfiles[item.sellerUid]?.displayName||item.sellerName||'Продавец')+' · Объявление '+item.id;
  $('sdx-market-chat').hidden=false;
  if(stopChat){stopChat();stopChat=null;}
  const path='accountMarketChats/'+item.sellerUid+'/'+item.id+'/'+buyerUid;
  stopChat=API.onValue(API.ref(API.db,path),snap=>renderChat(snap.val()||{}),error=>{
    console.error('Marketplace chat read failed:',error);
    $('sdx-market-chat-messages').textContent='Нет доступа к этому чату. Проверьте вход Google и правила Firebase.';
  });
}
function marketplaceMessageMarkup(m){
  const profile=marketProfiles[m.senderUid]||{};
  const name=profile.displayName||m.senderName||'Участник';
  const photo=m.senderPhotoURL||profile.photoURL||'';
  const avatar=photo?'<img class="sdx-market-message-avatar" src="'+esc(photo)+'" alt="">':'<span class="sdx-market-message-avatar-fallback">👤</span>';
  return '<div class="sdx-market-message '+(m.senderUid===currentUser?.uid?'mine':'')+'"><div class="sdx-market-message-author">'+avatar+'<b>'+esc(name)+'</b>'+(m.senderRole==='admin'?'<small class="sdx-market-admin-tag">ADMIN</small>':'')+'</div><p>'+esc(m.text)+'</p><small>'+new Date(Number(m.createdAt||0)).toLocaleString('ru-RU')+'</small></div>';
}
function renderChat(messages){
  const box=$('sdx-market-chat-messages');if(!box)return;
  const rows=Object.values(messages||{}).filter(Boolean).sort((a,b)=>Number(a.createdAt||0)-Number(b.createdAt||0));
  box.innerHTML=rows.length?rows.map(marketplaceMessageMarkup).join(''):'<div class="sdx-market-empty">Начните диалог с продавцом. Не отправляйте пароли или коды.</div>';
  box.scrollTop=box.scrollHeight;
}
async function sendMarketMessage(event){
  event.preventDefault();
  if(!marketUser()||!activeThread)return;
  const input=$('sdx-market-chat-text'),text=String(input.value||'').trim();
  if(!text||text.length>1000)return;
  const id='msg_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7);
  try{
    const profile=await ensureMarketplaceProfile(currentUser);
    const role=ADMIN()?'admin':currentUser.uid===activeThread.sellerUid?'seller':'buyer';
    const message={id,ownerUid:currentUser.uid,senderUid:currentUser.uid,senderName:profile.displayName,senderPhotoURL:profile.photoURL||'',senderRole:role,text,createdAt:Date.now()};
    await API.set(API.ref(API.db,'accountMarketChats/'+activeThread.sellerUid+'/'+activeThread.listingId+'/'+activeThread.buyerUid+'/'+id),message);
    const threadKey=activeThread.sellerUid+'_'+activeThread.listingId;
    await API.set(API.ref(API.db,'accountMarketBuyerThreads/'+activeThread.buyerUid+'/'+threadKey),{
      ownerUid:activeThread.buyerUid,sellerUid:activeThread.sellerUid,listingId:activeThread.listingId,buyerUid:activeThread.buyerUid,updatedAt:Date.now(),lastText:text.slice(0,120)
    });
    input.value='';
  }catch(error){console.error('Marketplace chat send failed:',error);alert('Не удалось отправить сообщение. Проверьте правила Firebase.');}
}
async function pruneDeletedBuyerThreads(){
  if(!marketUser()||!publicListingsLoaded)return;
  for(const [key,meta] of Object.entries(buyerInboxData||{})){
    if(meta?.sellerUid&&meta?.listingId&&!listingsBySeller?.[meta.sellerUid]?.[meta.listingId]){
      API.remove(API.ref(API.db,'accountMarketBuyerThreads/'+currentUser.uid+'/'+key)).catch(error=>console.warn('Stale buyer chat cleanup failed:',error));
    }
  }
}
function openInbox(){
  currentMarketView='inbox';
  if(!marketUser()){alert('Для чатов войдите через Google, Telegram или Facebook.');$('google-modal')?.classList.add('open');return;}
  if(stopInbox){stopInbox();stopInbox=null;}
  if(stopBuyerInbox){stopBuyerInbox();stopBuyerInbox=null;}
  if(stopChat){stopChat();stopChat=null;}
  activeThread=null;
  const renderInboxRows=()=>{
    const rows=[];
    Object.entries(sellerInboxData||{}).forEach(([listingId,byBuyer])=>Object.entries(byBuyer||{}).forEach(([buyerUid,msgs])=>rows.push({sellerUid:currentUser.uid,listingId,buyerUid,msgs,kind:'seller'})));
    Object.values(buyerInboxData||{}).forEach(meta=>{
      if(meta&&meta.sellerUid&&meta.listingId) rows.push({sellerUid:meta.sellerUid,listingId:meta.listingId,buyerUid:currentUser.uid,msgs:{},kind:'buyer',lastText:meta.lastText||'',updatedAt:Number(meta.updatedAt||0)});
    });
    const unique=new Map(rows.map(r=>[r.sellerUid+'|'+r.listingId+'|'+r.buyerUid,r]));
    const conversations=Array.from(unique.values()).map(row=>{
      const item=allListings.find(x=>x.id===row.listingId)||{gameName:'Аккаунт',title:row.listingId,sellerUid:row.sellerUid};
      const msgs=Object.values(row.msgs||{}).filter(Boolean).sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
      const last=msgs[0];
      return {...row,item,lastText:last?.text||row.lastText||'Откройте диалог',updatedAt:Number(last?.createdAt||row.updatedAt||0),messageCount:msgs.length};
    }).sort((a,b)=>b.updatedAt-a.updatedAt);
    const entries=conversations.map(row=>{
      const contactUid=row.kind==='buyer'?row.sellerUid:row.buyerUid;
      const contact=marketProfiles[contactUid]||{};
      const avatar=contact.photoURL?'<img class="sdx-market-chat-avatar" src="'+esc(contact.photoURL)+'" alt="">':'<span class="sdx-market-chat-avatar-fallback">👤</span>';
      return '<button type="button" class="sdx-market-chat-row" data-market-open-thread="'+esc(row.sellerUid)+'|'+esc(row.listingId)+'|'+esc(row.buyerUid)+'">'+avatar+'<span class="sdx-market-chat-row-info"><b>'+esc(row.item.gameName+' · '+row.item.title)+'</b><small>'+esc(contact.displayName||(row.kind==='buyer'?'Продавец':'Покупатель'))+'</small><span>'+esc(row.lastText)+'</span></span></button>';
    }).join('');
    const side=$('sdx-market-side-content');
    if(side)side.innerHTML='';
      const modalBody=$('sdx-market-inbox-modal-body');
    if(modalBody)modalBody.innerHTML='<div class="sdx-market-messages-layout"><div class="sdx-market-message-list"><div class="sdx-market-message-list-title">Все переписки</div><div class="sdx-market-chat-rows">'+(entries||'<div class="sdx-market-message-empty">Пока нет сообщений.</div>')+'</div></div><section class="sdx-market-inbox-thread" id="sdx-market-inbox-thread"><div class="sdx-market-message-preview"><div><b>Выберите диалог слева.</b><p>Здесь появится переписка с продавцом или покупателем.</p></div></div></section></div>';
    $('sdx-market-results-title').textContent='Сообщения';
    $('sdx-market-results-count').textContent=conversations.length+' диалогов';
    $('sdx-market-inbox-count').textContent=String(conversations.length);
    if(activeThread)openInboxThread(activeThread.sellerUid+'|'+activeThread.listingId+'|'+activeThread.buyerUid);
  };
  activeInboxRender=renderInboxRows;
  $('sdx-market-inbox-modal').hidden=false;
  stopInbox=API.onValue(API.ref(API.db,'accountMarketChats/'+currentUser.uid),snap=>{sellerInboxData=snap.val()||{};renderInboxRows();},error=>console.warn('Seller inbox read failed:',error));
  stopBuyerInbox=API.onValue(API.ref(API.db,'accountMarketBuyerThreads/'+currentUser.uid),snap=>{buyerInboxData=snap.val()||{};pruneDeletedBuyerThreads();renderInboxRows();},error=>console.warn('Buyer inbox read failed:',error));
}
function openInboxThread(key){
  const [sellerUid,listingId,buyerUid]=String(key||'').split('|');
  if(!sellerUid||!listingId||!buyerUid)return;
  const item=allListings.find(x=>String(x.id)===String(listingId))||{id:listingId,sellerUid,gameName:'Аккаунт',title:listingId,sellerName:'Продавец'};
  activeThread={sellerUid,listingId,buyerUid,item};
  if(stopChat){stopChat();stopChat=null;}
  const pane=$('sdx-market-inbox-thread');if(!pane)return;
  pane.innerHTML='<div class="sdx-market-inbox-head"><div><b>'+esc(item.gameName+' · '+item.title)+'</b><small>Переписка по объявлению</small></div></div><div id="sdx-market-inbox-messages" class="sdx-market-inbox-messages"><div class="sdx-market-message-empty">Загружаем сообщения…</div></div><form id="sdx-market-inbox-form" class="sdx-market-inbox-form"><input id="sdx-market-inbox-text" maxlength="1000" placeholder="Напишите сообщение..." required><button class="sdx-market-primary" type="submit">Отправить</button></form><small class="sdx-market-chat-warning">Не отправляйте пароли, коды входа или личные данные.</small>';
  $('sdx-market-inbox-form').addEventListener('submit',sendInboxMessage);
  stopChat=API.onValue(API.ref(API.db,'accountMarketChats/'+sellerUid+'/'+listingId+'/'+buyerUid),snap=>renderInboxMessages(snap.val()||{}),error=>{
    console.error('Marketplace inbox thread read failed:',error);
    const box=$('sdx-market-inbox-messages');if(box)box.textContent='Не удалось загрузить переписку. Проверьте доступ к чату.';
  });
}
function renderInboxMessages(messages){
  const box=$('sdx-market-inbox-messages');if(!box)return;
  const rows=Object.values(messages||{}).filter(Boolean).sort((a,b)=>Number(a.createdAt||0)-Number(b.createdAt||0));
  box.innerHTML=rows.length?rows.map(marketplaceMessageMarkup).join(''):'<div class="sdx-market-empty">Начните переписку. Не отправляйте пароли и коды.</div>';
  box.scrollTop=box.scrollHeight;
}
async function sendInboxMessage(event){
  event.preventDefault();
  if(!marketUser()||!activeThread)return;
  const input=$('sdx-market-inbox-text'),messageText=String(input?.value||'').trim();
  if(!messageText||messageText.length>1000)return;
  const id='msg_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7);
  try{
    const profile=await ensureMarketplaceProfile(currentUser);
    const role=ADMIN()?'admin':currentUser.uid===activeThread.sellerUid?'seller':'buyer';
    const message={id,ownerUid:currentUser.uid,senderUid:currentUser.uid,senderName:profile.displayName,senderPhotoURL:profile.photoURL||'',senderRole:role,text:messageText,createdAt:Date.now()};
    await API.set(API.ref(API.db,'accountMarketChats/'+activeThread.sellerUid+'/'+activeThread.listingId+'/'+activeThread.buyerUid+'/'+id),message);
    await API.set(API.ref(API.db,'accountMarketBuyerThreads/'+activeThread.buyerUid+'/'+activeThread.sellerUid+'_'+activeThread.listingId),{
      ownerUid:activeThread.buyerUid,sellerUid:activeThread.sellerUid,listingId:activeThread.listingId,buyerUid:activeThread.buyerUid,updatedAt:Date.now(),lastText:messageText.slice(0,120)
    });
    input.value='';
  }catch(error){alert('Не удалось отправить сообщение. Проверьте правила Firebase.');console.error(error);}
}
async function deleteOwnListing(id){
  const item=findListing(id);
  if(!item||!marketUser()||(!ADMIN()&&item.sellerUid!==currentUser.uid)){alert('Удалить объявление может только его продавец или администратор.');return;}
  if(!confirm('Удалить это объявление?'))return;
  try{
    const base=item.isSubmission?'accountListingSubmissions/':'publicCommunity/accountListings/';
    await API.remove(API.ref(API.db,base+item.sellerUid+'/'+id));
    if(!item.isSubmission)await API.remove(API.ref(API.db,'accountMarketChats/'+item.sellerUid+'/'+id));
    $('sdx-market-detail').hidden=true;
    await refreshListings();
  }catch(error){alert('Не удалось удалить объявление: '+String(error.message||error.code||''));}
}
async function moderateListing(sellerUid,id,status){
  if(!ADMIN())return;
  const item=findListing(id);if(!item||item.sellerUid!==sellerUid)return;
  try{
    const clean={...item,status,updatedAt:Date.now()};delete clean.isSubmission;
    if(item.isSubmission&&status==='approved'){
      await API.set(API.ref(API.db,'publicCommunity/accountListings/'+sellerUid+'/'+id),clean);
      await API.remove(API.ref(API.db,'accountListingSubmissions/'+sellerUid+'/'+id));
    }else if(item.isSubmission){
      await API.set(API.ref(API.db,'accountListingSubmissions/'+sellerUid+'/'+id),clean);
    }else{
      await API.set(API.ref(API.db,'publicCommunity/accountListings/'+sellerUid+'/'+id),clean);
    }
    await refreshListings();
  }catch(error){alert('Не удалось изменить статус: '+String(error.message||error.code||''));}
}
async function sendReport(){
  if(!marketUser()||(!selectedListing&&!selectedSellerUid)){alert('Войдите через Google, Telegram или Facebook.');return;}
  const reason=String($('sdx-market-report-reason').value||'').trim();
  if(reason.length<5){$('sdx-market-report-status').textContent='Опишите проблему подробнее.';return;}
  try{
    if(selectedListing){
      await API.set(API.ref(API.db,'accountMarketReports/'+selectedListing.id+'/'+currentUser.uid),{ownerUid:currentUser.uid,sellerUid:selectedListing.sellerUid,reason:reason.slice(0,240),createdAt:Date.now()});
    }else{
      await API.set(API.ref(API.db,'accountMarketSellerReports/'+selectedSellerUid+'/'+currentUser.uid),{ownerUid:currentUser.uid,sellerUid:selectedSellerUid,reason:reason.slice(0,240),createdAt:Date.now()});
    }
    $('sdx-market-report-status').textContent='Жалоба автоматически отправлена администраторам.';
    $('sdx-market-report-reason').value='';
  }catch(error){$('sdx-market-report-status').textContent='Не удалось отправить жалобу: '+String(error.message||error.code||'');}
}
function loadInbox(){
  if(stopInbox){stopInbox();stopInbox=null;}
  if(stopBuyerInbox){stopBuyerInbox();stopBuyerInbox=null;}
  inboxData={};sellerInboxData={};buyerInboxData={};
  if(!marketUser())return;
  const path=ADMIN()?'accountMarketChats':'accountMarketChats/'+currentUser.uid;
  stopInbox=API.onValue(API.ref(API.db,path),snap=>{inboxData=snap.val()||{};renderSide();},error=>console.warn('Marketplace inbox unavailable:',error));
  if(!ADMIN())stopBuyerInbox=API.onValue(API.ref(API.db,'accountMarketBuyerThreads/'+currentUser.uid),snap=>{buyerInboxData=snap.val()||{};pruneDeletedBuyerThreads();renderSide();},error=>console.warn('Marketplace buyer inbox unavailable:',error));
}
function loadReports(){
  if(!ADMIN())return;
  if(stopReports){stopReports();stopReports=null;}
  stopReports=API.onValue(API.ref(API.db,'accountMarketReports'),snap=>{reportsData=snap.val()||{};renderSide();},error=>console.warn('Marketplace reports unavailable:',error));
  API.onValue(API.ref(API.db,'accountMarketSellerReports'),snap=>{reportsData._sellerReports=snap.val()||{};renderSide();},error=>console.warn('Marketplace seller reports unavailable:',error));
}
function addStyles(){
  const style=document.createElement('style');style.id='sdx-marketplace-styles';
  style.textContent=`\n    .sdx-market-inbox-modal{z-index:10020}.sdx-market-inbox-modal-card{width:min(1120px,96vw);max-width:1120px;max-height:90vh;overflow:auto;padding:22px;background:linear-gradient(145deg,#17112a,#0b1020);border:1px solid rgba(167,139,250,.42);box-shadow:0 24px 90px rgba(0,0,0,.65)}.sdx-market-inbox-modal-head{padding:4px 0 18px}.sdx-market-inbox-modal-head>span{font-size:10px;letter-spacing:2px;color:#c4b5fd;font-weight:800}.sdx-market-inbox-modal-head h2{margin:7px 0;font-size:26px}.sdx-market-inbox-modal-head p{margin:0;color:#b9a9d5;font-size:13px}.sdx-market-inbox-modal-body .sdx-market-messages-layout{min-height:430px}.sdx-market-inbox-modal .sdx-market-messages-layout{min-height:430px}.sdx-market-inbox-modal .sdx-market-message-list,.sdx-market-inbox-modal .sdx-market-inbox-thread{background:rgba(10,8,22,.75);border:1px solid rgba(167,139,250,.2);border-radius:14px}.sdx-market-inbox-modal .sdx-market-chat-row{padding:13px;border-bottom:1px solid rgba(167,139,250,.13)}.sdx-market-inbox-modal .sdx-market-inbox-messages{max-height:48vh}@media(max-width:650px){.sdx-market-inbox-modal-card{width:100%;max-height:94vh;padding:15px}.sdx-market-inbox-modal .sdx-market-messages-layout{grid-template-columns:1fr;min-height:0}.sdx-market-inbox-modal .sdx-market-inbox-thread{min-height:300px}.sdx-market-inbox-modal .sdx-market-inbox-messages{max-height:38vh}.sdx-market-top-actions{justify-content:flex-start}.sdx-market-top-actions button{flex:1 1 auto}}\n
    .sdx-market-topbar,.sdx-market-trust,.sdx-market-user,.sdx-market-compose-head,.sdx-market-results-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
    .sdx-market-trust{justify-content:flex-start}.sdx-market-top-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.sdx-market-top-actions button{white-space:nowrap}.sdx-market-trust>span{font-size:28px}.sdx-market-trust small,.sdx-market-compose-head small{display:block;color:var(--text-muted);font-size:12px;margin-top:3px}
    .sdx-market-online-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#34d399;margin-right:7px}.sdx-market-avatar{width:28px;height:28px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:7px}.sdx-market-avatar-fallback{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#4c1d95;margin-right:7px}.sdx-market-stars{font-size:20px;letter-spacing:2px}.sdx-market-rating-red{color:#f87171}.sdx-market-rating-yellow{color:#fbbf24}.sdx-market-rating-green{color:#4ade80}.sdx-market-profile-head{display:flex;align-items:center;gap:14px;margin:10px 0 18px}.sdx-market-profile-head img{width:72px;height:72px;object-fit:cover;border-radius:50%;border:2px solid #a78bfa}.sdx-market-profile-section{border-top:1px solid rgba(167,139,250,.2);padding-top:12px;margin-top:14px}.sdx-market-profile-entry{padding:9px 0;border-bottom:1px solid rgba(167,139,250,.12);font-size:13px}.sdx-market-profile-entry small{display:block;color:#b9a9d5;margin-top:4px}
    .sdx-market-login,.sdx-market-games button,.sdx-market-tabs button,.sdx-market-secondary{border:1px solid rgba(167,139,250,.28);background:rgba(35,25,57,.75);color:#eee7ff;border-radius:10px;padding:9px 12px;cursor:pointer}
    .sdx-market-user-label{display:inline-flex;align-items:center;gap:7px;max-width:240px;padding:7px 10px;border:1px solid rgba(167,139,250,.2);border-radius:10px;background:rgba(35,25,57,.38);color:#e9ddff;font-size:12px;font-weight:800}
.sdx-market-cabinet-button{white-space:nowrap;display:inline-flex;align-items:center;gap:8px}.sdx-market-cabinet-avatar,.sdx-market-cabinet-avatar-fallback{width:25px;height:25px;object-fit:cover;border-radius:50%;flex:none;border:1px solid rgba(196,181,253,.65)}.sdx-market-cabinet-avatar-fallback{display:inline-grid;place-items:center;background:#4c1d95}
    .sdx-market-guide{margin-top:18px;padding:clamp(10px,1.4vw,16px);border:1px solid rgba(167,139,250,.28);border-radius:15px;background:linear-gradient(145deg,rgba(23,16,42,.96),rgba(8,12,25,.96));box-shadow:0 10px 24px rgba(0,0,0,.2)}
    .sdx-market-guide-heading{text-align:center;max-width:760px;margin:0 auto 15px}
    .sdx-market-guide-heading>span{font-size:9px;letter-spacing:1.5px;font-weight:900;color:#c4b5fd}
    .sdx-market-guide-heading h2{font-size:clamp(17px,2vw,23px);line-height:1.2;margin:6px 0;color:#fff}
    .sdx-market-guide-heading p{font-size:11px;line-height:1.55;color:#cbd5e1}
    .sdx-market-guide-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .sdx-market-guide-card{position:relative;min-width:0;padding:12px;border:1px solid rgba(167,139,250,.2);border-radius:12px;background:linear-gradient(145deg,rgba(45,29,73,.62),rgba(12,16,31,.88))}
    .sdx-market-guide-number{font-size:10px;font-weight:900;letter-spacing:1.2px;color:#c4b5fd;margin-bottom:7px}
    .sdx-market-guide-card h3{font-size:14px;line-height:1.3;color:#fff;margin-bottom:7px}
    .sdx-market-guide-card p,.sdx-market-guide-card li{font-size:11px;line-height:1.55;color:#d5cde7}
    .sdx-market-guide-card ul{padding-left:16px;margin:7px 0 0;display:grid;gap:4px}
    .sdx-market-guide-note{margin-top:11px;padding:11px 13px;border-left:3px solid #a78bfa;border-radius:9px;background:rgba(124,58,237,.10);font-size:10.5px;line-height:1.55;color:#ddd6fe}
    @media(max-width:760px){.sdx-market-guide-grid{grid-template-columns:1fr}.sdx-market-guide-card{padding:13px}.sdx-market-guide-heading{text-align:left}.sdx-market-topbar{align-items:flex-start}.sdx-market-top-actions{width:100%;justify-content:stretch}.sdx-market-top-actions button{flex:1}.sdx-market-user{max-width:100%}.sdx-market-cabinet-button{width:auto}}

    .sdx-market-games,.sdx-market-tabs{display:flex;gap:7px;overflow:auto;padding:12px 0;scrollbar-width:thin}.sdx-market-games button{white-space:nowrap}.sdx-market-games button.active,.sdx-market-tabs button.active{background:linear-gradient(135deg,#7c3aed,#4c1d95);border-color:#a78bfa}
    .sdx-market-toolbar{display:grid;grid-template-columns:minmax(0,1fr) 190px;gap:9px;margin:5px 0 14px}.sdx-market-toolbar input,.sdx-market-toolbar select,.sdx-market-field input,.sdx-market-field select,.sdx-market-field textarea,.sdx-market-modal textarea,.sdx-market-chat-card input{width:100%;min-width:0;background:#12101e;color:#f8f5ff;border:1px solid rgba(167,139,250,.3);border-radius:10px;padding:11px;box-sizing:border-box}
    .sdx-market-compose,.sdx-market-aside-card{border:1px solid rgba(167,139,250,.27);border-radius:15px;background:linear-gradient(140deg,rgba(59,35,93,.42),rgba(12,15,30,.92));padding:14px;margin-bottom:14px}
    .sdx-market-secure{font-size:11px;color:#c4b5fd;border:1px solid rgba(167,139,250,.35);padding:5px 9px;border-radius:30px}.sdx-market-login-note{margin-top:10px;padding:11px;border-radius:10px;background:rgba(124,58,237,.12);color:#ddd6fe;font-size:13px}
    .sdx-market-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:13px}.sdx-market-field{display:grid;gap:6px;min-width:0}.sdx-market-field label{font-size:12px;font-weight:800;color:#e9ddff}.sdx-market-field small{font-size:11px;color:var(--text-muted)}.sdx-market-wide{grid-column:1/-1}.sdx-market-spec-grid{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    .sdx-market-consent{display:flex;align-items:flex-start;gap:8px;font-size:12px;color:#d8d1e8;margin:12px 0}.sdx-market-consent input{margin-top:2px}.sdx-market-primary{border:0;border-radius:10px;padding:11px 16px;background:linear-gradient(135deg,#7c3aed,#5b21b6);color:white;font-weight:800;cursor:pointer}.sdx-market-primary:disabled{opacity:.55;cursor:wait}.sdx-market-open-compose{white-space:nowrap;align-self:center}
    #sdx-market-form-status,#sdx-market-report-status{font-size:12px;color:#c4b5fd;margin-top:8px}.sdx-market-photo-preview{display:flex;gap:7px;flex-wrap:wrap;margin-top:8px}.sdx-market-photo-preview img{width:76px;height:64px;object-fit:cover;border-radius:8px;border:1px solid #6d28d9}
    .sdx-market-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}.sdx-market-results-head{margin:5px 0 9px}.sdx-market-results-head span{font-size:12px;color:var(--text-muted)}
    .sdx-market-listings{display:grid;gap:9px}.sdx-market-card{border:1px solid rgba(148,163,184,.2);border-radius:13px;overflow:hidden;background:rgba(13,17,31,.88)}.sdx-market-card-main{display:grid;grid-template-columns:132px minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;padding:11px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer}.sdx-market-card-main img{width:132px;height:102px;object-fit:cover;border-radius:9px;background:#090b14}.sdx-market-card-info{display:grid;gap:5px;min-width:0}.sdx-market-card-info>b{font-size:14px}.sdx-market-card-game{font-size:11px;color:#c4b5fd}.sdx-market-card-meta,.sdx-market-card-desc,.sdx-market-card-info small{font-size:12px;color:var(--text-muted)}.sdx-market-card-price{display:grid;gap:5px;text-align:right;white-space:nowrap}.sdx-market-card-price b{color:#86efac;font-size:17px}.sdx-market-card-price small{font-size:10px;color:#c4b5fd}.sdx-market-card-foot{display:flex;justify-content:space-between;gap:8px;padding:7px 11px;border-top:1px solid rgba(148,163,184,.13);font-size:10px;color:var(--text-muted)}
    .sdx-market-aside-card{padding:12px}.sdx-market-aside-card>b{display:block;margin-bottom:8px}.sdx-market-aside-card ol{padding-left:18px;display:grid;gap:6px;font-size:12px;color:#ddd6fe}.sdx-market-aside-card small{font-size:11px;color:var(--text-muted);line-height:1.5}.sdx-market-messages-layout{display:grid;grid-template-columns:minmax(260px,34%) minmax(0,1fr);min-height:430px;border:1px solid rgba(148,163,184,.18);border-radius:13px;overflow:hidden;background:#10131f}.sdx-market-message-list{padding:12px;border-right:1px solid rgba(148,163,184,.16);min-width:0;background:#141725}.sdx-market-message-list-title{font-size:16px;font-weight:800;margin:2px 0 12px}.sdx-market-message-preview{display:grid;place-items:center;text-align:center;padding:24px;color:#cbd5e1}.sdx-market-message-preview b{font-size:15px;color:#f8f5ff}.sdx-market-message-preview p{font-size:12px;margin:8px 0 0;color:#94a3b8}.sdx-market-message-empty{padding:16px 4px;font-size:12px;color:#94a3b8}.sdx-market-chat-rows{display:grid;gap:5px}.sdx-market-chat-row{display:flex;align-items:center;gap:9px;width:100%;padding:11px;text-align:left;border:1px solid transparent;border-radius:9px;background:rgba(255,255,255,.035);color:#f8fafc;cursor:pointer}.sdx-market-chat-row-info{display:grid;gap:4px;min-width:0}.sdx-market-chat-row-info>*{overflow-wrap:anywhere}.sdx-market-chat-avatar,.sdx-market-chat-avatar-fallback{width:28px;height:28px;object-fit:cover;border-radius:50%;flex:none}.sdx-market-chat-avatar-fallback{display:inline-grid;place-items:center;background:#4c1d95}.sdx-market-chat-row:hover,.sdx-market-chat-row:focus{background:rgba(124,58,237,.18);border-color:rgba(167,139,250,.4)}.sdx-market-chat-row small,.sdx-market-chat-row span{font-size:11px;color:#aeb6c8;overflow-wrap:anywhere}.sdx-market-inbox-thread{display:flex;flex-direction:column;min-width:0;padding:14px;background:#0e111b}.sdx-market-inbox-head{padding:3px 2px 12px;border-bottom:1px solid rgba(148,163,184,.16)}.sdx-market-inbox-head small{display:block;color:#94a3b8;font-size:11px;margin-top:4px}.sdx-market-inbox-messages{display:flex;flex:1;min-height:270px;max-height:480px;overflow:auto;flex-direction:column;gap:8px;padding:14px 4px}.sdx-market-inbox-form{display:flex;gap:8px;margin-top:auto}.sdx-market-inbox-form input{flex:1;min-width:0;background:#171b29;color:#fff;border:1px solid rgba(148,163,184,.24);border-radius:9px;padding:11px}.sdx-market-message{max-width:86%;align-self:flex-start;padding:9px 11px;background:#252a39;border-radius:11px;font-size:13px;overflow-wrap:anywhere}.sdx-market-message-author{display:flex;align-items:center;gap:7px;margin-bottom:5px}.sdx-market-message-author b{font-size:12px}.sdx-market-message-avatar,.sdx-market-message-avatar-fallback{width:26px;height:26px;object-fit:cover;border-radius:50%;flex:none}.sdx-market-message-avatar-fallback{display:inline-grid;place-items:center;background:#4c1d95}.sdx-market-admin-tag{font-size:9px;color:#c4b5fd;border:1px solid #7c3aed;border-radius:5px;padding:2px 4px}.sdx-market-card-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.sdx-market-card-actions button{padding:7px 10px;font-size:11px}.sdx-market-card-actions button:disabled{opacity:.45;cursor:not-allowed}.sdx-market-message.mine{align-self:flex-end;background:#5431a0}.sdx-market-message p{margin:4px 0}.sdx-market-message small{font-size:10px;color:#c4b5fd}.sdx-market-own-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center;padding:10px 2px;border-top:1px solid rgba(148,163,184,.13);font-size:12px}.sdx-market-own-row small{display:block}.sdx-market-own-row button{border:1px solid rgba(167,139,250,.3);background:#25183b;color:#eee7ff;border-radius:7px;padding:5px 7px;font-size:10px;cursor:pointer}
    .sdx-market-empty{padding:30px 14px;text-align:center;color:var(--text-muted);border:1px dashed rgba(167,139,250,.28);border-radius:12px;font-size:13px}
    .sdx-market-modal{position:fixed;inset:0;z-index:99980;background:rgba(2,4,12,.84);display:flex;align-items:center;justify-content:center;padding:14px}.sdx-market-modal[hidden]{display:none}.sdx-market-modal-card{position:relative;width:min(850px,100%);max-height:90dvh;overflow:auto;background:#100e1c;border:1px solid rgba(167,139,250,.4);border-radius:17px;padding:20px;color:#f8f5ff}.sdx-market-close{position:absolute;right:12px;top:10px;border:0;background:transparent;color:white;font-size:28px;cursor:pointer}.sdx-market-detail-grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:20px;padding-top:16px}.sdx-market-detail-photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.sdx-market-detail-photos img{width:100%;height:170px;object-fit:cover;border-radius:10px;background:#05070e}.sdx-market-pill{font-size:11px;color:#c4b5fd}.sdx-market-detail-price{font-size:23px;font-weight:900;color:#86efac;margin:10px 0}.sdx-market-specs{display:grid;gap:6px}.sdx-market-specs>div{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid rgba(148,163,184,.15);font-size:12px}.sdx-market-specs span{color:var(--text-muted)}.sdx-market-detail-description{white-space:pre-wrap;line-height:1.55;font-size:13px;color:#ddd6fe;margin:12px 0}.sdx-market-detail-actions{display:flex;gap:8px;flex-wrap:wrap}.sdx-market-chat-card{width:min(600px,100%)}.sdx-market-chat-messages{height:min(48vh,430px);overflow:auto;background:#090b14;border:1px solid rgba(148,163,184,.17);border-radius:11px;padding:10px;display:flex;flex-direction:column;gap:8px;margin:12px 0}.sdx-market-message{max-width:86%;align-self:flex-start;padding:9px 11px;background:#211832;border-radius:11px;font-size:13px;overflow-wrap:anywhere}.sdx-market-message.mine{align-self:flex-end;background:#4c1d95}.sdx-market-message p{margin:4px 0}.sdx-market-message small{font-size:10px;color:#c4b5fd}.sdx-market-chat-card form{display:flex;gap:8px}.sdx-market-chat-warning{display:block;color:#fbbf24;font-size:10px;margin-top:8px}
    /* sdx-market-mobile-fit-v1: four account actions and all dialogs fit phone screens */
    @media(max-width:700px){
      #sdx-marketplace-root{min-width:0;width:100%;max-width:100%;overflow-x:hidden}
      .sdx-market-topbar{display:flex;flex-direction:column;align-items:stretch;gap:10px}
      .sdx-market-trust{width:100%;min-width:0}
      .sdx-market-top-actions{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;width:100%!important;gap:8px!important}
      .sdx-market-top-actions button{display:flex;align-items:center;justify-content:center;min-width:0!important;width:100%!important;min-height:46px;padding:8px 6px!important;white-space:normal!important;text-align:center;line-height:1.2;font-size:12px!important;border-radius:12px}
      .sdx-market-cabinet-button{width:100%!important}
      .sdx-market-modal{align-items:flex-start!important;justify-content:center!important;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)!important;overflow:hidden!important}
      .sdx-market-modal-card{width:100%!important;max-width:100%!important;height:100dvh!important;max-height:100dvh!important;min-height:0!important;overflow-y:auto!important;overscroll-behavior:contain;padding:58px 14px 18px!important;border-radius:0!important;border-left:0!important;border-right:0!important}
      .sdx-market-close{position:fixed!important;top:calc(env(safe-area-inset-top) + 8px)!important;right:12px!important;z-index:5!important;width:40px;height:40px;border-radius:12px;background:rgba(35,23,57,.94)!important;border:1px solid rgba(196,181,253,.35)!important}
      .sdx-market-inbox-modal-card{width:100%!important;max-width:100%!important;height:100dvh!important;max-height:100dvh!important;padding:58px 12px 14px!important}
      .sdx-market-inbox-modal-head{padding:2px 0 12px!important}
      .sdx-market-inbox-modal-head h2{font-size:20px!important;margin:5px 0!important}
      .sdx-market-inbox-modal-head p{font-size:11px!important;line-height:1.4}
      .sdx-market-inbox-modal .sdx-market-messages-layout{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:9px!important;min-height:0!important}
      .sdx-market-inbox-modal .sdx-market-message-list{max-height:30dvh!important;min-height:90px!important;overflow:auto!important;border:1px solid rgba(167,139,250,.2)!important;border-radius:12px!important}
      .sdx-market-inbox-modal .sdx-market-inbox-thread{min-height:0!important;max-height:48dvh!important;display:flex;flex-direction:column;overflow:hidden!important;padding:9px!important}
      .sdx-market-inbox-modal .sdx-market-inbox-messages{min-height:90px!important;max-height:31dvh!important;overflow:auto!important}
      .sdx-market-inbox-modal .sdx-market-inbox-form{display:flex;gap:6px!important}
      .sdx-market-inbox-modal .sdx-market-inbox-form input{min-width:0!important;flex:1}
      .sdx-market-inbox-modal .sdx-market-inbox-form button{min-height:42px;padding:0 10px!important}
      .sdx-market-compose-head{align-items:flex-start!important;gap:7px!important}
      .sdx-market-compose-head small{font-size:11px!important;line-height:1.4}
      .sdx-market-form-grid{gap:10px!important}
      .sdx-market-field input,.sdx-market-field select,.sdx-market-field textarea{min-height:42px;font-size:14px!important}
      .sdx-market-detail-grid{gap:12px!important}
      .sdx-market-chat-messages{height:42dvh!important;max-height:42dvh!important}
    }
    @media(max-width:380px){
      .sdx-market-top-actions{gap:6px!important}
      .sdx-market-top-actions button{min-height:44px;font-size:11px!important;padding:7px 4px!important}
      .sdx-market-modal-card{padding-left:11px!important;padding-right:11px!important}
    }
    @media(max-width:760px){.sdx-market-messages-layout{grid-template-columns:1fr;min-height:0}.sdx-market-message-list{border-right:0;border-bottom:1px solid rgba(148,163,184,.16)}.sdx-market-inbox-messages{min-height:220px}.sdx-market-message-preview{min-height:180px}.sdx-market-toolbar{grid-template-columns:1fr}.sdx-market-layout{grid-template-columns:1fr}.sdx-market-spec-grid{grid-template-columns:1fr 1fr}.sdx-market-card-main{grid-template-columns:92px minmax(0,1fr);gap:9px}.sdx-market-card-main img{width:92px;height:92px}.sdx-market-card-price{grid-column:2;text-align:left;display:flex;align-items:center}.sdx-market-form-grid{grid-template-columns:1fr}.sdx-market-wide,.sdx-market-spec-grid{grid-column:1}.sdx-market-detail-grid{grid-template-columns:1fr}.sdx-market-detail-photos img{height:125px}.sdx-market-modal-card{padding:15px}.sdx-market-chat-card form{flex-direction:column}}
    /* sdx-market-mobile-separate-panels-v1: independent full-screen panels on phones only */
    @media(max-width:700px){
      #sdx-marketplace-root .sdx-market-mobile-view[hidden]{display:none!important}
      #sdx-marketplace-root .sdx-market-mobile-view:not([hidden]){
        position:fixed!important;inset:0!important;z-index:10060!important;
        display:flex!important;flex-direction:column!important;
        width:100vw!important;height:100dvh!important;max-height:100dvh!important;
        overflow:hidden!important;padding:env(safe-area-inset-top) 12px env(safe-area-inset-bottom)!important;
        background:linear-gradient(155deg,#17112a 0%,#0b1020 58%,#080b16 100%)!important;
      }
      #sdx-marketplace-root .sdx-market-mobile-view-head{
        flex:0 0 auto!important;display:flex!important;align-items:center!important;
        justify-content:space-between!important;gap:12px!important;min-height:54px!important;
        padding:5px 2px 10px!important;border-bottom:1px solid rgba(196,181,253,.2)!important;
      }
      #sdx-marketplace-root .sdx-market-mobile-view-head b{font-size:18px!important;color:#fff!important}
      #sdx-marketplace-root .sdx-market-mobile-view-head button{width:40px!important;height:40px!important;min-width:40px!important;border-radius:12px!important;border:1px solid rgba(196,181,253,.35)!important;background:rgba(139,92,246,.2)!important;color:#fff!important;font-size:26px!important}
      #sdx-marketplace-root #sdx-market-mine-view-content{flex:1 1 auto!important;min-height:0!important;overflow-y:auto!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;padding:12px 0 18px!important}
      #sdx-marketplace-root #sdx-market-mine-view-content .sdx-market-layout{display:block!important;width:100%!important;min-width:0!important}
      #sdx-marketplace-root #sdx-market-mine-view-content .sdx-market-layout main{width:100%!important;min-width:0!important}
      #sdx-marketplace-root .sdx-market-modal:not([hidden]){position:fixed!important;inset:0!important;z-index:10050!important;display:flex!important;align-items:stretch!important;justify-content:center!important;width:100vw!important;height:100dvh!important;max-height:100dvh!important;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)!important;overflow:hidden!important;background:rgba(3,5,12,.96)!important}
      #sdx-marketplace-root .sdx-market-modal:not([hidden])>.sdx-market-modal-card{width:100%!important;max-width:100%!important;height:100%!important;max-height:100%!important;min-height:0!important;overflow-y:auto!important;overscroll-behavior:contain!important;border-radius:0!important;padding:58px 14px 20px!important}
      #sdx-marketplace-root .sdx-market-inbox-modal:not([hidden])>.sdx-market-inbox-modal-card{height:100%!important;max-height:100%!important;padding:58px 12px 16px!important}
    }
  `;
  document.head.appendChild(style);
}
function start(){
  addStyles();mount();
  API.onAuthStateChanged(API.auth,user=>{
    currentUser=user||null;
    currentMarketView='list';activeInboxRender=null;activeThread=null;
    if(stopChat){stopChat();stopChat=null;}
    loadInbox();
    if(stopSubmissions){stopSubmissions();stopSubmissions=null;}
    submissionsBySeller={};
    if(marketUser()){
      const privatePath=ADMIN()?'accountListingSubmissions':'accountListingSubmissions/'+currentUser.uid;
      stopSubmissions=API.onValue(API.ref(API.db,privatePath),snap=>{
        submissionsBySeller=ADMIN()?(snap.val()||{}):{[currentUser.uid]:(snap.val()||{})};
        render();
      },error=>console.warn('Private marketplace submissions unavailable:',error));
    }
    if(ADMIN()){loadReports();} else if(stopReports){stopReports();stopReports=null;}
    if(marketUser())ensureMarketplaceProfile(user).catch(error=>console.warn('Marketplace profile setup failed:',error));
    render();
  });
  API.onValue(API.ref(API.db,'accountMarketProfiles'),snap=>{marketProfiles=snap.val()||{};render();},error=>console.warn('Marketplace public profiles unavailable:',error));
  API.onValue(API.ref(API.db,'publicCommunity/accountListings'),snap=>{
    listingsBySeller=snap.val()||{};
    publicListingsLoaded=true;
    pruneDeletedBuyerThreads();
    render();
  },error=>console.error('Marketplace listings listener failed:',error));
  const catalogRef=API.ref(API.db,'publicCommunity/catalog');
  API.onValue(catalogRef,snap=>{
    const catalog=snap.val();
    if(catalog&&Array.isArray(catalog.games)){
      const old=state().games;
      if(JSON.stringify(old)!==JSON.stringify(catalog.games)){
        state().games=catalog.games;
        const select=$('sdx-market-game');
        if(select){const value=select.value;select.innerHTML=marketplaceGames().map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+'</option>').join('');if(marketplaceGames().some(g=>g.id===value))select.value=value;syncSpecFields();}
        renderGameTabs();
      }
    }
  });
  if(stopInbox)stopInbox();
  render();
}
function showMarketplaceStartupError(error){
  console.error('ShopDrox marketplace startup failed:',error);
  const root=$('sdx-marketplace-root');
  if(root)root.innerHTML='<div role="alert" style="padding:14px;border:1px solid rgba(248,113,113,.35);border-radius:12px;color:#fecaca;background:rgba(127,29,29,.14)">Не удалось открыть раздел продажи аккаунтов. Обновите страницу и попробуйте ещё раз.</div>';
}
if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',()=>{try{start();}catch(error){showMarketplaceStartupError(error);}},{once:true});
}else{
  try{start();}catch(error){showMarketplaceStartupError(error);}
}

