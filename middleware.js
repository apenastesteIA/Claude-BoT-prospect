import { NextResponse } from 'next/server';

export function middleware(req) {
  const h = req.headers.get('authorization') || '';
  let u = '', p = '';
  try { [u, ...p] = atob(h.split(' ')[1] || '').split(':'); p = p.join(':'); } catch {}
  const expectedUser = process.env.ADMIN_USER || 'admin';
  const ok = process.env.ADMIN_PASSWORD && u === expectedUser && p === process.env.ADMIN_PASSWORD;
  if (!ok) {
    return new Response('Autenticação necessária', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Basic realm="Bot de Prospecção"' },
    });
  }
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-authenticated-admin', expectedUser);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/whatsapp/webhook).*)'],
};
