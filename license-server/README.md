# Servidor de licenças (local, desenvolvimento)

Servidor HTTP mínimo em Python (stdlib) para testar a ativação da licença Pro no app.

> Use só em desenvolvimento local. Ele escuta em `127.0.0.1`, usa HTTP sem TLS, não tem limite de tentativas e envia a chave na URL. Em produção use o Worker em `servidor de licenças dedicado`.

## Uso

```bash
cd license-server
cp keys.json.example keys.json
# edite keys.json com as chaves válidas:
# {"keys": ["TM-XXXX-XXXX-XXXX"]}
python3 server.py
```

Endpoints:

- `GET /health` → `{"ok": true}`
- `GET /validate?key=TM-XXXX-XXXX-XXXX` → `{"valid": true, "edition": "pro", "message": "..."}` ou `{"valid": false, "edition": "core", ...}`

Variáveis: `PORT` (padrão `8080`) e `KEYS_FILE` (padrão `keys.json`).

Configure o app Pro com `TATUMUSIC_LICENSE_SERVER=http://127.0.0.1:8080` no build.

Não commite `keys.json`; ele já está no `.gitignore`.
