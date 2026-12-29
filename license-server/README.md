# Servidor de licenças (mínimo)

Servidor HTTP simples para validar chaves Pro.

```bash
cd license-server
cp keys.json.example keys.json
# edite keys.json com as chaves válidas
python3 server.py
```

Endpoint: `GET /validate?key=TM-XXXX-XXXX-XXXX` → `{"valid":true,"edition":"pro","message":"..."}`.

Configure o app Pro com `TATUMUSIC_LICENSE_SERVER=http://127.0.0.1:8080`.
```<|end|><|start|> assistant to=run_terminal_command<|channel|>analysis <|constrain|>xml<|message|><rfl:parameter name="command">
chmod +x /run/media/zens/allkodex/all-kode/all-kodez/ens-kody/ProjetosB/TatuMusic/license-server/server.py