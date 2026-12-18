// Mantém a rota existente para preservar a estrutura do projeto.
// A validação hub.challenge / X-Hub-Signature-256 era exclusiva da Meta.
// O recebimento de eventos da Evolution será habilitado em etapa separada,
// com autenticação própria configurada também no painel da Evolution.
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({
    ok: false,
    message: 'Webhook da Meta removido. O webhook da Evolution ainda não foi habilitado.',
  }, { status: 410 });
}

export async function POST() {
  return Response.json({
    ok: false,
    message: 'Webhook da Evolution ainda não está configurado. O envio de mensagens não depende desta rota.',
  }, { status: 501 });
}
