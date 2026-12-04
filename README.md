# DisparoDireto — Robô WhatsApp

Robô próprio de disparo com [Baileys](https://github.com/WhiskeySockets/Baileys) (open source).

1. **Ligar** o robô no número de origem (1ª vez: código no celular)
2. Sessão fica no volume Docker
3. **Enviar** mensagens pela landpage ou API — sem pedir código de novo

## Docker

```bash
docker compose up -d --build
# painel: http://127.0.0.1:8080
```

## API do robô

| Método | Rota | Body |
|--------|------|------|
| `GET` | `/api/robot/status` | — |
| `POST` | `/api/robot/start` | `{ "number": "5531998600203" }` |
| `POST` | `/api/robot/send` | `{ "to": "5548984199972", "text": "Olá" }` |
| `POST` | `/api/robot/stop` | — |

Também há rotas Evolution-like em `/api/instance/*` e `/api/message/*`.

## Teste rápido

```bash
bash scripts/robot-send.sh
# ORIGIN=5531998600203 DEST=5548984199972 MSG=Olá
```

Na 1ª execução, digite o código no WhatsApp do número origem e rode de novo.

## Observação

O WhatsApp exige vincular o aparelho **uma vez** por sessão (igual Evolution / WhatsApp Web). Depois disso o robô envia direto.
