import { useEffect, useMemo, useState } from 'react'
import type React from 'react'
import { HashRouter, Routes, Route, NavLink, Navigate, Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { createClient } from '@supabase/supabase-js'

// ===== Datos y conexión (Supabase) =====
export const sb = createClient(import.meta.env.VITE_SUPABASE_URL || 'http://localhost', import.meta.env.VITE_SUPABASE_ANON_KEY || 'x')
export const fmt = (n: number) => 'S/ ' + n.toFixed(2)
export type Item = { concept_key: string; name: string; amount: number; prev_amount: number; explanation: string; reason: string; color: string }
export type Bill = { period: string; total: number; prev_total: number; due_date: string; items: Item[] }
export type User = { name: string; phone: string; pid?: string }
const BASE = { concept_key: 'plan', name: 'Plan mensual', color: '#019DF4', explanation: 'Es el precio fijo de tu plan. Se cobra todos los meses por tener tu servicio activo.', reason: 'Cargo fijo mensual. No cambió respecto al mes anterior.' }
const POOL = [
  { concept_key: 'datos', name: 'Paquete adicional de datos', color: '#5CB615', r: [5, 25], explanation: 'Corresponde a un paquete adicional de datos que se agregó a tu servicio durante el periodo.', reason: 'Se registró un paquete de datos extra este mes.' },
  { concept_key: 'prop', name: 'Cargo proporcional', color: '#F5A623', r: [3, 15], explanation: 'Es un cobro por los días en que usaste un servicio o cambio que empezó a mitad del periodo, no por el mes completo.', reason: 'Se calcula según los días de uso dentro del periodo.' },
  { concept_key: 'roam', name: 'Llamadas internacionales y roaming', color: '#8E5CF6', r: [6, 30], explanation: 'Es el costo de llamadas a otros países o del uso de tu línea fuera del Perú, que no están incluidos en tu plan.', reason: 'Se registró uso fuera de lo incluido en tu plan.' },
  { concept_key: 'deco', name: 'Decodificador adicional', color: '#E0475B', r: [9.9, 9.9], explanation: 'Es el alquiler mensual de un decodificador extra que se activó en tu servicio.', reason: 'Se agregó un equipo adicional durante el periodo.' },
  { concept_key: 'terc', name: 'Servicios de terceros', color: '#14B8A6', r: [4, 12], explanation: 'Son suscripciones con otras empresas (juegos, contenidos) que se cobran a través de tu línea.', reason: 'Se activó una suscripción durante el periodo. Puedes darla de baja.' },
]
const r2 = (n: number) => Math.round(n * 100) / 100
// Mismo celular = mismo recibo (datos ilustrativos)
export function buildBill(phone: string): Bill {
  let s = 7; for (const ch of phone) s = (s * 31 + ch.charCodeAt(0)) | 0
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const plan = [39.9, 49.9, 59.9, 69.9, 79.9, 99.9][Math.floor(r() * 6)]
  const pool = POOL.map(c => ({ c, k: r() })).sort((a, b) => a.k - b.k).map(x => x.c)
  const n = 1 + Math.floor(r() * 3)
  const items: Item[] = [{ ...BASE, amount: plan, prev_amount: plan }]
  pool.slice(0, n).forEach((c, i) => {
    const amount = r2(c.r[0] + r() * (c.r[1] - c.r[0]))
    const prev_amount = i === 0 && r() < 0.4 ? r2(amount * 0.5) : 0
    items.push({ concept_key: c.concept_key, name: c.name, color: c.color, explanation: c.explanation, reason: c.reason, amount, prev_amount })
  })
  const total = r2(items.reduce((t, i) => t + i.amount, 0))
  const prev_total = r2(items.reduce((t, i) => t + i.prev_amount, 0))
  return { period: '2026-10', total, prev_total, due_date: `2026-11-${10 + Math.floor(r() * 16)}`, items }
}
const session = crypto.randomUUID()
export function log(user: User | null, event: string, screen = '', props: object = {}) {
  try { sb.rpc('log_event', { p_participant: user?.pid ?? null, p_session: session, p_event: event, p_screen: screen, p_props: props }).then(() => {}, () => {}) } catch { /* nunca bloquear la UI */ }
}
export async function register(name: string, phone: string, bill: Bill): Promise<string | undefined> {
  try {
    const { data } = await sb.rpc('register_participant', { p_name: name, p_phone: phone, p_bill: { ...bill, items: bill.items.map(({ color, ...i }) => i) } })
    return (data as { participant_id?: string } | null)?.participant_id
  } catch { return undefined }
}
export function rng(phone: string, salt: string) {
  let s = 11; for (const ch of phone + salt) s = (s * 33 + ch.charCodeAt(0)) | 0
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export type Month = { label: string; total: number; items: Item[] }
export function history(bill: Bill, phone: string): Month[] {
  const r = rng(phone, 'hist'); const L = ['Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre']
  return L.map((label, i) => {
    const items = bill.items.map((it, k) => ({ ...it, amount: i === 5 ? it.amount : i === 4 ? it.prev_amount : k === 0 ? it.amount : r() < 0.5 ? Math.round(it.amount * (0.6 + r() * 0.6) * 100) / 100 : 0 }))
    return { label, total: Math.round(items.reduce((t, x) => t + x.amount, 0) * 100) / 100, items }
  })
}

// ===== Pantallas extra y panel admin =====
type PX = { user: User; bill: Bill }
const H = ({ t, s }: { t: string; s?: string }) => <header><h1>{t}</h1>{s && <p>{s}</p>}</header>

export function Usage({ user }: PX) {
  const r = rng(user.phone, 'uso')
  const rows: [string, number, number, string][] = [['Datos', +(2 + r() * 16).toFixed(1), 20, 'GB'], ['Minutos', Math.round(r() * 300), 300, 'min'], ['SMS', Math.round(r() * 100), 100, 'SMS']]
  return (<><H t="Consumo" s="Valores ilustrativos del periodo" /><div className="scroll">{rows.map(([n, u, m, k]) => <div className="card" key={n}><div className="row"><b>{n}</b><span className="mute">{u} de {m} {k}</span></div><progress max={m} value={u} /></div>)}</div></>)
}

export function History({ user, bill }: PX) {
  return (<><H t="Historial de recibos" s="Últimos 6 meses" /><div className="scroll">{[...history(bill, user.phone)].map((m, i) => ({ m, i })).reverse().map(({ m, i }) => <Link className="card row" to={`/historial/${i}`} key={m.label}><b>{m.label} de 2026</b><b>{fmt(m.total)}</b></Link>)}</div></>)
}

export function Plan({ bill }: PX) {
  return (<><H t="Mi plan" /><div className="scroll"><div className="card"><b>Plan mensual</b><div className="big sm">{fmt(bill.items[0].amount)}</div>
    <ul><li>Datos, minutos y SMS según tu plan (ilustrativo)</li><li>Redes sociales sin consumir datos</li><li>Atención en línea</li></ul></div></div></>)
}

export function Notifs() {
  return (<><H t="Notificaciones" /><div className="scroll">{[['Tu recibo de octubre ya está disponible', 'Hoy'], ['Vence en 3 días', 'Hace 2 días'], ['Tu recibo subió: revisa el comparador', 'Hace 3 días']].map(([a, b]) => <div className="card" key={a}><b>{a}</b><span className="mute">{b}</span></div>)}</div></>)
}

const FAQ: [string, string][] = [['¿Qué es el cargo proporcional?', 'Es un cobro por los días de uso de un servicio que empezó a mitad del periodo.'], ['¿Cuándo vence mi recibo?', 'La fecha aparece en Inicio, debajo del monto a pagar.'], ['¿Cómo pago mi recibo?', 'En este prototipo el pago es simulado: Inicio > Pagar.']]
export function Help({ user }: PX) {
  const [open, setOpen] = useState(-1); const [msg, setMsg] = useState(''); const [chat, setChat] = useState<string[]>(['Hola, soy el asistente de prueba. Pregúntame sobre tu recibo.'])
  const send = () => {
    if (!msg.trim()) return; log(user, 'chat_message', 'ayuda'); const q = msg.toLowerCase()
    const a = q.includes('cambi') || q.includes('sub') ? 'Tu recibo cambia cuando se agregan o quitan cargos. Mira Comparar meses.' : q.includes('pag') ? 'Puedes simular el pago desde Inicio.' : 'Respuesta de ejemplo: este chat es simulado. Prueba con «por qué subió» o «pagar».'
    setChat(c => [...c, 'Tú: ' + msg, a]); setMsg('')
  }
  return (<><H t="Ayuda" /><div className="scroll">
    <Link className="card" to="/comparar" onClick={() => log(user, 'faq_open', 'ayuda', { q: 'cambio' })}><b>¿Por qué cambió mi recibo?</b><span className="mute">Ver comparador →</span></Link>
    {FAQ.map(([q, a], i) => <button key={q} className="card" onClick={() => { setOpen(open === i ? -1 : i); log(user, 'faq_open', 'ayuda', { q }) }}><b>{q}</b>{open === i && <span className="mute">{a}</span>}</button>)}
    <div className="card">{chat.map((c, i) => <p key={i} className="mute">{c}</p>)}<input value={msg} maxLength={200} onChange={e => setMsg(e.target.value)} onKeyDown={e => e.key === 'Enter' && send()} placeholder="Escribe tu duda" /><button className="btn" onClick={send}>Enviar</button></div></div></>)
}

export function Survey({ user }: PX) {
  const [a, setA] = useState({ entendi: '', facil: 0, comentario: '' }); const [done, setDone] = useState(false)
  if (done) return <div className="scroll center"><h1>¡Gracias!</h1><p>Tus respuestas se guardaron.</p></div>
  return (<><H t="Cuestionario final" /><div className="scroll">
    <p>¿Entendiste por qué subió tu recibo?</p><div className="chips">{['Sí', 'Más o menos', 'No'].map(x => <button key={x} className={'chip' + (a.entendi === x ? ' on' : '')} onClick={() => setA({ ...a, entendi: x })}>{x}</button>)}</div>
    <p>¿Qué tan fácil fue (1 = difícil, 5 = muy fácil)?</p><div className="chips">{[1, 2, 3, 4, 5].map(n => <button key={n} className={'chip' + (a.facil === n ? ' on' : '')} onClick={() => setA({ ...a, facil: n })}>{n}</button>)}</div>
    <input value={a.comentario} maxLength={300} placeholder="Comentario (opcional)" onChange={e => setA({ ...a, comentario: e.target.value })} />
    <button className="btn" disabled={!a.entendi || !a.facil} onClick={async () => { try { await sb.rpc('submit_survey', { p_participant: user.pid ?? null, p_answers: a }) } catch { /* sigue */ } log(user, 'survey_submit', 'encuesta'); setDone(true) }}>Enviar</button></div></>)
}

type Row = Record<string, unknown>
export function Admin() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [ses, setSes] = useState(false); const [err, setErr] = useState('')
  const [parts, setParts] = useState<Row[]>([]); const [evs, setEvs] = useState<Row[]>([])
  const load = async () => {
    const p = await sb.from('admin_summary').select('*').order('created_at', { ascending: false }); const e = await sb.from('events').select('*').order('id', { ascending: false }).limit(300)
    if (p.error) { setErr('Sin permiso de administrador.'); setSes(false); return }
    setParts(p.data ?? []); setEvs(e.data ?? []); setSes(true)
  }
  useEffect(() => { sb.auth.getSession().then(({ data }) => data.session && load()) }, [])
  const login = async () => { const { error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) setErr('Correo o contraseña incorrectos.'); else { setErr(''); load() } }
  const csv = () => {
    const rows = [Object.keys(parts[0] ?? {}).join(','), ...parts.map(r => Object.values(r).map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows], { type: 'text/csv' })); a.download = 'participantes.csv'; a.click()
  }
  const wipe = async () => { if (!confirm('¿Borrar TODOS los datos de participantes? No se puede deshacer.')) return; await sb.from('participants').delete().not('id', 'is', null); await sb.from('events').delete().gt('id', 0); load() }
  if (!ses) return (<div className="scroll"><h1>Panel del investigador</h1><input value={email} onChange={e => setEmail(e.target.value)} placeholder="Correo" /><input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Contraseña" />{err && <p className="err">{err}</p>}<button className="btn" onClick={login}>Entrar</button></div>)
  return (<div className="scroll"><h1>Panel del investigador</h1><p>{parts.length} participantes · {evs.length} eventos recientes · {parts.reduce((t, r) => t + Number(r.why_opened ?? 0), 0)} «¿Por qué?» abiertos</p>
    <div className="row"><button className="btn" onClick={csv}>Exportar CSV</button><button className="btn ghost" onClick={wipe}>Borrar todos los datos</button></div>
    {parts.map(r => <div className="card" key={String(r.id)}><b>{String(r.name)} · {String(r.phone)}</b><span className="mute">¿Por qué?: {String(r.why_opened)} · Comparar: {String(r.compare_opened)} · Llegó a «¿Por qué subió?»: {r.reached_why_up ? 'sí' : 'no'} · Tiempo: {String(r.time_to_why_up ?? '—')}</span></div>)}
    <h3>Últimos eventos</h3>{evs.slice(0, 50).map(e => <p className="mute" key={String(e.id)}>{String(e.created_at).slice(11, 19)} · {String(e.event)} · {String(e.screen ?? '')}</p>)}</div>)
}

// ===== App principal =====

const CSS = `@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap');
:root{--blue:#019DF4;--navy:#0B2739;--green:#5CB615;--bg:#F1F4F7;--card:#fff;--ink:#0B2739;--mute:#5B6B78;--line:#E2E8ED}
@media(prefers-color-scheme:dark){:root{--bg:#0A1A25;--card:#112B3D;--ink:#EAF3F9;--mute:#9DB2C2;--line:#1E3C52}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:'Plus Jakarta Sans',system-ui,sans-serif}
.phone{display:flex;flex-direction:column;height:100dvh;max-width:430px;margin:0 auto;background:var(--bg);position:relative;overflow:hidden}
@media(min-width:600px){.phone{height:820px;margin:20px auto;border-radius:36px;border:8px solid var(--navy)}}
header{background:var(--blue);color:#fff;padding:20px 20px 22px;border-radius:0 0 22px 22px}header h1{margin:6px 0 2px;font-size:22px}header p{margin:0;opacity:.9;font-size:14px}
.wordmark{font-weight:800;font-size:20px;letter-spacing:-.5px}.wordmark b{font-size:11px;background:var(--navy);color:#fff;border-radius:8px;padding:2px 7px;margin-left:6px;vertical-align:middle}
.scroll{flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px}.scroll>.wordmark{color:var(--blue)}.center{align-items:center;justify-content:center;text-align:center}
.card{background:var(--card);border-radius:16px;padding:16px;box-shadow:0 1px 3px #0001;display:flex;flex-direction:column;gap:8px;border:0;color:inherit;font:inherit;text-align:left}.card p,.card h3{margin:0}
.row{display:flex;justify-content:space-between;align-items:center;gap:10px}.t{font-size:14px;padding:4px 0;border-bottom:1px solid var(--line)}
.mute{color:var(--mute);font-size:14px}.big{font-size:34px;font-weight:800}.big.sm{font-size:24px}.foot{text-align:center;color:var(--mute);font-size:12px}
.btn{display:flex;justify-content:center;align-items:center;min-height:46px;border:0;border-radius:14px;background:var(--blue);color:#fff;font:700 15px inherit;text-decoration:none;cursor:pointer;padding:0 16px}
.btn.ghost{background:transparent;color:var(--blue);border:2px solid var(--blue)}.btn:disabled{opacity:.5}
.badge{font-size:12px;font-weight:700;background:#FFF1D6;color:#8A5A00;border-radius:10px;padding:3px 9px}.badge.ok,.badge.new{background:#E3F5D3;color:#2F6B05}
.promo{background:var(--navy);color:#fff;border-radius:16px;padding:16px;border-left:8px solid var(--blue);text-decoration:none;font-weight:700}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:8px}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.diff{font-weight:800;font-size:18px}.diff.up{color:#D6293E}.diff.down{color:var(--green)}.opt.on{outline:3px solid var(--blue)}
label{display:flex;flex-direction:column;gap:6px;font-weight:700;font-size:14px}input{min-height:46px;border-radius:12px;border:2px solid var(--line);padding:0 12px;font:inherit;background:var(--card);color:var(--ink)}
.notice{background:#FFF1D6;color:#5C3D00;border-radius:12px;padding:12px;font-size:13px;line-height:1.5}.err{color:#D6293E;margin:0;font-weight:700}
nav{display:flex;background:var(--card);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}nav a{flex:1;text-align:center;padding:14px 4px;font-size:12px;font-weight:700;color:var(--mute);text-decoration:none;min-height:44px}nav a.active{color:var(--blue)}
.scrim{position:absolute;inset:0;background:#0008;display:flex;align-items:flex-end}.sheet{background:var(--card);width:100%;border-radius:22px 22px 0 0;padding:20px;display:flex;flex-direction:column;gap:10px;max-height:85%;overflow:auto}
.sheet h2{margin:0;font-size:18px}.quote{background:var(--bg);border-left:4px solid var(--blue);padding:10px;border-radius:8px;margin:0}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{border:2px solid var(--line);background:none;color:var(--ink);border-radius:20px;padding:8px 12px;font:600 13px inherit;min-height:44px}.chip.on{background:var(--blue);border-color:var(--blue);color:#fff}
:focus-visible{outline:3px solid var(--green);outline-offset:2px}svg text{fill:var(--ink);font-size:12px}
progress{width:100%;height:12px;accent-color:var(--blue)}a.chip,a.card{text-decoration:none;display:flex;align-items:center}ul{margin:0;padding-left:18px;line-height:1.7}
/* ===== Mejora visual ===== */
:root{--blue2:#0079C9;--shadow:0 4px 18px rgba(1,60,110,.10)}
.phone{background:var(--bg)}
header{background:linear-gradient(160deg,var(--blue) 0%,var(--blue2) 100%);padding:calc(18px + env(safe-area-inset-top)) 20px 30px;border-radius:0 0 32px 32px;box-shadow:0 8px 24px rgba(1,120,200,.25)}
header h1{font-size:24px;letter-spacing:-.4px}.hrow{display:flex;justify-content:space-between;align-items:center;gap:12px}.hrow+.hrow{margin-top:14px}.hrow p{margin:0;opacity:.85;font-size:13px}.hrow h1{margin:2px 0 0}
.wordmark b{background:#fff3;backdrop-filter:blur(4px)}
.avatar{width:46px;height:46px;border-radius:50%;background:#fff;color:var(--blue2);display:grid;place-items:center;font-weight:800;font-size:19px;box-shadow:0 2px 8px #0003}
.bell{position:relative;width:40px;height:40px;border-radius:50%;background:#fff2;display:grid;place-items:center}.bell svg{width:22px;height:22px;stroke:#fff;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.bell i{position:absolute;top:9px;right:10px;width:9px;height:9px;border-radius:50%;background:#FF5A5F;border:2px solid var(--blue2)}
.scroll{padding:18px 16px;gap:14px;animation:in .28s ease both}@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.card{border-radius:20px;box-shadow:var(--shadow);border:1px solid var(--line)}
.hero{background:linear-gradient(150deg,var(--navy) 0%,#123F5E 100%);color:#fff;border:0;margin-top:-26px;position:relative;padding:20px;box-shadow:0 12px 28px rgba(11,39,57,.35)}
.hero .mute{color:#B7CBD9}.hero .big{font-size:40px;letter-spacing:-1px}.hero h3{font-size:14px;font-weight:600;color:#B7CBD9}
.hero .btn.ghost{color:#fff;border-color:#fff5}.hero .badge{background:#FFD98A;color:#5C3D00}.hero .badge.ok{background:#B6F08A;color:#1E4D00}
.promo{background:linear-gradient(120deg,#FFF1D6,#FFE3A8);color:#5C3D00;border-left:0;border-radius:18px;box-shadow:var(--shadow);position:relative;padding-left:52px}
.promo::before{content:"!";position:absolute;left:14px;top:50%;transform:translateY(-50%);width:28px;height:28px;border-radius:50%;background:#F5A623;color:#fff;display:grid;place-items:center;font-weight:800}
.btn{border-radius:16px;min-height:50px;box-shadow:0 4px 12px rgba(1,157,244,.28);transition:transform .12s,filter .12s}.btn:active{transform:scale(.97);filter:brightness(.95)}.btn.ghost{box-shadow:none}
.card.row b{font-size:15px}.dot{width:12px;height:12px;box-shadow:0 0 0 4px color-mix(in srgb,currentColor 0%,transparent)}
nav{margin:0 12px 10px;border-radius:24px;border:1px solid var(--line);box-shadow:0 8px 24px rgba(11,39,57,.14);padding:6px;gap:2px}
nav a{display:flex;flex-direction:column;align-items:center;gap:2px;border-radius:18px;padding:8px 2px;font-size:11px;transition:background .2s,color .2s}
nav a svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
nav a.active{background:color-mix(in srgb,var(--blue) 14%,transparent);color:var(--blue)}
.sheet{animation:up .3s cubic-bezier(.2,.8,.2,1) both;box-shadow:0 -10px 40px #0004}.sheet::before{content:"";width:44px;height:5px;border-radius:3px;background:var(--line);margin:-8px auto 6px}.scrim{animation:fade .2s both}
@keyframes up{from{transform:translateY(100%)}}@keyframes fade{from{opacity:0}}
.chip{border-radius:22px}.chip.on{box-shadow:0 3px 10px rgba(1,157,244,.35)}
input,select{border-radius:14px}select{min-height:46px;border:2px solid var(--line);padding:0 10px;font:inherit;background:var(--card);color:var(--ink);border-radius:14px}
.big{letter-spacing:-.5px}.diff{border-radius:18px}progress{border-radius:8px;height:10px;overflow:hidden}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
/* ===== Botones más visibles + agente ===== */
.btn{font-size:16px;font-weight:800;min-height:54px;border-radius:16px;background:linear-gradient(180deg,#14B0FF,#0289E0);border-bottom:4px solid #0568A8;letter-spacing:.2px}
.btn:disabled{background:#9BB3C2;border-bottom-color:#7C94A3;box-shadow:none;opacity:1}
.btn.ghost{background:color-mix(in srgb,var(--blue) 12%,var(--card));color:#0068B0;border:2px solid var(--blue);border-bottom-width:4px}
@media(prefers-color-scheme:dark){.btn.ghost{color:#7CCBFF}}
.hero .btn.ghost{background:#ffffff1f;color:#fff;border-color:#fff}
.chip{border:2px solid var(--blue);font-weight:700;color:var(--ink)}.chip.on{background:var(--blue);color:#fff}
nav a{font-size:12px;font-weight:800}
.fab{position:absolute;right:14px;bottom:96px;z-index:20;display:flex;align-items:center;gap:8px;min-height:56px;padding:0 20px 0 16px;border:0;border-radius:32px;background:linear-gradient(135deg,#6FD11B,#2F8A00);color:#fff;font:800 15px inherit;cursor:pointer;box-shadow:0 8px 22px rgba(47,138,0,.55);animation:pulse 2.2s infinite}
.fab svg{width:24px;height:24px;stroke:#fff;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.fab:active{transform:scale(.96)}
@keyframes pulse{0%{box-shadow:0 8px 22px rgba(47,138,0,.55),0 0 0 0 rgba(111,209,27,.6)}70%{box-shadow:0 8px 22px rgba(47,138,0,.55),0 0 0 16px rgba(111,209,27,0)}100%{box-shadow:0 8px 22px rgba(47,138,0,.55),0 0 0 0 rgba(111,209,27,0)}}
.urg{display:flex;flex-direction:column;gap:10px}
.urgb{display:flex;align-items:center;gap:12px;text-align:left;min-height:62px;padding:10px 14px;border-radius:16px;border:2px solid var(--line);background:var(--card);color:var(--ink);font:inherit;cursor:pointer}
.urgb i{width:22px;height:22px;border-radius:50%;background:var(--c);flex:none}.urgb span{display:flex;flex-direction:column}.urgb small{color:var(--mute);font-size:13px}
.urgb.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 14%,var(--card));box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 30%,transparent)}
.urgb.on i{box-shadow:inset 0 0 0 5px #fff6}
/* ===== WhatsApp ===== */
.wa-btn{background:linear-gradient(180deg,#2EE070,#1FB955);border-bottom:4px solid #14893F;gap:8px}.wa-btn svg,.fab.wa svg{width:24px;height:24px;stroke:#fff;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.fab.wa{bottom:164px;width:56px;padding:0;justify-content:center;background:#25D366;animation:none;box-shadow:0 8px 20px rgba(20,137,63,.5);text-decoration:none}
.scrim{z-index:40}.urg.bad{outline:3px solid #D6293E;border-radius:18px;padding:6px}
.call-btn{background:linear-gradient(180deg,#2A66A0,#0B2739);border-bottom:4px solid #061723;gap:8px}.call-btn svg{width:22px;height:22px;stroke:#fff;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.danger{color:#C21F33!important;border-color:#D6293E!important;background:color-mix(in srgb,#D6293E 9%,var(--card))!important}
@media(prefers-color-scheme:dark){.danger{color:#FF8A97!important}}
.warn{background:#FFF1D6;color:#5C3D00;border-radius:14px;padding:12px;font-size:14px;line-height:1.5}
`
const ICON: Record<string, [string, string]> = {
  '/': ['Inicio', 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10'], '/recibo': ['Recibo', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'], '/comparar': ['Comparar', 'M5 20V10M12 20V4M19 20v-7'],
  '/consumo': ['Consumo', 'M4 18a8 8 0 1 1 16 0M12 18l4-6'], '/perfil': ['Perfil', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c0-4 4-6 8-6s8 2 8 6'] }
const load = (): User | null => { try { return JSON.parse(localStorage.getItem('mm_user') || 'null') } catch { return null } }
const fechaVence = (d: string) => `${+d.slice(8)} de noviembre de 2026`

export default function App() {
  const [user, setUser] = useState<User | null>(load)
  const [paid, setPaid] = useState(false)
  const bill = useMemo(() => (user ? buildBill(user.phone) : null), [user])
  const out = () => { log(user, 'logout'); localStorage.removeItem('mm_user'); setUser(null); setPaid(false) }
  return (
    <HashRouter>
      <style>{CSS}</style>
      <div className="phone"><Routes><Route path="/admin" element={<Admin />} /><Route path="*" element={!user || !bill ? <Register onDone={u => { localStorage.setItem('mm_user', JSON.stringify(u)); setUser(u) }} /> : <Shell user={user} bill={bill} paid={paid} setPaid={setPaid} out={out} />} /></Routes></div>
    </HashRouter>
  )
}

function Register({ onDone }: { onDone: (u: User) => void }) {
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (name.trim().length < 2) return setErr('Escribe tu nombre (mínimo 2 letras).')
    if (!/^9\d{8}$/.test(phone)) return setErr('El celular debe tener 9 dígitos y empezar con 9.')
    setBusy(true); const pid = await register(name.trim(), phone, buildBill(phone)); const u = { name: name.trim(), phone, pid }
    log(u, 'register', 'registro'); onDone(u)
  }
  return (<div className="scroll"><div className="wordmark">movi<b>prototipo</b></div><h1>Bienvenido</h1>
    <div className="notice">Prototipo académico del curso Creatividad Empresarial. <b>No es la app oficial de Movistar.</b> Guardamos solo tu nombre, celular y cómo usas el prototipo, únicamente para esta prueba. Los datos del recibo son ilustrativos.</div>
    <label>Nombre<input value={name} maxLength={40} onChange={e => setName(e.target.value)} autoComplete="name" /></label>
    <label>Celular (+51)<input value={phone} inputMode="numeric" maxLength={9} onChange={e => setPhone(e.target.value.replace(/\D/g, ''))} placeholder="9XXXXXXXX" /></label>
    {err && <p className="err" role="alert">{err}</p>}<button className="btn" disabled={busy} onClick={submit}>{busy ? 'Ingresando…' : 'Ingresar'}</button></div>)
}

function Shell({ user, bill, paid, setPaid, out }: { user: User; bill: Bill; paid: boolean; setPaid: (b: boolean) => void; out: () => void }) {
  const loc = useLocation(); const [agent, setAgent] = useState(false)
  useEffect(() => { log(user, 'screen_view', loc.pathname) }, [loc.pathname])
  const p = { user, bill, paid }
  return (<>
    <Routes>
      <Route path="/" element={<Home {...p} />} /><Route path="/recibo" element={<Detail {...p} />} />
      <Route path="/comparar" element={<Compare {...p} />} /><Route path="/por-que" element={<Why {...p} />} />
      <Route path="/pagar" element={<Pay {...p} setPaid={setPaid} />} />
      <Route path="/perfil" element={<Profile user={user} out={out} />} /><Route path="/consumo" element={<Usage {...p} />} /><Route path="/historial/:i" element={<HDetail {...p} />} /><Route path="/historial" element={<History {...p} />} /><Route path="/plan" element={<PlanX {...p} />} /><Route path="/cancelar" element={<Cancel {...p} />} /><Route path="/avisos" element={<Notifs />} /><Route path="/ayuda" element={<Help {...p} />} /><Route path="/encuesta" element={<Survey {...p} />} /><Route path="*" element={<Navigate to="/" />} />
    </Routes>
    <nav>{(Object.entries(ICON) as [string, [string, string]][]).map(([to, [l, d]]) => <NavLink key={to} to={to} end><svg viewBox="0 0 24 24"><path d={d} /></svg><span>{l}</span></NavLink>)}</nav>
    <button className="fab" onClick={() => { setAgent(true); log(user, 'agent_open', loc.pathname) }}><svg viewBox="0 0 24 24"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zM17 14h3v5h-3zM20 19c0 2-3 2-6 2" /></svg>Hablar con un agente</button>
    <a className="fab wa" href={wa('Hola, necesito ayuda con mi recibo (prototipo académico).')} target="_blank" rel="noopener noreferrer" aria-label="Escribir por WhatsApp" onClick={() => log(user, 'agent_whatsapp', loc.pathname)}>{WAI}</a>
    {agent && <Agent user={user} close={() => setAgent(false)} />}</>)
}
type P = { user: User; bill: Bill; paid: boolean }
const diff = (b: Bill) => Math.round((b.total - b.prev_total) * 100) / 100

function Home({ user, bill, paid }: P) {
  const d = diff(bill)
  return (<><header><div className="hrow"><div className="wordmark">movi<b>prototipo</b></div><Link to="/avisos" className="bell" aria-label="Notificaciones"><svg viewBox="0 0 24 24"><path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" /></svg><i /></Link></div><div className="hrow"><div><p>Buenas noches</p><h1>¡Hola, {user.name.split(' ')[0]}!</h1></div><div className="avatar">{user.name[0].toUpperCase()}</div></div></header>
    <div className="scroll">
      {d !== 0 && <Link to="/por-que" className="promo" onClick={() => log(user, 'why_up_open', 'inicio')}>Tu recibo {d > 0 ? 'subió' : 'bajó'} {fmt(Math.abs(d))} · ¿Por qué? →</Link>}
      <div className="card hero"><div className="row"><h3>Recibo de octubre de 2026</h3><span className={'badge' + (paid ? ' ok' : '')}>{paid ? 'Pagado' : 'Pendiente'}</span></div>
        <p className="mute">Total a pagar</p><div className="big">{fmt(bill.total)}</div><p className="mute">Vence el {fechaVence(bill.due_date)}</p>
        <Link className="btn" to="/recibo">Ver detalle</Link>{!paid && <Link className="btn ghost" to="/pagar">Pagar (simulado)</Link>}</div>
      <div className="chips">{[['/historial', 'Historial'], ['/plan', 'Mi plan'], ['/cancelar', 'Cancelar plan'], ['/ayuda', 'Ayuda'], ['/avisos', 'Avisos']].map(([to, l]) => <Link key={to} className="chip" to={to}>{l}</Link>)}</div>
      <p className="foot">Prototipo académico, no es la app oficial de Movistar.</p></div></>)
}

function HDetail({ user, bill }: P) {
  const { i } = useParams(); const m = history(bill, user.phone)[+(i ?? 5)] ?? history(bill, user.phone)[5]
  return <Detail user={user} paid={false} label={m.label} bill={{ ...bill, total: m.total, items: m.items.filter(x => x.amount > 0) }} />
}
function Detail({ user, bill, label = 'Octubre' }: P & { label?: string }) {
  const [sel, setSel] = useState<string | null>(null)
  const c = bill.items.find(i => i.concept_key === sel)
  return (<><header><h1>Mi recibo</h1><p>{label} de 2026 · {fmt(bill.total)}</p></header><div className="scroll">
    {bill.items.map(i => <div className="card" key={i.concept_key}><div className="row"><b><i className="dot" style={{ background: i.color }} />{i.name}</b><b>{fmt(i.amount)}</b></div>
      <button className="btn ghost" onClick={() => { setSel(i.concept_key); log(user, 'why_open', 'recibo', { concepto: i.concept_key }) }}>¿Por qué me cobran esto?</button></div>)}</div>
    {c && <div className="scrim" onClick={() => { log(user, 'why_close', 'recibo'); setSel(null) }}><div className="sheet" role="dialog" aria-modal onClick={e => e.stopPropagation()}>
      <h2>¿Por qué me cobran {fmt(c.amount)}?</h2><p className="mute">{c.name}</p><p className="quote">«{c.explanation}»</p><p><b>Motivo:</b> {c.reason}</p>
      <div className="chips">{bill.items.map(i => <button key={i.concept_key} className={'chip' + (i.concept_key === sel ? ' on' : '')} onClick={() => { setSel(i.concept_key); log(user, 'why_switch_concept', 'recibo', { concepto: i.concept_key }) }}>{i.name}</button>)}</div>
      <button className="btn" onClick={() => { log(user, 'why_close', 'recibo'); setSel(null) }}>Entendido</button></div></div>}</>)
}

function Compare({ user, bill }: P) {
  const ms = useMemo(() => history(bill, user.phone), [])
  const [a, setA] = useState(4); const [b, setB] = useState(5)
  useEffect(() => { log(user, 'compare_open', 'comparar') }, [])
  const A = ms[a], B = ms[b], d = r2(B.total - A.total)
  const sel = (v: number, f: (n: number) => void, l: string) => <label>{l}<select value={v} onChange={e => { f(+e.target.value); log(user, 'compare_change_months', 'comparar') }}>{ms.map((m, i) => <option key={i} value={i}>{m.label}</option>)}</select></label>
  return (<><header><h1>Comparar meses</h1><p>{A.label} vs {B.label} de 2026</p></header><div className="scroll">
    <div className="two">{sel(a, setA, 'Mes anterior')}{sel(b, setB, 'Mes actual')}</div>
    <div className="two"><div className="card"><p className="mute">{A.label}</p><div className="big sm">{fmt(A.total)}</div></div><div className="card"><p className="mute">{B.label}</p><div className="big sm">{fmt(B.total)}</div></div></div>
    <div className={'card diff ' + (d > 0 ? 'up' : 'down')}>Diferencia: {d > 0 ? '+' : ''}{fmt(d)}</div>
    <div className="card">{B.items.map((it, k) => <div className="row t" key={it.concept_key}><span>{it.name} {A.items[k].amount === 0 && it.amount > 0 && <span className="badge new">NUEVO</span>}</span><span>{fmt(A.items[k].amount)} → <b>{fmt(it.amount)}</b></span></div>)}</div>
    <Link className="btn" to={`/por-que?a=${a}&b=${b}`} onClick={() => log(user, 'why_up_open', 'comparar')}>¿Por qué {d >= 0 ? 'subió' : 'bajó'} tu recibo?</Link></div></>)
}

function Why({ user, bill }: P) {
  const [q] = useSearchParams(); const ms = history(bill, user.phone); const A = ms[+(q.get('a') ?? 4)] ?? ms[4], B = ms[+(q.get('b') ?? 5)] ?? ms[5]
  const d = r2(B.total - A.total), max = Math.max(A.total, B.total, 1), H = 200
  const bar = (x: number, m: typeof A) => { let y = H; return m.items.map(i => { const h = (i.amount / max) * H; y -= h; return <rect key={i.concept_key + x} x={x} y={y} width={70} height={h} fill={i.color} /> }) }
  const ch = B.items.map((i, k) => ({ i, k })).filter(({ i, k }) => i.amount !== A.items[k].amount)
  return (<><header><h1>¿Por qué {d >= 0 ? 'subió' : 'bajó'} tu recibo?</h1><p>{fmt(Math.abs(d))} {d >= 0 ? 'más' : 'menos'} que en {A.label}</p></header><div className="scroll">
    <div className="card"><svg viewBox="0 0 260 230" role="img" aria-label={`Barras apiladas de ${A.label} y ${B.label}`}>{bar(30, A)}{bar(160, B)}
      <text x="65" y="222" textAnchor="middle">{A.label.slice(0, 3)}</text><text x="195" y="222" textAnchor="middle">{B.label.slice(0, 3)}</text></svg>
      {B.items.map((i, k) => <div key={i.concept_key} className="row t"><span><i className="dot" style={{ background: i.color }} />{i.name}</span><span>{fmt(i.amount - A.items[k].amount)}</span></div>)}</div>
    {ch.map(({ i }) => <div className="card" key={i.concept_key}><b>{i.name}</b><p>{i.explanation}</p><p className="mute">{i.reason}</p></div>)}</div></>)
}

function Pay({ user, bill, paid, setPaid }: P & { setPaid: (b: boolean) => void }) {
  const nav = useNavigate(); const [m, setM] = useState(''); const [done, setDone] = useState(paid)
  useEffect(() => { log(user, 'pay_start', 'pagar') }, [])
  if (done) return <div className="scroll center"><h1>✅ Pago simulado</h1><p>No se hizo ningún cobro real.</p><button className="btn" onClick={() => nav('/')}>Volver al inicio</button></div>
  return (<><header><h1>Pagar recibo</h1><p>SIMULADO · {fmt(bill.total)}</p></header><div className="scroll">
    {['Tarjeta', 'Yape / Plin', 'Agente'].map(x => <button key={x} className={'card opt' + (m === x ? ' on' : '')} onClick={() => setM(x)}>{x}</button>)}
    <p className="mute">No ingreses datos reales: este prototipo no pide ni guarda datos de pago.</p>
    <button className="btn" disabled={!m} onClick={() => { setPaid(true); setDone(true); log(user, 'pay_done', 'pagar', { metodo: m }) }}>Simular pago</button></div></>)
}

function Profile({ user, out }: { user: User; out: () => void }) {
  return (<><header><h1>Perfil</h1></header><div className="scroll"><div className="card"><p><b>{user.name}</b></p><p className="mute">+51 {user.phone}</p></div>
    <div className="card"><b>Acerca de este prototipo</b><p className="mute">Proyecto académico de Creatividad Empresarial. No es la app oficial de Movistar. Los datos son ilustrativos y se usan solo para la prueba con usuarios.</p></div>
    <Link className="btn ghost danger" to="/cancelar">Cancelar mi plan</Link><Link className="btn ghost" to="/encuesta">Cuestionario final</Link><button className="btn ghost" onClick={out}>Cerrar sesión</button></div></>)
}

const wa = (m: string) => `https://wa.me/51966163513?text=${encodeURIComponent(m)}`
const WAI = <svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3zM8.8 8.4c0 3 2.4 5.4 5.4 5.4l1.4-1.4-2-1-.9.8a4 4 0 0 1-2-2l.8-.9-1-2z" /></svg>
const URG = [
  { k: 'poco', t: 'Poco urgente', d: 'Puedo esperar un rato', min: 15, c: '#3E9A0A' },
  { k: 'medio', t: 'Medio urgente', d: 'Lo necesito pronto', min: 5, c: '#E08A00' },
  { k: 'muy', t: 'Muy urgente', d: 'Lo necesito ahora', min: 1, c: '#D6293E' },
]
const TEL = '+51966163513'
const PHI = <svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>
function Agent({ user, close }: { user: User; close: () => void }) {
  const [u, setU] = useState(''); const [tema, setTema] = useState(''); const [nota, setNota] = useState(''); const [tk, setTk] = useState(0); const [tried, setTried] = useState(false)
  const cur = URG.find(x => x.k === u)
  const body = (n?: number) => `Hola, soy ${user.name}. Necesito ayuda (${cur?.t.toLowerCase()})${tema ? ' sobre: ' + tema.toLowerCase() : ''}.${nota.trim() ? ' ' + nota.trim() : ''}${n ? ' Ticket #' + n : ''} (Prototipo académico)`
  const waMsg = u ? body(tk || undefined) : 'Hola, necesito ayuda con mi recibo (prototipo académico).'
  const send = () => {
    if (!u) { setTried(true); document.getElementById('urg')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
    const n = 1000 + Math.floor(Math.random() * 9000); setTk(n)
    log(user, 'agent_request', 'agente', { urgencia: u, tema, con_nota: nota.trim().length > 0 })
    window.location.href = `sms:${TEL}?&body=${encodeURIComponent(body(n))}`
  }
  const call = <a className="btn call-btn" href={`tel:${TEL}`} onClick={() => log(user, 'agent_call', 'agente', { urgencia: u })}>{PHI}Llamar ahora</a>
  const chat = <a className="btn wa-btn" href={wa(waMsg)} target="_blank" rel="noopener noreferrer" onClick={() => log(user, 'agent_whatsapp', 'agente', { urgencia: u })}>{WAI}Prefiero chatear por WhatsApp</a>
  return (<div className="scrim" onClick={close}><div className="sheet" role="dialog" aria-modal aria-label="Hablar con un agente" onClick={e => e.stopPropagation()}>
    {tk ? <><h2>✅ Solicitud lista</h2><p className="quote">Ticket #{tk} · Urgencia: <b>{cur?.t}</b><br />Se abrió tu app de mensajes con tu solicitud. <b>Presiona «Enviar»</b> para que le llegue al agente.</p>
      <p className="mute">Si no se abrió, usa los botones de abajo.</p>{call}{chat}<button className="btn ghost" onClick={close}>Listo</button></>
    : <><h2>Hablar con un agente</h2><p className="mute">¿Qué tan urgente es?</p>
      <div id="urg" className={'urg' + (tried && !u ? ' bad' : '')}>{URG.map(x => <button key={x.k} aria-pressed={u === x.k} className={'urgb' + (u === x.k ? ' on' : '')} style={{ '--c': x.c } as React.CSSProperties} onClick={() => { setU(x.k); log(user, 'agent_urgency', 'agente', { urgencia: x.k }) }}><i /><span><b>{x.t}</b><small>{x.d}</small></span></button>)}</div>
      {tried && !u && <p className="err" role="alert">Elige qué tan urgente es para continuar.</p>}
      <p className="mute">¿Sobre qué es? (opcional)</p>
      <div className="chips">{['Mi recibo', 'Un cobro', 'Pagos', 'Mi servicio', 'Otro'].map(t => <button key={t} className={'chip' + (tema === t ? ' on' : '')} onClick={() => setTema(t)}>{t}</button>)}</div>
      <input value={nota} maxLength={200} onChange={e => setNota(e.target.value)} placeholder="Cuéntanos tu problema (opcional)" />
      <button className="btn" onClick={send}>Solicitar agente (enviar mensaje)</button>{call}{chat}<button className="btn ghost" onClick={close}>Cancelar</button></>}
  </div></div>)
}

function PlanX({ user, bill }: P) {
  return (<><header><h1>Mi plan</h1></header><div className="scroll"><div className="card"><b>Plan mensual</b><div className="big sm">{fmt(bill.items[0].amount)}</div>
    <ul><li>Datos, minutos y SMS según tu plan (ilustrativo)</li><li>Redes sociales sin consumir datos</li><li>Atención en línea</li></ul></div>
    <Link className="btn ghost danger" to="/cancelar" onClick={() => log(user, 'cancel_open', 'plan')}>Cancelar mi plan</Link></div></>)
}

const MOTIVOS = ['Es muy caro', 'Cobros que no entiendo', 'Mala señal o servicio', 'Me cambio de operador', 'Otro motivo']
function Cancel({ user, bill }: P) {
  const nav = useNavigate(); const [m, setM] = useState(''); const [step, setStep] = useState(0); const [tk] = useState(() => 5000 + Math.floor(Math.random() * 4000))
  useEffect(() => { log(user, 'cancel_open', 'cancelar') }, [])
  if (step === 2) return (<><header><h1>Solicitud registrada</h1></header><div className="scroll"><div className="card"><h3>✅ Cancelación simulada</h3><p>Ticket #{tk}</p><p className="mute">Esto es solo un prototipo: tu plan no se canceló y no se hizo ningún trámite real.</p></div><button className="btn" onClick={() => nav('/')}>Volver al inicio</button></div></>)
  return (<><header><h1>Cancelar mi plan</h1><p>Plan mensual · {fmt(bill.items[0].amount)}</p></header><div className="scroll">
    <div className="warn">Antes de cancelar, ¿quieres que un agente revise tu caso? A veces un cobro se puede explicar o corregir.</div>
    <b>¿Por qué quieres cancelar?</b><div className="chips">{MOTIVOS.map(x => <button key={x} className={'chip' + (m === x ? ' on' : '')} onClick={() => { setM(x); log(user, 'cancel_reason', 'cancelar', { motivo: x }) }}>{x}</button>)}</div>
    <a className="btn wa-btn" href={wa('Hola, estoy pensando en cancelar mi plan y quiero hablar con un agente (prototipo académico).')} target="_blank" rel="noopener noreferrer" onClick={() => log(user, 'cancel_abort', 'cancelar', { motivo: m })}>{WAI}Hablar con un agente primero</a>
    <button className="btn ghost" onClick={() => nav('/recibo')}>Mejor ver por qué me cobran esto</button>
    <button className="btn ghost danger" disabled={!m} onClick={() => setStep(1)}>Continuar con la cancelación</button></div>
    {step === 1 && <div className="scrim" onClick={() => setStep(0)}><div className="sheet" role="dialog" aria-modal onClick={e => e.stopPropagation()}><h2>¿Confirmas la cancelación?</h2><p className="mute">Motivo: {m}. Es una simulación: no se cancelará ningún servicio real.</p>
      <button className="btn ghost danger" onClick={() => { log(user, 'cancel_confirm', 'cancelar', { motivo: m }); setStep(2) }}>Sí, cancelar mi plan</button><button className="btn" onClick={() => setStep(0)}>No, volver</button></div></div>}</>)
}
