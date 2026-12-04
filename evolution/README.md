# Evolution Foundation (local)

Stack oficial para visualizar a **Evolution API** + **Evolution Manager**.

- Org: https://github.com/evolution-foundation
- API: https://github.com/evolution-foundation/evolution-api

## Subir

```bash
cd evolution
docker compose up -d
```

## URLs

| Serviço | URL |
|---------|-----|
| **Evolution Manager** | http://127.0.0.1:3000 |
| **Evolution API** | http://127.0.0.1:8080 |
| Docs | https://doc.evolution-api.com |

## Login no Manager

- Server URL: `http://127.0.0.1:8080`
- API Key: `disparodireto-local-key` (definida em `.env`)

## Observação

Usa `network_mode: host` neste ambiente (a rede bridge do Docker bloqueia TCP entre containers).
