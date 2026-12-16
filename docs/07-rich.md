# Rich menu и HTML

Это сообщения типа GenAI/Meta AI: заголовок, карточки, кнопки, футер и произвольный HTML. Они не являются обычным `interactiveMessage`, поэтому отправляются через `client.sendRaw()`.

## Rich menu

```ts
import { buildRichMenu } from 'arbuz-baileys';

const message = buildRichMenu({
  header: {
    title: 'Главное меню',
    disclaimer: true,
    disclaimerText: 'Демо',
    image: { url: 'https://example.com/header.png' },
  },
  body: {
    title: 'Выбери',
    buttons: ['Профиль', 'Настройки', 'Помощь'],
    toast: 'Открываю...',
  },
  footer: { text: 'Сайт', url: 'https://example.com' },
});
await client.sendRaw(jid, message);
```

### Секции

| Поле                | Тип              | Описание                                |
| ------------------- | ---------------- | --------------------------------------- |
| `header.title`      | `string`         | заголовок                               |
| `header.disclaimer` | `boolean`        | добавить дисклеймер                     |
| `header.image`      | `RichImage`      | картинка, `inline` вставляет в markdown |
| `body.buttons`      | `string[]`       | кнопки одиночной раскладки              |
| `body.cards`        | `RichMenuCard[]` | карточки для карусели/строки            |
| `body.carousel`     | `boolean`        | горизонтальная карусель                 |
| `body.row`          | `boolean`        | горизонтальный ряд действий             |
| `body.toast`        | `string`         | всплывающий текст                       |
| `footer.text`       | `string`         | текст CTA                               |
| `footer.url`        | `string`         | ссылка CTA                              |
| `footer.image`      | `RichImage`      | картинка в футере                       |

### Карточки

```ts
buildRichMenu({
  body: {
    carousel: true,
    cards: [
      { title: 'Карточка 1', buttons: ['A', 'B'], toast: 'Один' },
      { title: 'Карточка 2', buttons: ['C', 'D'], toast: 'Два' },
    ],
  },
});
```

## HTML

```ts
import { buildHtml } from 'arbuz-baileys';

await client.sendRaw(jid, buildHtml('<h1>Привет</h1><p>HTML UI</p>'));
```

HTML вставляется в `FOAHtmlPrimitiveDemoDONOTUSE`. Это демонстрационный примитив, а не полноценный браузер. Поддерживается то, что умеет клиент WhatsApp.

## Ограничения

- Рендер проверен на Android. На iPhone/Web возможен пустой блок.
- Rich-сообщения помечаются как forwarded с `forwardOrigin: META_AI`.
- Ссылки на картинки должны быть доступны из интернета.
- `client.sendRaw()` не оборачивает rich-контент в `viewOnceMessage`, но добавляет `biz`-маркер.

## Пример

`examples/05-rich.ts`.
