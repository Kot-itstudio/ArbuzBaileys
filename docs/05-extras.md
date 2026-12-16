# Опросы, реакции и режимы чата

## Реакция

```ts
import { buildReaction } from 'arbuz-baileys';

const sent = await client.send(jid, { text: 'Сообщение' });
if (sent) await client.send(jid, buildReaction('👍', sent.key));
```

Пустая строка удаляет реакцию.

## Опрос

```ts
import { buildPoll } from 'arbuz-baileys';

await client.send(jid, buildPoll('Обед?', ['Пицца', 'Суши', 'Салат'], 1));
```

- До 12 вариантов.
- `selectableCount` ограничивается количеством вариантов.
- Шифрование `messageSecret` делает ядро Baileys.

## Исчезающие сообщения

```ts
import { EPHEMERAL, buildDisappearingInChat } from 'arbuz-baileys';

await client.send(jid, buildDisappearingInChat(EPHEMERAL.HOURS_24));
```

| Константа            | Секунды |
| -------------------- | ------- |
| `EPHEMERAL.OFF`      | 0       |
| `EPHEMERAL.HOURS_24` | 86400   |
| `EPHEMERAL.DAYS_7`   | 604800  |
| `EPHEMERAL.DAYS_90`  | 7776000 |

Можно передать своё число или `false`.

## View-once

Для готового медиа:

```ts
import { buildViewOnce } from 'arbuz-baileys';

await client.send(jid, buildViewOnce({ image: { url } }));
```

Для произвольного proto:

```ts
import { wrapInViewOnce } from 'arbuz-baileys';

await client.sendInteractive(
  jid,
  wrapInViewOnce(buildQuickReplies('Текст', [{ id: 'a', text: 'A' }]).content),
);
```

`buildViewOnce` — про медиа-сообщение, `wrapInViewOnce` — про обёртку proto.

## Сравнение с Baileys

| ArbuzBaileys                     | Baileys                                       |
| -------------------------------- | --------------------------------------------- |
| `buildReaction(emoji, key)`      | `{ react: { text, key } }`                    |
| `buildPoll(...)`                 | `{ poll: { name, values, selectableCount } }` |
| `buildDisappearingInChat(value)` | `{ disappearingMessagesInChat: value }`       |
| `buildViewOnce(content)`         | `content` + `viewOnce: true`                  |

## Пример

`examples/06-extras.ts`.
