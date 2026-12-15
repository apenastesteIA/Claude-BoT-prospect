'use client';
import { useState, useEffect, useRef } from 'react';
const api = async (u, m = 'GET', b) => {
  const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Erro ' + r.status);
  return j;
};
const KEY = 'bot_active_search';
const getSaved = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const setSaved = (v) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch {} };
export default function Home() {
  const [tab, setTab] = useState('pesquisa');
  const [prompt, setPrompt] = useState(''), [plan, setPlan] = useState(null), [leads, setLeads] = useState([]);
  const [sel, setSel] = useState(null), [msg, setMsg] = useState(''), [prog, setProg] = useState(null), [busy, setBusy] = useState(false);
  const [active, setActive] = useState(''), [searches, setSearches] = useState([]), [hLoading, setHLoading] = useState(false);
  const cancel = useRef(false);
  const load = async (id) => {
    if (!id) { setLeads([]); return; }
    setLeads((await api('/api/leads?search_id=' + encodeURIComponent(id))).leads);
  };
  const pick = (id) => { setActive(id); setSaved(id); setSel(null); };
  useEffect(() => { const s = getSaved(); if (s) { setActive(s); load(s).catch((e) => setMsg(e.message)); } }, []);
  const loadHistory = async () => {
    setHLoading(true);
    try { setSearches((await api('/api/searches')).searches); } catch (e) { setMsg(e.message); }
    setHLoading(false);
  };
  useEffect(() => { if (tab === 'historico') loadHistory(); }, [tab]);
  const doPlan = async () => { setMsg(''); setBusy(true); try { setPlan(await api('/api/plan', 'POST', { prompt })); } catch (e) { setMsg(e.message); } setBusy(false); };
  const run = async () => {
    cancel.current = false; setMsg(''); setProg({ done: 0, total: 0, dup: 0 });
    try {
      const d = await api('/api/discover', 'POST', { plan, prompt });
      if (d.search_id) pick(d.search_id);
      setProg({ done: 0, total: d.ids.length, dup: d.duplicates });
      if (!d.ids.length) setMsg('Nenhum estabelecimento novo encontrado' + (d.duplicates ? ` (${d.duplicates} já estavam salvos).` : '.'));
      for (let i = 0; i < d.ids.length && !cancel.current; i += 3) {
        await api('/api/analyze', 'POST', { ids: d.ids.slice(i, i + 3) });
        setProg((p) => ({ ...p, done: Math.min(i + 3, d.ids.length) }));
        await load(d.search_id);
      }
      if (d.search_id) await load(d.search_id);
    } catch (e) { setMsg(e.message); }
    setProg(null); setPlan(null);
  };
  const clear = () => { pick(''); setLeads([]); setMsg(''); };
  const openSearch = async (id) => {
    pick(id); setMsg('');
    try { await load(id); } catch (e) { setMsg(e.message); }
    setTab('pesquisa');
  };
  const l = leads.find((x) => x.id === sel);
  const save = async (p) => { try { await api('/api/leads', 'PATCH', { id: l.id, ...p }); await load(active); } catch (e) { setMsg(e.message); } };
  const send = async () => { if (!confirm('Enviar a mensagem pelo WhatsApp Business Platform?')) return; try { await api('/api/send', 'POST', { id: l.id }); setMsg('Mensagem enviada.'); await load(active); } catch (e) { setMsg(e.message); } };
  const optout = async () => { try { await api('/api/optout', 'POST', { id: l.id }); await load(active); } catch (e) { setMsg(e.message); } };
  const ai = l?.ai || {};
  return (
    <main>
      <style>{`.brand-header{display:flex;align-items:center;gap:12px;margin:0 0 18px}.brand-header img{width:48px;height:48px;object-fit:contain;flex-shrink:0}.brand-header h1{margin:0;font-size:clamp(1.25rem,4vw,2rem);line-height:1.2}.row-h{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}.row-h h2{margin:0}.wrap{white-space:normal!important;min-width:180px}.tabs{margin-bottom:12px}@media(max-width:480px){.brand-header{gap:9px}.brand-header img{width:40px;height:40px}}`}</style>
      <header className="brand-header">
        <img src="/logo.webp" alt="Logo do Bot de Prospecção Inteligente" />
        <h1>Bot de Prospecção Inteligente</h1>
      </header>
      <div style={{marginBottom:12}}><a href="/whatsapp"><button type="button">Campanhas WhatsApp</button></a></div>
      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'pesquisa'} className={tab === 'pesquisa' ? '' : 'sec'} onClick={() => setTab('pesquisa')}>Pesquisa</button>
        <button role="tab" aria-selected={tab === 'historico'} className={tab === 'historico' ? '' : 'sec'} onClick={() => setTab('historico')}>Histórico</button>
      </nav>
      {msg && <p className="err" role="alert">{msg}</p>}
      {tab === 'pesquisa' && (<>
        <section className="card">
          <h2>Nova pesquisa</h2>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex.: Encontre até 100 oficinas mecânicas em Colombo, priorizando quem se beneficiaria de agendamento automático" />
          <button onClick={doPlan} disabled={!prompt.trim() || busy || !!prog}>{busy ? 'Interpretando…' : 'Interpretar pedido'}</button>
          {plan && (
            <div>
              <p><b>Plano da IA</b><br />Segmento: {plan.segment} — Local: {plan.location}<br />Buscas: {plan.queries.join(' | ')}</p>
              <label>Limite de estabelecimentos (máx. 100)<input type="number" min="1" max="100" value={plan.limit} onChange={(e) => setPlan({ ...plan, limit: +e.target.value })} /></label>
              {plan.missing.length > 0 ? <ul>{plan.missing.map((q) => <li key={q}>{q}</li>)}</ul> : <button onClick={run} disabled={!!prog}>Confirmar e pesquisar</button>}
            </div>
          )}
          {prog && <div><p>{prog.total ? `Analisando ${prog.done} de ${prog.total} (duplicados ignorados: ${prog.dup})` : 'Buscando estabelecimentos…'}</p><progress value={prog.done} max={prog.total || 1} /><button className="sec" onClick={() => (cancel.current = true)}>Cancelar</button></div>}
        </section>
        <section className="card tw">
          <div className="row-h">
            <h2>Resultados ({leads.length})</h2>
            {(active || leads.length > 0) && <button className="sec" onClick={clear} disabled={!!prog}>Limpar resultados</button>}
          </div>
          {!leads.length ? <p className="mut">{active ? 'Nenhum estabelecimento nesta pesquisa.' : 'Tela limpa. Faça uma nova pesquisa ou abra uma do Histórico.'}</p> : (
            <table><thead><tr><th>Nome</th><th>Categoria</th><th>Score</th><th>Prioridade</th><th>Status</th></tr></thead><tbody>
              {leads.map((x) => <tr key={x.id} className={'row' + (x.id === sel ? ' on' : '')} onClick={() => setSel(x.id)}><td>{x.name}</td><td>{x.category}</td><td>{x.score ?? '—'}</td><td>{x.priority && <span className={'tag ' + x.priority}>{x.priority}</span>}</td><td>{x.status}</td></tr>)}
            </tbody></table>
          )}
        </section>
        {l && (
          <section className="card" key={l.id}>
            <h2>{l.name}</h2>
            <p>{l.address}<br />Telefone: {l.phone || 'não localizado'} — Site: {l.website ? <a href={l.website} target="_blank" rel="noreferrer">{l.website}</a> : 'não localizado'}<br />Score {l.score ?? '—'} · Prioridade {l.priority || '—'} · Confiança {l.confidence || '—'}</p>
            {ai.erro && <p className="err">IA indisponível: {ai.erro}</p>}
            {ai.justification && <p>{ai.justification}</p>}
            {ai.facts?.length > 0 && <><b>Fatos confirmados</b><ul>{ai.facts.map((f, i) => <li key={i}>{f}</li>)}</ul></>}
            {ai.hypotheses?.length > 0 && <><b>Hipóteses (não confirmadas)</b><ul>{ai.hypotheses.map((f, i) => <li key={i}>{f}</li>)}</ul></>}
            {ai.services?.length > 0 && <p><b>Serviços recomendados:</b> {ai.services.join(', ')}</p>}
            {ai.approach && <p><b>Abordagem:</b> {ai.approach}</p>}
            {l.factors && <p className="mut">Composição do score: {Object.entries(l.factors).map(([k, v]) => `${k} ${v}`).join(' · ')}</p>}
            {l.site_analysis?.evidence && <><b>Evidências ({new Date(l.site_analysis.checked_at).toLocaleString('pt-BR')})</b><ul>{l.site_analysis.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul></>}
            <label>Mensagem inicial (editável)<textarea defaultValue={l.message || ''} onBlur={(e) => e.target.value !== (l.message || '') && save({ message: e.target.value })} /></label>
            <label>Observações<textarea defaultValue={l.notes || ''} onBlur={(e) => e.target.value !== (l.notes || '') && save({ notes: e.target.value })} /></label>
            <label>Status<input defaultValue={l.status} onBlur={(e) => save({ status: e.target.value })} /></label>
            <label>Base legal / autorização do contato (obrigatório para enviar)<input defaultValue={l.opt_in_basis || ''} onBlur={(e) => save({ opt_in_basis: e.target.value })} /></label>
            <label><input type="checkbox" checked={!!l.approved} onChange={(e) => save({ approved: e.target.checked })} /> Aprovo o envio desta abordagem</label><br />
            <button onClick={send} disabled={!l.approved || l.status === 'optout'}>Enviar pelo WhatsApp</button>
            <button className="bad" onClick={optout}>Registrar pedido de não receber mensagens</button>
          </section>
        )}
      </>)}
      {tab === 'historico' && (
        <section className="card tw">
          <div className="row-h"><h2>Histórico de pesquisas</h2><button className="sec" onClick={loadHistory} disabled={hLoading}>Atualizar</button></div>
          {hLoading ? <p className="mut">Carregando…</p> : !searches.length ? <p className="mut">Nenhuma pesquisa feita ainda.</p> : (
            <table><thead><tr><th>Data</th><th>Pedido</th><th>Local</th><th>Estabelecimentos</th><th></th></tr></thead><tbody>
              {searches.map((s) => <tr key={s.id} className={s.id === active ? 'on' : ''}>
                <td>{new Date(s.created_at).toLocaleString('pt-BR')}</td>
                <td className="wrap">{s.prompt}</td>
                <td>{s.plan?.location || '—'}</td>
                <td>{s.total}</td>
                <td><button onClick={() => openSearch(s.id)}>Abrir</button></td>
              </tr>)}
            </tbody></table>
          )}
        </section>
      )}
    </main>
  );
}
