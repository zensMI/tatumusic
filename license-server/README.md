# Servidor de licenças (local, desenvolvimento)

Servidor HTTP mínimo em Python (stdlib) para testar a ativação da licença Pro no app.

> Use só em desenvolvimento local. Ele escuta em `127.0.0.1`, usa HTTP sem TLS e tem limite básico em memória (30 requisições por minuto por IP). Em produção use o servidor de licenças dedicado.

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
- `POST /validate` com corpo JSON `{"key": "TM-XXXX-XXXX-XXXX"}` → `{"valid": true, "edition": "pro", "message": "..."}` ou `{"valid": false, "edition": "core", ...}`
- `GET /validate` responde `405` (a chave não vai mais na URL).

Respostas usam `Cache-Control: no-store`. Requisições acima de 30 por minuto recebem `429`.

Variáveis: `PORT` (padrão `8080`) e `KEYS_FILE` (padrão `keys.json`).

Configure o app Pro com `TATUMUSIC_LICENSE_SERVER=http://127.0.0.1:8080` no build.

Não commite `keys.json`, arquivos `.env`, `*.b64`, tokens ou credenciais locais; eles devem ficar fora do Git.
