# DisparoDireto

Disparador WhatsApp **multi-instância** com [Baileys](https://github.com/WhiskeySockets/Baileys), no padrão Evolution API.

- Crie uma **instância** com o número de origem
- Conecte **1 vez** (código de pareamento no celular — sem QR)
- Sessão fica no volume Docker → depois é só disparar
- Landpage + API REST

> WhatsApp exige vincular o aparelho na 1ª conexão da instância. Depois disso, não pede de novo enquanto a sessão existir.

## Docker (recomendado)

```bash
docker compose up -d --build
# painel: http://127.0.0.1:8080
```

Logs:

```bash
docker compose logs -f
```

## Teste de envio

```bash
# cria instância origem=5531998600203 e tenta enviar Olá → 5548984199972
bash scripts/send-test.sh
```

Se aparecer código de pairing, digite no WhatsApp do número origem:

**Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone**

Depois rode o script de novo (a sessão já estará salva).

## API (Evolution-like)

| Método | Rota | Descrição |
|--------|------|-----------|
| `POST` | `/api/instance/create` | `{ instanceName, number }` |
| `POST` | `/api/instance/connect/:instance` | Conecta / gera pairing |
| `GET` | `/api/instance/connectionState/:instance` | Status |
| `DELETE` | `/api/instance/logout/:instance` | Limpa sessão |
| `DELETE` | `/api/instance/delete/:instance` | Remove instância |
| `POST` | `/api/message/sendText/:instance` | `{ number, text }` |
| `POST` | `/api/message/sendBulk/:instance` | Lista + mensagem |
| `GET` | `/api/events` | SSE |

Exemplo:

```bash
curl -X POST http://127.0.0.1:8080/api/message/sendText/origem \
  -H 'Content-Type: application/json' \
  -d '{"number":"5548984199972","text":"Olá"}'
```

## Sem Docker

```bash
npm install
PORT=8080 npm start
```

## Variáveis

Veja `.env.example` (`API_KEY`, `SESSIONS_DIR`, `CORS_ORIGIN`).
