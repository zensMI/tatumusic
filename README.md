# TatuMusic

App desktop para baixar música e vídeo, guardar na Biblioteca local, tocar offline e registrar o Histórico. Usa Tauri 2, Rust, React, Vite, Tailwind CSS, `yt-dlp`, `ffmpeg` e QuickJS (`qjs`).

O projeto é open-core: o núcleo (Core) fica neste repositório (Apache-2.0). Recursos Pro ficam em um pacote privado separado e são aplicados com `--features pro`.

## Recursos (Core)

- Download de áudio (MP3, FLAC, OPUS, M4A) e vídeo (1080p, 4K) com `yt-dlp` + `ffmpeg`.
- Fila com limite de downloads simultâneos, cancelamento e retomada.
- Cancelar download remove arquivos parciais e fragmentos do disco.
- Biblioteca local com busca, filtro, capa, tags, reprodução offline e abertura da pasta.
- Histórico de downloads com status, erro e comando `yt-dlp` equivalente.
- Editor de tags grava metadados no arquivo via `ffmpeg`.
- Tema claro/escuro com botão no cabeçalho (salvo em `localStorage`).
- Configurações de pasta, cookies do navegador, preset padrão e concorrência.
- Catálogo de modelos de separação de stems e motor Demucs em ambiente isolado (separação de stems é recurso Pro).

## Requisitos (Linux)

- Node.js 22 e pnpm 9.
- Rust estável e dependências do Tauri: `pkg-config`, `libglib2.0-dev`, `libgtk-3-dev`, `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libssl-dev`, `libsoup-3.0-dev`, `libjavascriptcoregtk-4.1-dev`, `libdbus-1-dev`.
- Sidecars em `src-tauri/binaries/` com o sufixo da arquitetura (ex.: `yt-dlp-x86_64-unknown-linux-gnu`, `ffmpeg-x86_64-unknown-linux-gnu`, `qjs-x86_64-unknown-linux-gnu`).
- Opcional: Python 3 para o servidor local de licenças e para instalar o motor Demucs.

## Desenvolvimento

```bash
cd TatuMusic
pnpm install
pnpm tauri dev
```

Se a janela abrir em branco no WebKitGTK, rode com renderização por software:

```bash
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 pnpm tauri dev
```

## Testes e build

```bash
pnpm build        # TypeScript + Vite
pnpm test         # Vitest (6 testes)
cd src-tauri
cargo check
cargo test --lib  # testes unitários Rust
cargo build --release
```

## Configuração

O app lê variáveis de build documentadas em `.env.example`. O build Core não exige nenhuma delas.

- `VITE_PRO=true` expõe a UI Pro.
- `TATUMUSIC_EDITION=core|pro`.
- `TATUMUSIC_LICENSE_SERVER`, `TATUMUSIC_SYNC_URL`, `TATUMUSIC_TELEMETRY_URL`, `TATUMUSIC_UPDATE_URL`, `TATUMUSIC_UPDATE_PUBKEY` são usados no build Pro.

Em runtime, cookies e licença ficam em `~/.config/tatumusic/`; banco SQLite, cache e modelos ficam em `~/.local/share/tatumusic/`. No Linux, o padrão de downloads é `~/Música/TatuMusic`.

## Estrutura

```text
TatuMusic/
  src/                 frontend React + TypeScript
  src-tauri/           backend Rust + comandos Tauri
    src/bin/tatu.rs    CLI `tatu "URL" [preset]`
  license-server/      servidor local de validação de licenças (dev)
  packaging/           Flatpak e build do motor de stems
  docs/                resumo de segurança
```

## Documentação

- [Resumo de segurança](docs/SECURITY.md)
- [Servidor local de licenças](license-server/README.md)
- [Componentes de terceiros](THIRD_PARTY.md)

## Segurança e limitações

- CSP ativa em `tauri.conf.json`; o player interno só recebe arquivos de `~/Música`, `~/Music`, `~/Downloads` e `~/Audio`.
- `TATUMUSIC_UPDATE_PUBKEY` é obrigatória para verificar o manifesto de atualização; sem ela, a verificação falha fechada. A assinatura cobre `version + "\n" + url`.
- `update_ytdlp` confere o SHA-256 publicado no release do yt-dlp antes de substituir o binário.
- O motor de stems instala `demucs==4.0.1` em um venv isolado.
- O servidor local de licenças aceita só `POST /validate` com JSON e é apenas para desenvolvimento.
- Nunca commite `license-server/keys.json`, arquivos `.env`, `*.b64`, tokens ou credenciais locais.

## Licença

Apache-2.0. Veja `LICENSE`.
