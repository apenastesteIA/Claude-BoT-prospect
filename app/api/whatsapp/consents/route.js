import { fail } from '../../../../lib/db.js';

// Consentimento comercial não pode ser autodeclarado pelo próprio formulário
// de campanha. Registre somente após conferir evidência real e auditável.
export async function POST() {
  return fail(new Error(
    'Cadastro automático de consentimento está bloqueado. Registre o opt-in somente após verificar evidência real (data, canal, texto aceito e prova arquivada), diretamente no processo administrativo seguro.'
  ), 403);
}
