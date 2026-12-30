# Segurança

O TatuMusic trata arquivos locais, downloads da internet e credenciais do usuário. Este resumo lista as proteções do núcleo público.

## Proteções do núcleo

- URLs de download e de atualização precisam usar `http://` ou `https://`; os argumentos são passados ao `yt-dlp` com fim de opções (`--`).
- Nomes de modelos, stems e arquivos temporários são limitados às pastas do app. Arquivos temporários ficam em diretório privado do usuário.
- Modelos de stems só são baixados de URL e com SHA-256 vindos do catálogo; o checksum é obrigatório.
- Downloads parciais são removidos ao cancelar.
- A janela usa CSP definida em `tauri.conf.json` e o protocolo de assets só lê as pastas de mídia do usuário.
- O manifesto de atualização só é aceito com assinatura Ed25519 válida.
- A atualização do `yt-dlp` baixa o binário oficial, confere o SHA-256 publicado no release e troca o arquivo de forma atômica.
- O motor de stems instala uma versão fixa do Demucs em um ambiente virtual isolado.
- A licença é validada por `POST` em JSON, sem a chave na URL. O app grava a licença com permissão restrita.
- O servidor local de licenças é só para desenvolvimento; em produção use o servidor de licenças dedicado.

## Credenciais

Nunca commite nem compartilhe:

- `license-server/keys.json`
- arquivos `.env` e `.env.local`
- arquivos `*.b64`
- chaves privadas, tokens ou credenciais locais

O `.gitignore` cobre esses arquivos. O build Pro usa um pacote privado separado e não faz parte deste repositório.

## Relato de problemas

Não abra issue pública com detalhes exploráveis de segurança. Fale em privado com o mantenedor do projeto.
