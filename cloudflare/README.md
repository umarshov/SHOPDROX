# ShopDrox рекламные видео: настройка Cloudinary + Cloudflare Worker

Эта схема загружает видео напрямую из браузера в Cloudinary. Cloudflare Worker выдаёт короткоживущую подпись только после проверки Firebase ID token и email одного из трёх администраторов. **CLOUDINARY_API_SECRET никогда не попадает в GitHub или браузер.**

## 1. Подготовить Cloudinary

1. Создайте Cloudinary-аккаунт и откройте Dashboard.
2. Скопируйте **Cloud name** и **API Key**.
3. API Secret не отправляйте в чат и не добавляйте в файлы сайта.

Cloudinary Upload API: https://cloudinary.com/documentation/upload_images

## 2. Развернуть Cloudflare Worker

1. Создайте Worker в Cloudflare с именем `shopdrox-cloudinary-signer`.
2. Загрузите содержимое файла `cloudflare/worker.js` как Worker-код.
3. В настройках Worker → Variables and Secrets добавьте:
   - Variables: `CLOUDINARY_CLOUD_NAME` — Cloud name из Cloudinary.
   - Variables: `CLOUDINARY_API_KEY` — публичный API Key из Cloudinary.
   - Variables: `FIREBASE_API_KEY` — Web API Key проекта Firebase `donat-shop-tj` (тот же публичный ключ, который уже используется приложением).
   - Variables: `ALLOWED_ORIGIN` — `https://umarshov.github.io`.
   - Secret: `CLOUDINARY_API_SECRET` — API Secret из Cloudinary.
4. Нажмите Deploy. В бесплатном тарифе Workers есть дневной лимит запросов; Worker подписывает только запросы на загрузку и не передаёт через себя сами видеофайлы.
5. Скопируйте адрес Worker вида `https://shopdrox-cloudinary-signer.<ваш-субдомен>.workers.dev`.

Можно развернуть через Wrangler из этой папки: заполните переменные в `wrangler.toml`, затем задайте секрет командой `npx wrangler secret put CLOUDINARY_API_SECRET` и выполните `npx wrangler deploy`. Не записывайте API Secret в `wrangler.toml`.

Документация Cloudflare Secrets: https://developers.cloudflare.com/workers/configuration/secrets/

## 3. Подключить Worker к сайту

В `index.html` найдите:

```js
const SDX_CLOUDINARY_SIGNER_URL = 'https://YOUR-CLOUDFLARE-WORKER-URL';
```

Замените только значение на адрес Worker из шага 2 (без завершающего слеша), затем опубликуйте изменение сайта.

## 4. Проверка

1. Войдите на ShopDrox подтверждённым Google-аккаунтом одного из администраторов.
2. Откройте «Реклама и товары» → «Реклама и баннеры».
3. Выберите тип «Видео», выберите MP4, WebM или MOV до 100 МБ.
4. Дождитесь сообщения «Видео загружено», заполните заголовок и нажмите «Добавить рекламу».
5. Проверьте главную страницу на компьютере и телефоне.

Проверяйте воспроизведение без звука: браузеры обычно разрешают автоматический запуск только muted-видео. Пользователь может открыть слайд и управлять видео через настройки браузера.

## Важные ограничения

- Эта интеграция предназначена для рекламных видео, а не для видео объявлений о продаже аккаунтов.
- Максимальный размер файла на стороне сайта — 100 МБ; фактические ограничения зависят от тарифа Cloudinary.
- Ссылка Cloudinary на рекламный ролик публичная, поэтому загружайте только материалы, которые можно показывать всем посетителям.
- Firebase Storage не используется, Firebase Blaze для этой загрузки не требуется.
- Worker проверяет Firebase ID token через Firebase Identity Toolkit и допускает только три существующих admin email с подтверждённой почтой.
