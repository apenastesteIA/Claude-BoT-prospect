# Evolution API v2 na Oracle Cloud (Always Free)

Stack preparada para uma VM Ubuntu com Docker Compose. Inclui Evolution API v2.3.8, PostgreSQL e Redis com volumes persistentes, e Caddy para HTTPS automatico.

## Antes de iniciar

1. Crie uma VM Ubuntu na Oracle Cloud Always Free e reserve um IP publico.
2. Configure um registro DNS do tipo A (por exemplo, `evo.seudominio.com`) apontando para esse IP.
3. Libere TCP 22, 80 e 443 no firewall da Oracle e no firewall do Ubuntu. Nao exponha as portas 5432, 6379 ou 8080 publicamente.
4. Instale Docker Engine e o plugin Docker Compose na VM, seguindo a documentacao oficial do Docker.
5. Copie esta pasta para a VM.

## Configuracao

```bash
cp .env.example .env
nano .env
```

Preencha `EVOLUTION_DOMAIN` com o dominio real. Gere duas strings aleatorias fortes, somente hexadecimais, para `AUTHENTICATION_API_KEY` e `POSTGRES_PASSWORD`. Nunca reutilize a mesma chave. Nao envie o arquivo `.env` para o GitHub.

## Subir os servicos

```bash
docker compose up -d
docker compose ps
docker compose logs -f evolution-api
```

O Caddy solicita e renova o certificado HTTPS automaticamente quando o DNS ja aponta para a VM e as portas 80/443 estao acessiveis.

Teste a API abrindo `https://SEU_DOMINIO/`. Para chamadas autenticadas, use o header `apikey` com o valor de `AUTHENTICATION_API_KEY`.

## Conectar o Claude-BoT-prospect

Depois de a Evolution estar online, crie uma instancia pela API/Manager e conecte o WhatsApp Business lendo o QR Code em **Aparelhos conectados**. Em seguida, cadastre SOMENTE no ambiente Preview da Vercel:

- `EVOLUTION_API_URL=https://SEU_DOMINIO`
- `EVOLUTION_INSTANCE_NAME=nome_exato_da_instancia`
- `EVOLUTION_API_KEY=mesmo_valor_de_AUTHENTICATION_API_KEY`

Todas sao variaveis server-side; nunca use prefixo `NEXT_PUBLIC_`.

## Persistencia e seguranca

- PostgreSQL, Redis e dados das instancias usam volumes Docker persistentes.
- Banco e Redis ficam apenas na rede privada do Compose.
- Mantenha o envio de campanhas desativado ate testar com seu proprio numero e auditar os consentimentos.
- Baileys conecta via WhatsApp Web e nao e a API oficial da Meta; podem existir desconexoes ou restricoes impostas pelo WhatsApp.
- Faça backups periodicos dos volumes, especialmente `postgres_data` e `evolution_instances`.

## Atualizar

Antes de atualizar a imagem, faça backup. A versao esta fixada em `v2.3.8` para evitar atualizacoes inesperadas. Consulte a documentacao oficial antes de alterar a tag.
