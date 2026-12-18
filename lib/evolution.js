// Integração server-side com Evolution API v2.
export function formatBrazilPhone(input) {
  let digits = String(input ?? '').replace(/\D/g, '');
  if (!digits) throw new Error('Informe um número de telefone.');
  if (!digits.startsWith('55')) digits = '55' + digits;
  if (!/^55\d{10,11}$/.test(digits)) {
    throw new Error('Telefone inválido. Use DDI 55 e número brasileiro com DDD (12 ou 13 dígitos no total).');
  }
  return digits;
}

export async function sendEvolutionText({ number, text }) {
  const baseUrl = process.env.EVOLUTION_API_URL?.trim().replace(/\/+$/, '');
  const instance = process.env.EVOLUTION_INSTANCE_NAME?.trim();
  const apiKey = process.env.EVOLUTION_API_KEY;

  if (!baseUrl || !instance || !apiKey) {
    throw new Error('Evolution API não configurada. Defina EVOLUTION_API_URL, EVOLUTION_INSTANCE_NAME e EVOLUTION_API_KEY.');
  }

  let parsedUrl;
  try { parsedUrl = new URL(baseUrl); } catch {
    throw new Error('EVOLUTION_API_URL precisa ser uma URL válida.');
  }
  if (process.env.NODE_ENV === 'production' && parsedUrl.protocol !== 'https:') {
    throw new Error('Em produção, EVOLUTION_API_URL precisa usar HTTPS.');
  }

  const formattedNumber = formatBrazilPhone(number);
  const message = String(text ?? '').trim();
  if (!message) throw new Error('A mensagem não pode estar vazia.');
  if (message.length > 4096) throw new Error('A mensagem ultrapassa o limite de 4096 caracteres.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(
      `${baseUrl}/message/sendText/${encodeURIComponent(instance)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: apiKey,
        },
        body: JSON.stringify({ number: formattedNumber, text: message, delay: 2000 }),
        cache: 'no-store',
        signal: controller.signal,
      },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = data?.message || data?.error || data?.response?.message || 'A Evolution API recusou o envio.';
      throw new Error(String(Array.isArray(detail) ? detail.join('; ') : detail).slice(0, 500));
    }
    return {
      number: formattedNumber,
      messageId: data?.key?.id || data?.message?.key?.id || data?.data?.key?.id || data?.id || null,
      response: data,
    };
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error('Tempo limite de 10 segundos excedido. O resultado pode ser indeterminado; confira a conversa antes de tentar novamente.');
      timeoutError.code = 'EVOLUTION_TIMEOUT';
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
