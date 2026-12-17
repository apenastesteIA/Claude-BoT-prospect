'use client';
import { useEffect, useState } from 'react';

async function api(url, method = 'GET', body) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Falha na solicitação');
  return data;
}

export default function WhatsAppPage() {
  const [leads, setLeads] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [selected, setSelected] = useState([]);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('');
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = async () => {
    const [leadData, campaignData] = await Promise.all([
      api('/api/leads'),
      api('/api/whatsapp/campaigns'),
    ]);
    setLeads(leadData.leads || []);
    setCampaigns(campaignData.campaigns || []);
  };

  useEffect(() => { refresh().catch(e => setMessage(e.message)); }, []);

  const toggle = (id) => setSelected(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id]);
  const create = async () => {
    setLoading(true); setMessage('');
    try {
      const result = await api('/api/whatsapp/campaigns', 'POST', {
        name, template_name: template, message_preview: preview, business_ids: selected,
      });
      setMessage(`Campanha criada para revisão. Elegíveis: ${result.campaign.eligible_count}; excluídos: ${result.excluded_count}. Nenhuma mensagem foi enviada.`);
      setName(''); setTemplate(''); setPreview(''); setSelected([]);
      await refresh();
    } catch (e) { setMessage(e.message); }
    setLoading(false);
  };

  const send = async (id) => {\n    if (!confirm('Confirma iniciar o envio deste lote? Serão enviados apenas modelos aprovados pela Meta para contatos com consentimento válido.')) return;\n    setLoading(true); setMessage('');\n    try {\n      const result = await api(`/api/whatsapp/campaigns/${id}/send`, 'POST', {});\n      setMessage(result.message || 'Lote processado.');\n      await refresh();\n    } catch (e) { setMessage(e.message); }\n    setLoading(false);\n  };\n\n  const approve = async (id) => {
    if (!confirm('Confirma a aprovação manual desta campanha? A aprovação não envia mensagens imediatamente.')) return;
    setLoading(true); setMessage('');
    try {
      const result = await api(`/api/whatsapp/campaigns/${id}/approve`, 'POST', {});
      setMessage(result.message);
      await refresh();
    } catch (e) { setMessage(e.message); }
    setLoading(false);
  };

  return (
    <main>
      <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <div><h1>Campanhas WhatsApp</h1><p className="mut">Preparação e aprovação manual. O envio automático permanece desativado.</p></div>
        <a href="/" style={{color:'var(--acc)'}}>Voltar à prospecção</a>
      </header>
      {message && <p role="status" className="card">{message}</p>}
      <section className="card">
        <h2>Nova campanha</h2>
        <label>Nome da campanha<input value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Apresentação de serviços - dezembro" /></label>
        <label>Nome exato do modelo aprovado na Meta<input value={template} onChange={e=>setTemplate(e.target.value)} placeholder="nome_do_template" /></label>
        <label>Prévia da mensagem<textarea value={preview} onChange={e=>setPreview(e.target.value)} placeholder="Texto informativo para identificar a campanha. O envio usará o modelo aprovado." /></label>
        <h2>Selecionar estabelecimentos ({selected.length})</h2>
        <p className="mut">A lista abaixo não significa autorização para contato. A API incluirá somente contatos com consentimento estruturado vigente e fora da lista de supressão.</p>
        <div style={{maxHeight:320,overflowY:'auto',border:'1px solid var(--line)',borderRadius:6,padding:8}}>
          {leads.map(lead => <label key={lead.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 0',borderBottom:'1px solid var(--line)'}}>
            <input type="checkbox" checked={selected.includes(lead.id)} onChange={()=>toggle(lead.id)} />
            <span>{lead.name} <small className="mut">— {lead.phone || 'sem telefone'}</small></span>
          </label>)}
          {!leads.length && <p className="mut">Nenhum estabelecimento cadastrado.</p>}
        </div>
        <button disabled={loading || !name.trim() || !template.trim() || !selected.length} onClick={create}>
          {loading ? 'Processando…' : 'Criar campanha para revisão'}
        </button>
      </section>
      <section className="card">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
          <h2>Campanhas recentes</h2><button className="sec" disabled={loading} onClick={()=>refresh().catch(e=>setMessage(e.message))}>Atualizar</button>
        </div>
        {!campaigns.length ? <p className="mut">Nenhuma campanha criada.</p> : campaigns.map(c => <article key={c.id} style={{padding:'12px 0',borderBottom:'1px solid var(--line)'}}>
          <b>{c.name}</b><p className="mut">Modelo: {c.template_name} · Destinatários selecionados: {c.recipient_count} · Elegíveis: {c.eligible_count} · Estado: {c.status}</p>
          {c.status === 'review' && <button disabled={loading || !c.eligible_count} onClick={()=>approve(c.id)}>Aprovar campanha</button>}\n          {c.status === 'approved' && <button disabled={loading} onClick={()=>send(c.id)}>Enviar lote (até 20)</button>}\n          {c.status === 'sending' && <button disabled={loading} onClick={()=>send(c.id)}>Continuar envio (até 20)</button>}
        </article>)}
      </section>
      <section className="card">
        <h2>Estado da integração</h2>
        <p>O envio usa a WhatsApp Cloud API oficial. Cada clique processa até 20 destinatários, sujeito ao limite diário do banco. Confirme que o número remetente está habilitado na Meta e que o nome do modelo corresponde exatamente a um template aprovado.</p>
        <p><b>Importante:</b> a aprovação manual não dispara mensagens. O botão Enviar lote inicia a chamada à Meta. Faça primeiro o teste com número de teste e um destinatário controlado. Não cole tokens, segredos ou códigos de verificação nesta página ou no chat.</p>
      </section>
    </main>
  );
}
