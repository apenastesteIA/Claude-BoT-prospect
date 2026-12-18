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
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const refresh = async () => {
    const [leadData, campaignData] = await Promise.all([
      api('/api/leads'),
      api('/api/whatsapp/campaigns'),
    ]);
    setLeads(leadData.leads || []);
    setCampaigns(campaignData.campaigns || []);
  };

  useEffect(() => { refresh().catch(error => setFeedback({ type: 'error', text: error.message })); }, []);

  const toggle = id => setSelected(old => old.includes(id) ? old.filter(item => item !== id) : [...old, id]);

  const create = async () => {
    setLoading(true);
    setFeedback({ type: '', text: '' });
    try {
      const result = await api('/api/whatsapp/campaigns', 'POST', {
        name,
        message: messageText,
        business_ids: selected,
      });
      setFeedback({
        type: 'success',
        text: `Campanha criada para revisão. Elegíveis: ${result.campaign.eligible_count}; excluídos: ${result.excluded_count}. Nenhuma mensagem foi enviada.`,
      });
      setName('');
      setMessageText('');
      setSelected([]);
      await refresh();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const send = async id => {
    if (!confirm('Confirma enviar este texto aos contatos elegíveis e previamente autorizados?')) return;
    setLoading(true);
    setFeedback({ type: '', text: '' });
    try {
      const result = await api(`/api/whatsapp/campaigns/${id}/send`, 'POST', {});
      setFeedback({ type: 'success', text: result.message || 'Lote processado.' });
      await refresh();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const approve = async id => {
    if (!confirm('Confirma a aprovação manual desta campanha? A aprovação não envia mensagens.')) return;
    setLoading(true);
    setFeedback({ type: '', text: '' });
    try {
      const result = await api(`/api/whatsapp/campaigns/${id}/approve`, 'POST', {});
      setFeedback({ type: 'success', text: result.message });
      await refresh();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main>
      <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <div><h1>Campanhas WhatsApp</h1><p className="mut">Envio manual pela Evolution API v2. Cada lote respeita o limite diário configurado.</p></div>
        <a href="/" style={{color:'var(--acc)'}}>Voltar à prospecção</a>
      </header>
      {feedback.text && <p role="status" aria-live="polite" className={feedback.type === 'error' ? 'err card' : 'card'}>{feedback.text}</p>}
      <section className="card">
        <h2>Nova campanha</h2>
        <label>Nome da campanha<input value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Apresentação de serviços" /></label>
        <label>Texto da mensagem<textarea value={messageText} maxLength={4096} onChange={event => setMessageText(event.target.value)} placeholder="Digite a mensagem que será enviada pelo WhatsApp..." /></label>
        <p className="mut">{messageText.length}/4096 caracteres.</p>
        <h2>Selecionar estabelecimentos ({selected.length})</h2>
        <p className="mut">Serão considerados somente contatos com consentimento registrado e vigente, fora da lista de supressão. Encontrar um telefone no Google Maps não equivale a autorização para enviar mensagens.</p>
        <div style={{maxHeight:320,overflowY:'auto',border:'1px solid var(--line)',borderRadius:6,padding:8}}>
          {leads.map(lead => <label key={lead.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 0',borderBottom:'1px solid var(--line)'}}>
            <input type="checkbox" checked={selected.includes(lead.id)} onChange={() => toggle(lead.id)} />
            <span>{lead.name} <small className="mut">— {lead.phone || 'sem telefone'}</small></span>
          </label>)}
          {!leads.length && <p className="mut">Nenhum estabelecimento cadastrado.</p>}
        </div>
        <button disabled={loading || !name.trim() || !messageText.trim() || !selected.length} onClick={create}>
          {loading ? 'Processando…' : 'Criar campanha para revisão'}
        </button>
      </section>
      <section className="card">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
          <h2>Campanhas recentes</h2>
          <button className="sec" disabled={loading} onClick={() => refresh().catch(error => setFeedback({ type: 'error', text: error.message }))}>Atualizar</button>
        </div>
        {!campaigns.length ? <p className="mut">Nenhuma campanha criada.</p> : campaigns.map(campaign => (
          <article key={campaign.id} style={{padding:'12px 0',borderBottom:'1px solid var(--line)'}}>
            <b>{campaign.name}</b>
            <p className="mut">Destinatários selecionados: {campaign.recipient_count} · Elegíveis: {campaign.eligible_count} · Estado: {campaign.status}</p>
            {campaign.message_preview && <p style={{whiteSpace:'pre-wrap'}}>{campaign.message_preview}</p>}
            {campaign.status === 'review' && <button disabled={loading || !campaign.eligible_count} onClick={() => approve(campaign.id)}>Aprovar campanha</button>}
            {campaign.status === 'approved' && <button disabled={loading} onClick={() => send(campaign.id)}>Enviar lote (até 20)</button>}
            {campaign.status === 'sending' && <button disabled={loading} onClick={() => send(campaign.id)}>Continuar envio (até 20)</button>}
          </article>
        ))}
      </section>
      <section className="card">
        <h2>Estado da integração</h2>
        <p>A chave da Evolution API é utilizada exclusivamente no servidor. O navegador chama apenas as rotas internas do projeto. Cada lote processa até 20 contatos, sujeito ao limite diário do Supabase.</p>
        <p><b>Importante:</b> a aprovação não envia mensagens. O envio só começa quando você aciona o botão. Use somente contatos que autorizaram receber mensagens e respeite pedidos de saída.</p>
      </section>
    </main>
  );
}
