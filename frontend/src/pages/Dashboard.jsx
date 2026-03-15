import React, { useState, useEffect, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { parseUnits, formatUnits } from 'viem';
import { useNavigate } from 'react-router-dom';

import { cUsdcAbi, payrollAbi, cUsdcAddress, payrollAddress, deployments } from '../contracts/index.js';
import { useFhevm } from '../utils/useFhevm.js';

const CUSDC_ADDRESS   = cUsdcAddress;
const API_URL         = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const PAYROLL_ADDRESS = payrollAddress;
const CUSDC_ABI       = cUsdcAbi;
const PAYROLL_ABI     = payrollAbi;

const shortenAddr = (a) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '';
const shortenTx   = (h) => h ? `${h.slice(0, 8)}…${h.slice(-6)}` : '';
const fmt6 = (raw) =>
  raw != null
    ? Number(formatUnits(BigInt(raw), 6)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '—';

// ── Avatar initials ────────────────────────────────────────────────────────
const AVATAR_COLORS = [
  ['#e0e7ff','#4338ca'],['#fce7f3','#be185d'],['#d1fae5','#065f46'],
  ['#fef3c7','#b45309'],['#ede9fe','#7c3aed'],['#fee2e2','#b91c1c'],
  ['#cffafe','#0e7490'],['#f0fdf4','#166534'],
];
const getAvatarColors = (str) => {
  let h = 0;
  for (let i = 0; i < (str||'').length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
};
const Avatar = ({ name, address: addr, size = 36 }) => {
  const label = name || addr || '?';
  const initials = label.startsWith('0x')
    ? label.slice(2, 4).toUpperCase()
    : label.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const [bg, fg] = getAvatarColors(label);
  return (
    <div style={{ width: size, height: size, background: bg, color: fg, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.35, fontWeight: 700, flexShrink: 0, letterSpacing: '-0.02em' }}>
      {initials}
    </div>
  );
};

// ── Status badge ───────────────────────────────────────────────────────────
const StatusBadge = ({ status }) => {
  const styles = {
    Sent:     'background:#ecfdf5;color:#059669;border:1px solid #a7f3d0',
    Failed:   'background:#fef2f2;color:#dc2626;border:1px solid #fecaca',
    Received: 'background:#eff6ff;color:#2563eb;border:1px solid #bfdbfe',
    Queued:   'background:#fffbeb;color:#d97706;border:1px solid #fde68a',
  };
  const s = styles[status] || styles.Queued;
  return (
    <span style={{ ...Object.fromEntries(s.split(';').map(p => { const [k,v]=p.split(':'); return [k?.trim().replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),v?.trim()]; }).filter(([k])=>k)), padding:'3px 10px', borderRadius: 20, fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
      {status}
    </span>
  );
};

// ── Main Dashboard ─────────────────────────────────────────────────────────
const Dashboard = () => {
  const navigate = useNavigate();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const { decryptMyBalance, isFheReady } = useFhevm();

  // ── Fund payroll state
  const [isFundModalOpen, setIsFundModalOpen] = useState(false);
  const [fundAmount, setFundAmount] = useState('');
  const [fundStep, setFundStep] = useState('idle');
  const [fundErr, setFundErr] = useState('');
  const [fundTx, setFundTx] = useState('');

  // ── On-chain state
  const [cUsdcSupply, setCUsdcSupply] = useState(null);
  const [treasuryBalance, setTreasuryBalance] = useState(null);
  const [encBalHandle, setEncBalHandle] = useState(null);
  const [decryptedBal, setDecryptedBal] = useState(null);
  const [loadingBal, setLoadingBal] = useState(false);
  const [decryptingBal, setDecryptingBal] = useState(false);

  // ── Activity
  const [payments, setPayments] = useState([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [activityTab, setActivityTab] = useState('sent');
  const [receivedTxs, setReceivedTxs] = useState([]);
  const [loadingReceived, setLoadingReceived] = useState(false);

  // ── Load payments
  useEffect(() => {
    if (!address) { setPayments([]); return; }
    setLoadingPayments(true);
    fetch(`${API_URL}/api/payments/${address.toLowerCase()}`)
      .then(r => r.json()).then(d => setPayments(Array.isArray(d) ? d : []))
      .catch(e => console.error(e)).finally(() => setLoadingPayments(false));
  }, [address]);

  // ── On-chain fetch
  const fetchOnChainData = useCallback(async () => {
    if (!address || !publicClient) return;
    setLoadingBal(true);
    try {
      const [supply, handle, treasury] = await Promise.all([
        publicClient.readContract({ address: CUSDC_ADDRESS, abi: CUSDC_ABI, functionName: 'totalSupply', args: [] }),
        publicClient.readContract({ address: CUSDC_ADDRESS, abi: CUSDC_ABI, functionName: 'encBalanceOf', args: [address] }),
        publicClient.readContract({ address: PAYROLL_ADDRESS, abi: PAYROLL_ABI, functionName: 'treasuryBalance', args: [] }),
      ]);
      setCUsdcSupply(supply);
      setEncBalHandle(handle);
      setTreasuryBalance(treasury);
    } catch (e) { console.error('fetchOnChainData:', e); }
    finally { setLoadingBal(false); }
  }, [address, publicClient]);

  const handleDecryptBalance = useCallback(async () => {
    if (!decryptMyBalance || !isFheReady) return;
    setDecryptingBal(true);
    try {
      const val = await decryptMyBalance();
      if (val !== null) setDecryptedBal(val);
    } catch (e) { console.error(e); }
    finally { setDecryptingBal(false); }
  }, [decryptMyBalance, isFheReady]);

  useEffect(() => { fetchOnChainData(); }, [fetchOnChainData]);

  // ── Received txs
  const fetchReceivedTxs = useCallback(async () => {
    if (!address) return;
    setLoadingReceived(true);
    try {
      const res = await fetch(`${API_URL}/api/received/${address.toLowerCase()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setReceivedTxs(Array.isArray(data) ? data : []);
    } catch (e) { console.error('fetchReceivedTxs:', e.message); }
    finally { setLoadingReceived(false); }
  }, [address]);

  useEffect(() => { fetchReceivedTxs(); }, [fetchReceivedTxs]);

  // ── Fund payroll handler
  const handleFundPayroll = async (e) => {
    e.preventDefault();
    if (!walletClient || !publicClient || !fundAmount) return;
    const parsed = parseUnits(fundAmount, 6);
    setFundErr(''); setFundTx('');
    try {
      setFundStep('funding');
      const fundHash = await walletClient.writeContract({
        address: PAYROLL_ADDRESS, abi: PAYROLL_ABI,
        functionName: 'fundPayroll', args: [parsed], gas: 500_000n,
      });
      await publicClient.waitForTransactionReceipt({ hash: fundHash });
      setFundTx(fundHash); setFundStep('done');
      setDecryptedBal(null);
      await fetchOnChainData();
    } catch (err) {
      setFundErr(err?.shortMessage || err?.message || 'Transaction failed');
      setFundStep('error');
    }
  };
  const resetFund = () => { setFundStep('idle'); setFundErr(''); setFundTx(''); };
  const closeFundModal = () => { setIsFundModalOpen(false); resetFund(); setFundAmount(''); };

  // ── Render
  return (
    <div style={{ minHeight: '100vh', background: '#f7f8fc', paddingTop: 88, paddingBottom: 48, fontFamily: "'DM Sans', 'Outfit', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800&family=DM+Mono:wght@400;500&display=swap');
        .dash-card { background:#fff; border-radius:20px; border:1px solid #e8eaf0; box-shadow:0 1px 4px rgba(0,0,0,0.04); transition:box-shadow 0.2s,transform 0.2s; }
        .dash-card:hover { box-shadow:0 8px 32px rgba(0,0,0,0.08); }
        .card-clickable { cursor:pointer; }
        .card-clickable:hover { transform:translateY(-2px); }
        .tab-active { background:#fff; color:#1e293b; box-shadow:0 1px 4px rgba(0,0,0,0.08); }
        .tab-inactive { color:#94a3b8; }
        .tab-inactive:hover { color:#475569; }
        .row-hover:hover { background:#f8faff; }
        @media (max-width: 900px) {
          .dash-cards-grid { grid-template-columns: 1fr !important; }
          .dash-container { padding: 0 16px !important; }
          .dash-table-header { flex-direction: column !important; gap: 12px !important; align-items: flex-start !important; }
          .dash-table-tabs-row { flex-direction: column !important; align-items: flex-start !important; gap: 10px !important; }
          .dash-table-actions { width: 100%; justify-content: space-between !important; }
          .dash-table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
          .dash-title-row { flex-direction: column !important; gap: 8px !important; }
        }
        @media (max-width: 640px) {
          .dash-cards-grid { grid-template-columns: 1fr !important; gap: 14px !important; }
        }
      `}</style>

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '0 20px' }} className="dash-container">

        {/* ── Page title ─────────────────────────────────────────────────────── */}
        <div style={{ marginBottom: 32 }}>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em', margin: 0 }}>
            Manage Payments
          </h1>
          <p style={{ color: '#94a3b8', fontSize: 14, marginTop: 4 }}>
            Confidential payroll powered by Zama FHE
          </p>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            CARDS
        ══════════════════════════════════════════════════════════════════ */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20, marginBottom: 32 }} className="dash-cards-grid">

          {/* Card 1 — Make a Payment (navigates to /payments) */}
          <div className="dash-card card-clickable" onClick={() => navigate('/payments')}
            style={{ padding: 28, position: 'relative', overflow: 'hidden', background: 'linear-gradient(135deg,#1e1b4b 0%,#312e81 60%,#4338ca 100%)' }}>
            {/* Decorative circles */}
            <div style={{ position:'absolute', right:-20, top:-20, width:100, height:100, borderRadius:'50%', background:'rgba(255,255,255,0.06)' }} />
            <div style={{ position:'absolute', right:20, bottom:-30, width:140, height:140, borderRadius:'50%', background:'rgba(255,255,255,0.04)' }} />
            <div style={{ position:'relative' }}>
              <div style={{ width:44, height:44, borderRadius:12, background:'rgba(255,255,255,0.15)', backdropFilter:'blur(4px)', display:'flex', alignItems:'center', justifyContent:'center', marginBottom:16 }}>
                <svg width="22" height="22" fill="none" stroke="#fff" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"/>
                </svg>
              </div>
              <p style={{ color:'rgba(255,255,255,0.6)', fontSize:12, fontWeight:600, marginBottom:8, letterSpacing:'0.04em', textTransform:'uppercase' }}>Payroll</p>
              <h2 style={{ color:'#fff', fontSize:22, fontWeight:800, margin:'0 0 6px', letterSpacing:'-0.02em' }}>Make a Payment</h2>
              <p style={{ color:'rgba(255,255,255,0.55)', fontSize:13, lineHeight:1.5, margin:'0 0 20px' }}>
                Single transfers or batch payroll runs — all encrypted end-to-end.
              </p>
              <div style={{ display:'inline-flex', alignItems:'center', gap:8, background:'rgba(255,255,255,0.12)', border:'1px solid rgba(255,255,255,0.2)', borderRadius:20, padding:'8px 16px' }}>
                <span style={{ color:'#fff', fontSize:13, fontWeight:700 }}>Start paying</span>
                <svg width="14" height="14" fill="none" stroke="#fff" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7"/>
                </svg>
              </div>
            </div>
          </div>

          {/* Card 2 — Wallet cUSDC Balance */}
          <div className="dash-card" style={{ padding: 28, position:'relative', overflow:'hidden' }}>
            <div style={{ position:'absolute', right:-10, top:-10, width:80, height:80, borderRadius:'50%', background:'#eff6ff', opacity:0.8 }} />
            <div style={{ position:'relative' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
                <div style={{ width:44, height:44, borderRadius:12, background:'#eff6ff', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <svg width="22" height="22" fill="none" stroke="#2563eb" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/>
                  </svg>
                </div>
                {isConnected && isFheReady && (
                  <button onClick={decryptedBal !== null ? () => setDecryptedBal(null) : handleDecryptBalance}
                    disabled={decryptingBal}
                    style={{ display:'flex', alignItems:'center', gap:5, fontSize:11, fontWeight:700, color:'#2563eb', background:'#eff6ff', border:'1px solid #bfdbfe', borderRadius:20, padding:'4px 12px', cursor:'pointer', opacity: decryptingBal ? 0.6 : 1 }}>
                    {decryptingBal ? (
                      <><svg style={{animation:'spin 1s linear infinite'}} width="10" height="10" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="#2563eb" strokeWidth="4" opacity="0.25"/><path d="M4 12a8 8 0 018-8" stroke="#2563eb" strokeWidth="4" strokeLinecap="round"/></svg>…</>
                    ) : decryptedBal !== null ? '🙈 Hide' : '👁 Reveal'}
                  </button>
                )}
              </div>
              <p style={{ color:'#94a3b8', fontSize:12, fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:8 }}>Wallet Balance</p>
              {!isConnected ? (
                <p style={{ color:'#cbd5e1', fontSize:14 }}>Connect wallet</p>
              ) : loadingBal ? (
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:16, height:16, border:'2px solid #2563eb', borderTopColor:'transparent', borderRadius:'50%', animation:'spin 1s linear infinite' }} />
                  <span style={{ color:'#94a3b8', fontSize:14 }}>Loading…</span>
                </div>
              ) : (
                <>
                  <div style={{ display:'flex', alignItems:'baseline', gap:6, marginBottom:4 }}>
                    {decryptingBal ? (
                      <span style={{ fontSize:28, fontWeight:800, color:'#94a3b8', fontFamily:'DM Mono, monospace' }}>Decrypting…</span>
                    ) : (
                      <span style={{ fontSize:32, fontWeight:800, color: decryptedBal !== null ? '#0f172a' : '#0f172a', fontFamily:'DM Mono, monospace', letterSpacing:'-0.03em' }}>
                        {decryptedBal !== null ? decryptedBal : '••••••'}
                      </span>
                    )}
                    <span style={{ fontSize:14, fontWeight:700, color:'#2563eb' }}>cUSDC</span>
                  </div>
                  <p style={{ color:'#cbd5e1', fontSize:11, fontFamily:'DM Mono, monospace' }}>
                    {encBalHandle ? `Handle: 0x${BigInt(encBalHandle).toString(16).slice(0,10)}…` : 'Encrypted on-chain'}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Card 3 — Treasury Balance */}
          <div className="dash-card" style={{ padding: 28, position:'relative', overflow:'hidden' }}>
            <div style={{ position:'absolute', right:-10, top:-10, width:80, height:80, borderRadius:'50%', background:'#ecfdf5', opacity:0.8 }} />
            <div style={{ position:'relative' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
                <div style={{ width:44, height:44, borderRadius:12, background:'#ecfdf5', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <svg width="22" height="22" fill="none" stroke="#059669" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                  </svg>
                </div>
                {isConnected && (
                  <button onClick={() => setIsFundModalOpen(true)}
                    style={{ fontSize:11, fontWeight:700, color:'#059669', background:'#ecfdf5', border:'1px solid #a7f3d0', borderRadius:20, padding:'4px 12px', cursor:'pointer' }}>
                    + Fund
                  </button>
                )}
              </div>
              <p style={{ color:'#94a3b8', fontSize:12, fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:8 }}>Spendable Treasury</p>
              {!isConnected ? (
                <p style={{ color:'#cbd5e1', fontSize:14 }}>Connect wallet</p>
              ) : loadingBal ? (
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:16, height:16, border:'2px solid #059669', borderTopColor:'transparent', borderRadius:'50%', animation:'spin 1s linear infinite' }} />
                  <span style={{ color:'#94a3b8', fontSize:14 }}>Loading…</span>
                </div>
              ) : (
                <>
                  <div style={{ display:'flex', alignItems:'baseline', gap:6, marginBottom:4 }}>
                    <span style={{ fontSize:32, fontWeight:800, color: treasuryBalance !== null && BigInt(treasuryBalance) === 0n ? '#f87171' : '#0f172a', fontFamily:'DM Mono, monospace', letterSpacing:'-0.03em' }}>
                      {treasuryBalance !== null ? fmt6(treasuryBalance) : '—'}
                    </span>
                    <span style={{ fontSize:14, fontWeight:700, color:'#059669' }}>cUSDC</span>
                  </div>
                  {treasuryBalance !== null && BigInt(treasuryBalance) === 0n && (
                    <p style={{ fontSize:11, color:'#f87171', fontWeight:600, marginBottom:4 }}>⚠ Treasury is empty</p>
                  )}
                  <p style={{ color:'#cbd5e1', fontSize:11 }}>
                    Protocol TVL:{' '}
                    <span style={{ fontFamily:'DM Mono, monospace', fontWeight:700, color:'#94a3b8' }}>
                      {cUsdcSupply != null ? `${fmt6(cUsdcSupply)} USDC` : '—'}
                    </span>
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            ACTIVITY TABLE
        ══════════════════════════════════════════════════════════════════ */}
        <div className="dash-card" style={{ overflow:'hidden' }}>
          {/* Table header */}
          <div style={{ padding:'20px 24px', borderBottom:'1px solid #f1f5f9', display:'flex', alignItems:'center', justifyContent:'space-between', background:'#fafbff', flexWrap:'wrap', gap:12 }} className="dash-table-header">
            <div style={{ display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>
              <h3 style={{ fontSize:16, fontWeight:800, color:'#0f172a', margin:0 }}>Payment History</h3>
              {/* Tabs */}
              <div style={{ display:'flex', background:'#f1f5f9', borderRadius:10, padding:3, gap:2 }}>
                {['sent','received'].map(t => (
                  <button key={t} onClick={() => setActivityTab(t)}
                    className={activityTab === t ? 'tab-active' : 'tab-inactive'}
                    style={{ padding:'5px 14px', borderRadius:8, fontSize:12, fontWeight:700, border:'none', cursor:'pointer', background: activityTab===t ? '#fff' : 'transparent', transition:'all 0.15s', boxShadow: activityTab===t ? '0 1px 4px rgba(0,0,0,0.08)' : 'none' }}>
                    {t === 'sent'
                      ? `📤 Sent${payments.length > 0 ? ` (${payments.length})` : ''}`
                      : `📥 Received${receivedTxs.length > 0 ? ` (${receivedTxs.length})` : ''}`}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:12 }}>
              {activityTab === 'sent' && payments.length > 0 && (
                <button onClick={async () => {
                  setPayments([]);
                  try { await fetch(`${API_URL}/api/payments/${address.toLowerCase()}`, { method:'DELETE' }); } catch {}
                }} style={{ fontSize:11, fontWeight:700, color:'#94a3b8', background:'none', border:'none', cursor:'pointer' }}
                  onMouseEnter={e=>e.target.style.color='#ef4444'} onMouseLeave={e=>e.target.style.color='#94a3b8'}>
                  Clear
                </button>
              )}
              {activityTab === 'received' && (
                <button onClick={fetchReceivedTxs} disabled={loadingReceived}
                  style={{ fontSize:11, fontWeight:700, color:'#94a3b8', background:'none', border:'none', cursor:'pointer', opacity: loadingReceived ? 0.5 : 1 }}>
                  {loadingReceived ? '⟳ Loading…' : '↻ Refresh'}
                </button>
              )}
              <button onClick={() => navigate('/payments')}
                style={{ display:'flex', alignItems:'center', gap:6, fontSize:13, fontWeight:700, color:'#fff', background:'#4338ca', border:'none', borderRadius:20, padding:'8px 18px', cursor:'pointer', boxShadow:'0 2px 8px rgba(67,56,202,0.3)' }}>
                <svg width="14" height="14" fill="none" stroke="#fff" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4"/>
                </svg>
                New Payment
              </button>
            </div>
          </div>

          {/* ── SENT TAB ──────────────────────────────────────────────────────── */}
          {activityTab === 'sent' && (
            <div className="dash-table-scroll"><table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead>
                <tr style={{ background:'#fafbff' }}>
                  {['Recipient', 'Date', 'Type', 'Status', 'Transaction', 'Amount'].map((h, i) => (
                    <th key={h} style={{ padding:'10px 24px', fontSize:10, fontWeight:800, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'0.08em', textAlign: i===5 ? 'right' : 'left', borderBottom:'1px solid #f1f5f9' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loadingPayments ? (
                  <tr><td colSpan="6" style={{ padding:'48px 24px', textAlign:'center', color:'#94a3b8', fontSize:14 }}>Loading…</td></tr>
                ) : payments.length === 0 ? (
                  <tr><td colSpan="6" style={{ padding:'64px 24px', textAlign:'center' }}>
                    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:8 }}>
                      <div style={{ width:48, height:48, borderRadius:'50%', background:'#f1f5f9', display:'flex', alignItems:'center', justifyContent:'center' }}>
                        <svg width="22" height="22" fill="none" stroke="#cbd5e1" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414A1 1 0 0119 8.414V19a2 2 0 01-2 2z"/>
                        </svg>
                      </div>
                      <p style={{ color:'#94a3b8', fontSize:13, fontWeight:600, margin:0 }}>No sent payments yet</p>
                      <p style={{ color:'#cbd5e1', fontSize:12, margin:0 }}>Use the New Payment button to get started</p>
                    </div>
                  </td></tr>
                ) : payments.map((p) => (
                  <tr key={p.id} className="row-hover" style={{ borderBottom:'1px solid #f8fafc', transition:'background 0.1s' }}>
                    <td style={{ padding:'14px 24px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <Avatar name={p.name} address={p.recipient} size={36} />
                        <div>
                          <p style={{ fontSize:13, fontWeight:700, color:'#0f172a', margin:0 }}>{p.name || 'Unnamed'}</p>
                          <p style={{ fontSize:11, fontFamily:'DM Mono, monospace', color:'#94a3b8', margin:0 }}>
                            {p.recipient ? shortenAddr(p.recipient) : `${p.count} employees`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding:'14px 24px', fontSize:12, color:'#64748b' }}>{p.date}</td>
                    <td style={{ padding:'14px 24px' }}>
                      <span style={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'0.05em', color: p.type==='Batch' ? '#7c3aed' : '#2563eb', background: p.type==='Batch' ? '#ede9fe' : '#eff6ff', border: `1px solid ${p.type==='Batch'?'#ddd6fe':'#bfdbfe'}`, borderRadius:6, padding:'3px 8px' }}>
                        {p.type}
                      </span>
                    </td>
                    <td style={{ padding:'14px 24px' }}><StatusBadge status={p.status} /></td>
                    <td style={{ padding:'14px 24px' }}>
                      {p.txHash ? (
                        <a href={`https://sepolia.etherscan.io/tx/${p.txHash}`} target="_blank" rel="noopener noreferrer"
                          style={{ fontSize:11, fontFamily:'DM Mono, monospace', color:'#4338ca', textDecoration:'underline', textUnderlineOffset:2 }}>
                          {shortenTx(p.txHash)} ↗
                        </a>
                      ) : '—'}
                    </td>
                    <td style={{ padding:'14px 24px', textAlign:'right' }}>
                      <span style={{ fontSize:13, fontWeight:700, color:'#0f172a', fontFamily:'DM Mono, monospace' }}>🔒 cUSDC</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}

          {/* ── RECEIVED TAB ──────────────────────────────────────────────────── */}
          {activityTab === 'received' && (
            <div className="dash-table-scroll"><table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead>
                <tr style={{ background:'#fafbff' }}>
                  {['From', 'Date', 'Status', 'Transaction', 'Amount'].map((h, i) => (
                    <th key={h} style={{ padding:'10px 24px', fontSize:10, fontWeight:800, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'0.08em', textAlign: i===4 ? 'right' : 'left', borderBottom:'1px solid #f1f5f9' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loadingReceived ? (
                  <tr><td colSpan="5" style={{ padding:'48px 24px', textAlign:'center', color:'#94a3b8', fontSize:14 }}>
                    <div style={{ display:'inline-flex', alignItems:'center', gap:8 }}>
                      <div style={{ width:14, height:14, border:'2px solid #4338ca', borderTopColor:'transparent', borderRadius:'50%', animation:'spin 1s linear infinite' }} />
                      Loading on-chain history…
                    </div>
                  </td></tr>
                ) : receivedTxs.length === 0 ? (
                  <tr><td colSpan="5" style={{ padding:'64px 24px', textAlign:'center' }}>
                    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:8 }}>
                      <div style={{ width:48, height:48, borderRadius:'50%', background:'#f1f5f9', display:'flex', alignItems:'center', justifyContent:'center' }}>
                        <svg width="22" height="22" fill="none" stroke="#cbd5e1" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M19 14l-7 7m0 0l-7-7m7 7V3"/>
                        </svg>
                      </div>
                      <p style={{ color:'#94a3b8', fontSize:13, fontWeight:600, margin:0 }}>No received payments found</p>
                      <p style={{ color:'#cbd5e1', fontSize:12, margin:0 }}>Hit ↻ Refresh to sync from chain</p>
                    </div>
                  </td></tr>
                ) : receivedTxs.map((r) => (
                  <tr key={r.id} className="row-hover" style={{ borderBottom:'1px solid #f8fafc', transition:'background 0.1s' }}>
                    <td style={{ padding:'14px 24px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <Avatar name="Payroll" address={PAYROLL_ADDRESS} size={36} />
                        <div>
                          <p style={{ fontSize:13, fontWeight:700, color:'#0f172a', margin:0 }}>Payroll Contract</p>
                          <p style={{ fontSize:11, fontFamily:'DM Mono, monospace', color:'#94a3b8', margin:0 }}>
                            {shortenAddr(PAYROLL_ADDRESS)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding:'14px 24px', fontSize:12, color:'#64748b' }}>{r.date}</td>
                    <td style={{ padding:'14px 24px' }}><StatusBadge status="Received" /></td>
                    <td style={{ padding:'14px 24px' }}>
                      <a href={`https://sepolia.etherscan.io/tx/${r.txHash}`} target="_blank" rel="noopener noreferrer"
                        style={{ fontSize:11, fontFamily:'DM Mono, monospace', color:'#4338ca', textDecoration:'underline', textUnderlineOffset:2 }}>
                        {shortenTx(r.txHash)} ↗
                      </a>
                    </td>
                    <td style={{ padding:'14px 24px', textAlign:'right' }}>
                      <span style={{ fontSize:13, fontWeight:700, color:'#0f172a', fontFamily:'DM Mono, monospace' }}>🔒 cUSDC</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>

      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          FUND PAYROLL MODAL
      ═══════════════════════════════════════════════════════════════════════ */}
      {isFundModalOpen && (
        <div style={{ position:'fixed', inset:0, zIndex:200, display:'flex', alignItems:'center', justifyContent:'center', padding:24 }}>
          <div style={{ position:'absolute', inset:0, background:'rgba(15,23,42,0.5)', backdropFilter:'blur(6px)' }} onClick={closeFundModal} />
          <div style={{ position:'relative', background:'#fff', borderRadius:24, padding:40, width:'100%', maxWidth:480, maxHeight:'90vh', overflowY:'auto', boxShadow:'0 24px 64px rgba(0,0,0,0.15)' }}>
            <button onClick={closeFundModal}
              style={{ position:'absolute', top:20, right:20, width:32, height:32, borderRadius:'50%', border:'1px solid #e2e8f0', background:'#f8fafc', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer' }}>
              <svg width="14" height="14" fill="none" stroke="#64748b" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>

            <div style={{ width:44, height:44, borderRadius:12, background:'#ecfdf5', display:'flex', alignItems:'center', justifyContent:'center', marginBottom:16 }}>
              <svg width="22" height="22" fill="none" stroke="#059669" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
              </svg>
            </div>
            <h2 style={{ fontSize:22, fontWeight:800, color:'#0f172a', margin:'0 0 6px', letterSpacing:'-0.02em' }}>Fund Payroll Treasury</h2>
            <p style={{ color:'#94a3b8', fontSize:13, lineHeight:1.6, margin:'0 0 28px' }}>
              Transfer cUSDC from your wallet into the payroll contract. Make sure you have wrapped USDC on the Privacy Bridge page first.
            </p>

            {fundStep === 'done' ? (
              <div style={{ textAlign:'center', padding:'24px 0' }}>
                <div style={{ width:64, height:64, borderRadius:'50%', background:'#ecfdf5', display:'flex', alignItems:'center', justifyContent:'center', margin:'0 auto 16px' }}>
                  <svg width="28" height="28" fill="none" stroke="#059669" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7"/>
                  </svg>
                </div>
                <p style={{ fontWeight:800, color:'#059669', fontSize:16, marginBottom:12 }}>Treasury funded!</p>
                {fundTx && (
                  <a href={`https://sepolia.etherscan.io/tx/${fundTx}`} target="_blank" rel="noopener noreferrer"
                    style={{ fontSize:11, fontFamily:'DM Mono, monospace', color:'#4338ca', display:'block', marginBottom:20, textDecoration:'underline' }}>
                    {shortenTx(fundTx)} ↗
                  </a>
                )}
                <button onClick={closeFundModal}
                  style={{ fontSize:13, fontWeight:700, color:'#64748b', background:'none', border:'1px solid #e2e8f0', borderRadius:12, padding:'8px 20px', cursor:'pointer' }}>
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleFundPayroll}>
                <div style={{ marginBottom:16 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
                    <label style={{ fontSize:11, fontWeight:800, color:'#94a3b8', textTransform:'uppercase', letterSpacing:'0.06em' }}>Amount (cUSDC)</label>
                    {decryptedBal !== null && (
                      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                        <span style={{ fontSize:11, color:'#94a3b8' }}>
                          Balance: <strong style={{ color:'#0f172a' }}>{decryptedBal}</strong>
                        </span>
                        <button type="button" onClick={() => setFundAmount(decryptedBal)}
                          style={{ fontSize:10, fontWeight:700, color:'#2563eb', background:'#eff6ff', border:'1px solid #bfdbfe', borderRadius:8, padding:'2px 8px', cursor:'pointer' }}>
                          Max
                        </button>
                      </div>
                    )}
                  </div>
                  <input required type="number" placeholder="0.00" min="0" step="0.000001"
                    disabled={fundStep === 'funding'}
                    value={fundAmount} onChange={e => setFundAmount(e.target.value)}
                    style={{ width:'100%', padding:'14px 18px', borderRadius:14, background:'#f8fafc', border:'1.5px solid #e2e8f0', fontSize:18, fontWeight:800, fontFamily:'DM Mono, monospace', color:'#0f172a', outline:'none', boxSizing:'border-box', opacity: fundStep==='funding' ? 0.5 : 1 }}
                    onFocus={e=>e.target.style.borderColor='#059669'} onBlur={e=>e.target.style.borderColor='#e2e8f0'}
                  />
                </div>

                <div style={{ background:'#ecfdf5', border:'1px solid #a7f3d0', borderRadius:12, padding:'12px 16px', fontSize:12, color:'#065f46', marginBottom:16 }}>
                  🔒 Single transaction — encrypted cUSDC moves directly from your wallet into the treasury.
                </div>

                {fundStep === 'funding' && (
                  <div style={{ marginBottom:16 }}>
                    <div style={{ height:4, background:'#e2e8f0', borderRadius:4, overflow:'hidden', marginBottom:8 }}>
                      <div style={{ height:'100%', width:'75%', background:'#059669', borderRadius:4, animation:'pulse 1.5s ease-in-out infinite' }} />
                    </div>
                    <p style={{ fontSize:12, color:'#059669', textAlign:'center', fontWeight:600 }}>Funding treasury…</p>
                  </div>
                )}

                {fundStep === 'error' && (
                  <div style={{ background:'#fef2f2', border:'1px solid #fecaca', borderRadius:12, padding:'12px 16px', fontSize:12, color:'#dc2626', marginBottom:16 }}>
                    <strong>Failed:</strong> {fundErr}
                  </div>
                )}

                <button type="submit" disabled={fundStep === 'funding' || !fundAmount}
                  style={{ width:'100%', padding:'16px', borderRadius:14, background: fundStep==='funding'||!fundAmount ? '#e2e8f0' : '#059669', color: fundStep==='funding'||!fundAmount ? '#94a3b8' : '#fff', fontSize:15, fontWeight:800, border:'none', cursor: fundStep==='funding'||!fundAmount ? 'not-allowed' : 'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:8, boxShadow: fundStep==='funding'||!fundAmount ? 'none' : '0 4px 16px rgba(5,150,105,0.3)' }}>
                  {fundStep === 'funding' ? 'Funding…' : 'Fund Treasury'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
      `}</style>
    </div>
  );
};

export default Dashboard;