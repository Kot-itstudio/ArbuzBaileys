# Examples

`examples/` contains two tracks:

1. **[Full Example Bots](bots/README.md)** (`examples/bots/`): complete, stateful bots ready to customize (`npm run bot:command`, `npm run bot:menu`, `npm run bot:group`, `npm run bot:sticker`, `npm run bot:sqlite`, `npm run bot:channel`, `npm run bot:voip`).
2. **Atomic Recipes** (`examples/01-client.ts` .. `examples/10-group-call.ts`): minimal one-file snippets demonstrating individual primitives.

## Quick Start

```bash
# Run a full command bot
npm run bot:command

# Or run an atomic recipe
npm run example -- examples/01-client.ts
```

## Environment Variables

See `examples/.env.example` for all supported options (`WA_AUTH_DIR`, `WA_DB_PATH`, `WA_PAIR_NUMBER`, `WA_OWNERS`, `WA_TO`, `WA_GROUP`, `WA_AUDIO`, `WA_DEMO_LINK`).
