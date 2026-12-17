# Примеры

`examples/` содержит два направления:

1. **[Полноценные примеры ботов](bots/README.md)** (`examples/bots/`): завершённые боты с состоянием, готовые к настройке (`npm run bot:command`, `npm run bot:menu`, `npm run bot:group`, `npm run bot:sticker`, `npm run bot:sqlite`, `npm run bot:channel`, `npm run bot:voip`).
2. **Атомарные рецепты** (`examples/01-client.ts` .. `examples/10-group-call.ts`): минимальные однофайловые фрагменты, демонстрирующие отдельные примитивы.

## Быстрый старт

```bash
# Run a full command bot
npm run bot:command

# Or run an atomic recipe
npm run example -- examples/01-client.ts
```

## Переменные окружения

См. `examples/.env.example` для всех поддерживаемых опций (`WA_AUTH_DIR`, `WA_DB_PATH`, `WA_PAIR_NUMBER`, `WA_OWNERS`, `WA_TO`, `WA_GROUP`, `WA_AUDIO`, `WA_DEMO_LINK`).
