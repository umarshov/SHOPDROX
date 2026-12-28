
const API = "https://api.telegram.org/bot";

async function telegram(env, method, data) {
  const response = await fetch(`${API}${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  return response.json();
}

async function sendMessage(env, chatId, text, extra = {}) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    ...extra
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== "/webhook") {
      return new Response("ShopDrox Partner Bot is running.");
    }

    if (
      request.headers.get("X-Telegram-Bot-Api-Secret-Token") !==
      env.WEBHOOK_SECRET
    ) {
      return new Response("Forbidden", { status: 403 });
    }

    const update = await request.json();

    // Обработка нажатий администратора
    if (update.callback_query) {
      const q = update.callback_query;
      const adminId = String(q.from.id);

      if (adminId !== String(env.ADMIN_CHAT_ID)) {
        await telegram(env, "answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Нет доступа."
        });
        return new Response("OK");
      }

      const [action, userId] = q.data.split(":");
      const approved = action === "approve";

      await sendMessage(
        env,
        userId,
        approved
          ? "🎉 Ваша заявка на сотрудничество с ShopDrox одобрена!"
          : "К сожалению, ваша заявка на сотрудничество отклонена."
      );

      await telegram(env, "answerCallbackQuery", {
        callback_query_id: q.id,
        text: approved ? "Заявка одобрена" : "Заявка отклонена"
      });

      await telegram(env, "editMessageReplyMarkup", {
        chat_id: q.message.chat.id,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: [] }
      });

      return new Response("OK");
    }

    const message = update.message;
    if (!message || !message.text) return new Response("OK");

    const chatId = String(message.chat.id);
    const text = message.text.trim();
    const key = `draft:${chatId}`;

    if (text === "/start") {
      await env.STATE.delete(key);
      await env.STATE.put(key, JSON.stringify({ step: "link" }), {
        expirationTtl: 86400
      });

      await sendMessage(
        env,
        chatId,
        "👋 Добро пожаловать в ShopDrox Partner!\n\n" +
        "Для заявки на сотрудничество отправьте ссылку на свой Instagram, TikTok, YouTube или сайт."
      );
      return new Response("OK");
    }

    const raw = await env.STATE.get(key);
    if (!raw) {
      await sendMessage(env, chatId, "Нажмите /start, чтобы начать заявку.");
      return new Response("OK");
    }

    const draft = JSON.parse(raw);

    if (draft.step === "link") {
      let parsed;
      try {
        parsed = new URL(text);
      } catch {
        await sendMessage(env, chatId, "Отправьте полную ссылку, начинающуюся с https://");
        return new Response("OK");
      }

      if (!["http:", "https:"].includes(parsed.protocol)) {
        await sendMessage(env, chatId, "Нужна обычная ссылка на ваш сайт или соцсеть.");
        return new Response("OK");
      }

      draft.link = text;
      draft.step = "description";

      await env.STATE.put(key, JSON.stringify(draft), {
        expirationTtl: 86400
      });

      await sendMessage(
        env,
        chatId,
        "Ссылка получена! Теперь коротко расскажите, как вы хотите рекламировать ShopDrox."
      );
      return new Response("OK");
    }

    if (draft.step === "description") {
      const username = message.from.username
        ? `@${message.from.username}`
        : "Не указан";

      await sendMessage(
        env,
        env.ADMIN_CHAT_ID,
        "📩 НОВАЯ ЗАЯВКА SHOPDROX\n\n" +
        `👤 Пользователь: ${username}\n` +
        `🆔 Telegram ID: ${chatId}\n` +
        `🔗 Ссылка: ${draft.link}\n` +
        `📝 Предложение: ${text}`,
        {
          reply_markup: {
            inline_keyboard: [[
              { text: "✅ Одобрить", callback_data: `approve:${chatId}` },
              { text: "❌ Отклонить", callback_data: `reject:${chatId}` }
            ]]
          }
        }
      );

      await env.STATE.delete(key);
      await sendMessage(
        env,
        chatId,
        "✅ Ваша заявка отправлена администратору ShopDrox. Ожидайте решения."
      );
    }

    return new Response("OK");
  }
};
