# DisparoDireto

Disparador direto de WhatsApp usando [Baileys](https://github.com/WhiskeySockets/Baileys) (open source).

- Landpage para informar **número de origem**, **destinos** (lista) e **mensagem** (com emojis)
- Conexão por **código de pareamento** (sem QR code)
- API no estilo Evolution API / Baileys

## Como rodar

```bash
npm install
npm start
```

Abra `http://localhost:3000`.

## Fluxo

1. Informe o número de origem com DDI (ex: `5511999999999`) e clique em **Conectar**
2. No celular: WhatsApp → **Aparelhos conectados** → **Conectar um aparelho** → **Conectar com número de telefone**
3. Digite o código de 8 dígitos exibido na landpage
4. Cole a lista de destinos, escreva a mensagem e dispare

A sessão fica salva em `sessions/` — na próxima vez reconecta sem novo código.

## API

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET` | `/api/instance/status` | Status da conexão |
| `POST` | `/api/instance/connect` | Body: `{ "phoneNumber": "5511..." }` |
| `POST` | `/api/instance/logout` | Encerra e limpa sessão |
| `POST` | `/api/message/send` | Body: `{ "destinations": "...", "message": "...", "delayMs": 1500 }` |
| `GET` | `/api/events` | SSE com status em tempo real |

Exemplo de envio:

```bash
curl -X POST http://localhost:3000/api/message/send \
  -H 'Content-Type: application/json' \
  -d '{
    "destinations": "5511888888888\n5511777777777",
    "message": "Olá! 👋 Teste DisparoDireto",
    "delayMs": 2000
  }'
```

## Observações

- Use apenas números próprios / com consentimento. Disparo em massa pode violar os termos do WhatsApp.
- Node.js 20+.
