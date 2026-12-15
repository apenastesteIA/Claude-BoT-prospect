# Configuração inicial do WhatsApp

## Situação atual do número
O número informado está no WhatsApp pessoal. Antes da API, faça backup e avalie a migração para WhatsApp Business App. A coexistência entre Business App e Cloud API depende da elegibilidade e do fluxo de onboarding oferecido pela Meta. Não apague a conta nem compartilhe códigos de verificação.

## Preparação do banco
1. Abra o SQL Editor do projeto Supabase usado pelo bot.
2. Execute `supabase/whatsapp-schema.sql`.
3. Confira a criação das tabelas `whatsapp_settings`, `whatsapp_consents`, `whatsapp_campaigns`, `whatsapp_campaign_recipients`, `whatsapp_messages` e `whatsapp_webhook_events`.
4. A lista existente `suppressions` continua sendo usada para bloquear contatos que pediram para não receber mensagens.

## Variáveis privadas do servidor
Configure no provedor de hospedagem, nunca no navegador ou em commits:
- `WA_ACCESS_TOKEN`: token da Meta.
- `WA_PHONE_NUMBER_ID`: ID do número na plataforma.
- `WA_BUSINESS_ACCOUNT_ID`: ID da WABA.
- `WA_APP_SECRET`: segredo do app para validar assinatura dos webhooks.
- `WA_VERIFY_TOKEN`: segredo escolhido para verificação do webhook.
- `WA_API_VERSION`: versão Graph API ativa na conta.
- `WA_TEMPLATE`: nome de modelo aprovado, quando aplicável.
- `WA_DAILY_LIMIT`: limite operacional local (padrão 20).

## Regras obrigatórias
- Telefone público e `businesses.opt_in_basis` antigo não comprovam consentimento.
- Registrar consentimento com origem, texto, escopo, data e evidência.
- Antes de qualquer envio, validar consentimento vigente e ausência em `suppressions`.
- Mensagens iniciadas pela empresa devem obedecer às regras de modelos aprovados e janela de atendimento da Meta.
- A aprovação da campanha deve ser invalidada se conteúdo ou destinatários mudarem.
- O limite diário é uma trava interna, não substitui consentimento nem limites da Meta.
- Validar assinatura `X-Hub-Signature-256` dos webhooks.
- Nunca habilitar disparos até testar autenticação, opt-out, idempotência, limites e webhooks.

## O que esta etapa faz
Prepara o esquema de dados e a documentação. Não registra o número na Meta, não migra a conta e não envia mensagens. A automação de envio só deve ser ativada após onboarding oficial e revisão de consentimento.
