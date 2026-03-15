import React, { useState, useEffect, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { parseUnits, formatUnits } from 'viem';
import { useNavigate } from 'react-router-dom';

import { cUsdcAbi, payrollAbi, cUsdcAddress, payrollAddress } from '../contracts/index.js';
import { useFhevm } from '../utils/useFhevm.js';

const PAYROLL_ADDRESS = payrollAddress;
const CUSDC_ADDRESS   = cUsdcAddress;
const PAYROLL_ABI     = payrollAbi;
const CUSDC_ABI       = cUsdcAbi;
const API_URL         = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const REQUIRED_COLS   = ['address', 'amount'];

const fmt6 = (raw) =>
  raw != null
    ? Number(formatUnits(BigInt(raw), 6)).toLocaleString('en-US', {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      })
    : '—';

const shortenAddr = (a) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '';
const shortenTx   = (h) => h ? `${h.slice(0, 8)}…${h.slice(-6)}` : '';

// ── Step indicator ────────────────────────────────────────────────────────────
const StepDot = ({ active, done, label }) => (
  <div className="flex flex-col items-center gap-1.5">
    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all duration-300 ${
      done  ? 'bg-emerald-500 border-emerald-500 text-white' :
      active ? 'bg-indigo-600 border-indigo-600 text-white scale-110 shadow-lg shadow-indigo-200' :
               'bg-white border-slate-200 text-slate-400'
    }`}>
      {done ? '✓' : active ? <span className="w-2 h-2 bg-white rounded-full animate-pulse" /> : ''}
    </div>
    <span className={`text-[10px] font-bold uppercase tracking-wider ${active ? 'text-indigo-600' : done ? 'text-emerald-600' : 'text-slate-400'}`}>
      {label}
    </span>
  </div>
);

const StepLine = ({ done }) => (
  <div className="flex-1 h-0.5 mt-4 mx-1 rounded-full transition-all duration-500" style={{ background: done ? '#10b981' : '#e2e8f0' }} />
);

// ── Main Component ────────────────────────────────────────────────────────────
const Payments = () => {
  const navigate = useNavigate();
  const { address, isConnected } = useAccount();
  const publicClient             = usePublicClient();
  const { data: walletClient }   = useWalletClient();
  const { encryptAmount, isFheReady } = useFhevm();
  const fileInputRef = useRef(null);

  // ── Mode ──────────────────────────────────────────────────────────────────
  const [mode, setMode] = useState(null); // null | 'single' | 'batch'

  // ── Treasury ──────────────────────────────────────────────────────────────
  const [treasuryBalance, setTreasuryBalance] = useState(null);
  const [loadingTreasury, setLoadingTreasury] = useState(false);

  const fetchTreasury = useCallback(async () => {
    if (!publicClient) return;
    setLoadingTreasury(true);
    try {
      const bal = await publicClient.readContract({
        address: PAYROLL_ADDRESS, abi: PAYROLL_ABI,
        functionName: 'treasuryBalance', args: [],
      });
      setTreasuryBalance(bal);
    } catch (e) { console.error('fetchTreasury:', e); }
    finally { setLoadingTreasury(false); }
  }, [publicClient]);

  useEffect(() => { fetchTreasury(); }, [fetchTreasury]);

  // ── Single payment state ──────────────────────────────────────────────────
  const [singlePay,  setSinglePay]  = useState({ name: '', address: '', amount: '' });
  const [singleStep, setSingleStep] = useState('idle'); // idle|encrypting|registering|sending|done|error
  const [singleErr,  setSingleErr]  = useState('');
  const [singleTx,   setSingleTx]   = useState('');

  const isSingleSending = ['encrypting','registering','sending'].includes(singleStep);

  const singleStepIndex = { idle: 0, encrypting: 1, registering: 2, sending: 3, done: 4, error: 0 }[singleStep] ?? 0;

  const handleCreateSingle = async (e) => {
    e.preventDefault();
    if (!walletClient || !publicClient) return;
    setSingleErr('');
    setSingleTx('');
    try {
      setSingleStep('encrypting');
      const { handle: encHandle, inputProof } = await encryptAmount(PAYROLL_ADDRESS, singlePay.amount);

      setSingleStep('registering');
      const addHash = await walletClient.writeContract({
        address: PAYROLL_ADDRESS, abi: PAYROLL_ABI,
        functionName: 'addEmployee',
        args: [singlePay.address, encHandle, inputProof, BigInt(parseUnits(singlePay.amount || '0', 6))],
        gas: 3_000_000n,
      });
      await publicClient.waitForTransactionReceipt({ hash: addHash });

      setSingleStep('sending');
      const payHash = await walletClient.writeContract({
        address: PAYROLL_ADDRESS, abi: PAYROLL_ABI,
        functionName: 'payEmployee',
        args: [singlePay.address],
        gas: 1_000_000n,
      });
      await publicClient.waitForTransactionReceipt({ hash: payHash });

      setSingleTx(payHash);
      setSingleStep('done');
      await fetchTreasury();

      // Save to backend
      try {
        await fetch(`${API_URL}/api/payments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            wallet: address, id: String(Date.now()),
            name: singlePay.name, type: 'Single', amount: singlePay.amount,
            recipient: singlePay.address, status: 'Sent', txHash: payHash,
            date: new Date().toLocaleDateString(),
          }),
        });
      } catch {}
    } catch (err) {
      setSingleErr(err?.shortMessage || err?.message || 'Transaction failed');
      setSingleStep('error');
    }
  };

  const resetSingle = () => {
    setSingleStep('idle'); setSingleErr(''); setSingleTx('');
    setSinglePay({ name: '', address: '', amount: '' });
  };

  // ── Batch state ───────────────────────────────────────────────────────────
  const [batchName,     setBatchName]     = useState('');
  const [batchRows,     setBatchRows]     = useState([]);
  const [batchStep,     setBatchStep]     = useState('idle');
  const [batchProgress, setBatchProgress] = useState(0);
  const [batchErr,      setBatchErr]      = useState('');
  const [batchTxs,      setBatchTxs]      = useState([]);
  const [currentRow,    setCurrentRow]    = useState(null); // currently processing row name

  const isBatchSending = ['encrypting','sending'].includes(batchStep);
  const validBatchRows = batchRows.filter((r) => r.valid);
  const invalidBatchRows = batchRows.filter((r) => !r.valid);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb   = XLSX.read(ev.target.result, { type: 'binary' });
        const ws   = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
        if (!rows.length) { setBatchErr('File appears to be empty.'); return; }
        const normalised = rows.map((r) =>
          Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase().trim(), v]))
        );
        const cols = Object.keys(normalised[0]);
        const missing = REQUIRED_COLS.filter((c) => !cols.includes(c));
        if (missing.length) {
          setBatchErr(`Missing columns: ${missing.join(', ')}. Required: address, amount`);
          setBatchRows([]); return;
        }
        const capped = normalised.slice(0, 50).map((r, i) => ({
          index:   i,
          address: String(r.address).trim(),
          amount:  String(r.amount).trim(),
          name:    String(r.name || `Employee ${i + 1}`).trim(),
          valid:   /^0x[0-9a-fA-F]{40}$/.test(String(r.address).trim()) && Number(r.amount) > 0,
        }));
        setBatchRows(capped); setBatchErr('');
      } catch { setBatchErr('Could not parse file. Use a valid .xlsx or .csv.'); }
    };
    reader.readAsBinaryString(file);
  };

  const handleBatchSubmit = async () => {
    if (!walletClient || !publicClient || !validBatchRows.length) return;
    setBatchErr(''); setBatchTxs([]); setBatchStep('encrypting');
    const txRecords = [];
    try {
      for (let i = 0; i < validBatchRows.length; i++) {
        const row = validBatchRows[i];
        setCurrentRow(row.name);
        setBatchProgress(Math.round((i / validBatchRows.length) * 100));
        setBatchStep('encrypting');
        const { handle: encHandle, inputProof } = await encryptAmount(PAYROLL_ADDRESS, row.amount);
        const addHash = await walletClient.writeContract({
          address: PAYROLL_ADDRESS, abi: PAYROLL_ABI, functionName: 'addEmployee',
          args: [row.address, encHandle, inputProof, BigInt(parseUnits(row.amount, 6))],
          gas: 3_000_000n,
        });
        await publicClient.waitForTransactionReceipt({ hash: addHash });
        setBatchStep('sending');
        const payHash = await walletClient.writeContract({
          address: PAYROLL_ADDRESS, abi: PAYROLL_ABI, functionName: 'payEmployee',
          args: [row.address], gas: 1_000_000n,
        });
        await publicClient.waitForTransactionReceipt({ hash: payHash });
        txRecords.push({ name: row.name, address: row.address, txHash: payHash });
        setBatchTxs([...txRecords]);
        setBatchProgress(Math.round(((i + 1) / validBatchRows.length) * 100));
      }
      setBatchStep('done'); setCurrentRow(null);
      await fetchTreasury();
      try {
        await fetch(`${API_URL}/api/payments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            wallet: address, id: String(Date.now()),
            name: batchName || 'Batch Payroll', type: 'Batch',
            amount: validBatchRows.reduce((s, r) => s + Number(r.amount), 0).toFixed(2),
            count: validBatchRows.length, status: 'Sent',
            txHash: txRecords.at(-1)?.txHash,
            date: new Date().toLocaleDateString(),
          }),
        });
      } catch {}
    } catch (err) {
      setBatchErr(err?.shortMessage || err?.message || 'Transaction failed');
      setBatchStep('error'); setCurrentRow(null);
    }
  };

  const resetBatch = () => {
    setBatchStep('idle'); setBatchErr(''); setBatchProgress(0);
    setBatchTxs([]); setBatchRows([]); setBatchName(''); setCurrentRow(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ── Treasury warning ──────────────────────────────────────────────────────
  const treasuryEmpty = treasuryBalance !== null && BigInt(treasuryBalance) === 0n;
  const insufficientSingle = treasuryBalance !== null && singlePay.amount &&
    parseUnits(singlePay.amount || '0', 6) > BigInt(treasuryBalance);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen pt-24 pb-16 px-6" style={{
      background: 'linear-gradient(135deg, #f8faff 0%, #f0f4ff 50%, #fafbff 100%)',
      fontFamily: "'DM Sans', 'Outfit', sans-serif",
    }}>
      {/* Google Fonts */}
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800&family=DM+Mono:wght@400;500&display=swap');`}</style>

      <div className="max-w-5xl mx-auto">

        {/* ── Page Header ──────────────────────────────────────────────────── */}
        <div className="mb-10">
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2 text-slate-400 hover:text-indigo-600 text-sm font-medium mb-6 transition-colors group"
          >
            <svg className="w-4 h-4 group-hover:-translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/>
            </svg>
            Back to Dashboard
          </button>

          <div className="flex items-start justify-between flex-wrap gap-4">
            <div>
              <h1 className="text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
                Make a Payment
              </h1>
              <p className="text-slate-500 mt-2 text-base">
                Send confidential cUSDC directly to employees — encrypted end-to-end.
              </p>
            </div>

            {/* FHE + Treasury status pills */}
            <div className="flex items-center gap-3 flex-wrap">
              {isConnected && (
                <div className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                  isFheReady
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                    : 'bg-amber-50 text-amber-700 border-amber-100'
                }`}>
                  <div className={`w-1.5 h-1.5 rounded-full ${isFheReady ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'}`} />
                  {isFheReady ? 'FHE Ready' : 'FHE Loading…'}
                </div>
              )}
              {isConnected && (
                <div className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border ${
                  treasuryEmpty
                    ? 'bg-red-50 text-red-700 border-red-100'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-100'
                }`}>
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                  </svg>
                  Treasury: {loadingTreasury ? '…' : treasuryBalance !== null ? `${fmt6(treasuryBalance)} cUSDC` : '—'}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Not connected ─────────────────────────────────────────────────── */}
        {!isConnected && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-16 text-center">
            <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/>
              </svg>
            </div>
            <p className="text-slate-900 font-bold text-xl mb-2">Connect your wallet</p>
            <p className="text-slate-400 text-sm">You need to connect a wallet to make payments.</p>
          </div>
        )}

        {/* ── Mode selector ─────────────────────────────────────────────────── */}
        {isConnected && mode === null && (
          <div className="grid md:grid-cols-2 gap-6">
            {/* Single payment card */}
            <button
              onClick={() => setMode('single')}
              className="group bg-white rounded-3xl border border-slate-200 p-8 text-left hover:border-indigo-300 hover:shadow-xl hover:shadow-indigo-100/50 transition-all duration-300 relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/0 to-indigo-50/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-3xl" />
              <div className="relative">
                <div className="w-14 h-14 bg-indigo-100 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-indigo-600 transition-all duration-300">
                  <svg className="w-7 h-7 text-indigo-600 group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>
                  </svg>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mb-2">Single Payment</h2>
                <p className="text-slate-500 text-sm leading-relaxed mb-6">
                  Send an encrypted salary to one employee. Perfect for individual payments, bonuses, or contractor payouts.
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  {['FHE Encrypted', 'Instant', '1 recipient'].map((t) => (
                    <span key={t} className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 uppercase tracking-wide">{t}</span>
                  ))}
                </div>
                <div className="flex items-center gap-2 mt-6 text-indigo-600 font-bold text-sm group-hover:gap-3 transition-all">
                  Start payment
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7"/>
                  </svg>
                </div>
              </div>
            </button>

            {/* Batch payment card */}
            <button
              onClick={() => setMode('batch')}
              className="group bg-white rounded-3xl border border-slate-200 p-8 text-left hover:border-violet-300 hover:shadow-xl hover:shadow-violet-100/50 transition-all duration-300 relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-violet-50/0 to-violet-50/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-3xl" />
              <div className="relative">
                <div className="w-14 h-14 bg-violet-100 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-violet-600 transition-all duration-300">
                  <svg className="w-7 h-7 text-violet-600 group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
                  </svg>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mb-2">Batch Payroll</h2>
                <p className="text-slate-500 text-sm leading-relaxed mb-6">
                  Upload an Excel or CSV file to pay multiple employees in one run. Each salary is individually encrypted.
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  {['Up to 50 rows', 'Excel / CSV', 'Auto-encrypted'].map((t) => (
                    <span key={t} className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 uppercase tracking-wide">{t}</span>
                  ))}
                </div>
                <div className="flex items-center gap-2 mt-6 text-violet-600 font-bold text-sm group-hover:gap-3 transition-all">
                  Upload file
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7"/>
                  </svg>
                </div>
              </div>
            </button>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            SINGLE PAYMENT FORM
        ══════════════════════════════════════════════════════════════════════ */}
        {isConnected && mode === 'single' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Header */}
            <div className="px-8 py-6 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button onClick={() => { setMode(null); resetSingle(); }}
                  className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:border-slate-300 transition-all">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/>
                  </svg>
                </button>
                <div>
                  <h2 className="font-bold text-slate-900 text-lg">Single Payment</h2>
                  <p className="text-slate-400 text-xs">Encrypt and transfer salary to one employee</p>
                </div>
              </div>
              {/* Step indicators */}
              <div className="hidden sm:flex items-center gap-0">
                <StepDot active={singleStepIndex === 1} done={singleStepIndex > 1} label="Encrypt" />
                <StepLine done={singleStepIndex > 1} />
                <StepDot active={singleStepIndex === 2} done={singleStepIndex > 2} label="Register" />
                <StepLine done={singleStepIndex > 2} />
                <StepDot active={singleStepIndex === 3} done={singleStepIndex > 3} label="Send" />
                <StepLine done={singleStepIndex > 3} />
                <StepDot active={singleStepIndex === 4} done={false} label="Done" />
              </div>
            </div>

            {/* Treasury empty warning */}
            {treasuryEmpty && (
              <div className="mx-8 mt-6 flex items-center gap-3 bg-red-50 border border-red-100 rounded-2xl px-5 py-4">
                <svg className="w-5 h-5 shrink-0 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                </svg>
                <div>
                  <p className="text-red-700 text-sm font-semibold">Payroll treasury is empty</p>
                  <p className="text-red-500 text-xs mt-0.5">Go back to the Dashboard and use the Fund Payroll button before sending payments.</p>
                </div>
              </div>
            )}

            {singleStep === 'done' ? (
              /* Success state */
              <div className="px-8 py-14 text-center">
                <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-5">
                  <svg className="w-10 h-10 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7"/>
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-slate-900 mb-2">Payment sent!</h3>
                <p className="text-slate-500 text-sm mb-1">Encrypted salary transferred to</p>
                <p className="font-mono text-sm text-slate-700 font-semibold mb-6">{singlePay.address}</p>
                {singleTx && (
                  <a href={`https://sepolia.etherscan.io/tx/${singleTx}`} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-sm text-indigo-600 font-semibold hover:text-indigo-800 mb-8 underline underline-offset-2">
                    {shortenTx(singleTx)} ↗
                  </a>
                )}
                <div className="flex gap-3 justify-center flex-wrap">
                  <button onClick={resetSingle}
                    className="px-6 py-3 rounded-2xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-200">
                    Send another
                  </button>
                  <button onClick={() => navigate('/dashboard')}
                    className="px-6 py-3 rounded-2xl border border-slate-200 text-slate-600 font-bold text-sm hover:border-slate-300 transition-colors">
                    Back to Dashboard
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateSingle} className="p-8 space-y-5">
                {/* Name */}
                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Payment Label</label>
                  <input
                    required disabled={isSingleSending}
                    placeholder="e.g. December Salary — Alice"
                    value={singlePay.name}
                    onChange={(e) => setSinglePay({ ...singlePay, name: e.target.value })}
                    className="w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:border-indigo-400 outline-none transition font-medium text-slate-800 placeholder:text-slate-300 disabled:opacity-50"
                  />
                </div>

                {/* Address */}
                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Recipient Address</label>
                  <input
                    required disabled={isSingleSending}
                    placeholder="0x…"
                    pattern="^0x[0-9a-fA-F]{40}$"
                    title="Valid Ethereum address"
                    value={singlePay.address}
                    onChange={(e) => setSinglePay({ ...singlePay, address: e.target.value })}
                    className="w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:border-indigo-400 outline-none transition font-mono text-sm text-slate-800 placeholder:text-slate-300 disabled:opacity-50"
                  />
                </div>

                {/* Amount */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest">Amount (cUSDC)</label>
                    {treasuryBalance !== null && (
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-medium ${Number(treasuryBalance) === 0 ? 'text-red-500' : 'text-slate-400'}`}>
                          Treasury:{' '}
                          <span className={`font-bold ${Number(treasuryBalance) === 0 ? 'text-red-600' : 'text-slate-700'}`}>
                            {fmt6(treasuryBalance)} cUSDC
                          </span>
                        </span>
                        {Number(treasuryBalance) > 0 && (
                          <button type="button"
                            onClick={() => setSinglePay((p) => ({ ...p, amount: formatUnits(BigInt(treasuryBalance), 6) }))}
                            className="text-[10px] font-bold text-indigo-500 hover:text-indigo-700 px-2 py-0.5 bg-indigo-50 rounded-lg">
                            Max
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <input
                    required type="number" min="0" step="0.000001" placeholder="0.00"
                    disabled={isSingleSending}
                    value={singlePay.amount}
                    onChange={(e) => setSinglePay({ ...singlePay, amount: e.target.value })}
                    className={`w-full px-5 py-4 rounded-2xl bg-slate-50 border outline-none transition font-mono text-lg font-bold text-slate-900 placeholder:text-slate-300 disabled:opacity-50 ${
                      insufficientSingle ? 'border-red-300 focus:border-red-400' : 'border-slate-100 focus:border-indigo-400'
                    }`}
                  />
                  {insufficientSingle && (
                    <p className="text-red-500 text-xs font-semibold mt-1.5">⚠ Exceeds treasury — max {fmt6(treasuryBalance)} cUSDC</p>
                  )}
                </div>

                {/* FHE not ready */}
                {!isFheReady && !isSingleSending && (
                  <div className="flex items-center gap-3 bg-amber-50 border border-amber-100 rounded-2xl px-5 py-3">
                    <div className="w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0" />
                    <p className="text-amber-700 text-xs font-medium">FHE SDK is still loading — please wait before sending.</p>
                  </div>
                )}

                {/* Progress */}
                {isSingleSending && (
                  <div className="space-y-3 bg-indigo-50 rounded-2xl px-5 py-4 border border-indigo-100">
                    <div className="flex items-center justify-between text-xs font-bold text-indigo-700">
                      <span>
                        {singleStep === 'encrypting'  ? '🔐 Encrypting salary via FHE…' :
                         singleStep === 'registering' ? '📋 Registering employee on-chain…' :
                         '💸 Sending encrypted payment…'}
                      </span>
                    </div>
                    <div className="w-full bg-indigo-100 rounded-full h-1.5 overflow-hidden">
                      <div className="h-1.5 bg-indigo-600 rounded-full animate-pulse transition-all"
                        style={{ width: singleStep === 'encrypting' ? '33%' : singleStep === 'registering' ? '66%' : '90%' }} />
                    </div>
                  </div>
                )}

                {/* Error */}
                {singleStep === 'error' && (
                  <div className="bg-red-50 border border-red-100 rounded-2xl px-5 py-4">
                    <p className="text-red-700 text-xs font-bold mb-0.5">Transaction failed</p>
                    <p className="text-red-600 text-xs break-words">{singleErr}</p>
                  </div>
                )}

                {/* Submit */}
                <button type="submit"
                  disabled={isSingleSending || !isFheReady || treasuryEmpty || insufficientSingle || !singlePay.address || !singlePay.amount}
                  className="w-full bg-indigo-600 text-white py-5 rounded-2xl font-bold text-base shadow-xl shadow-indigo-200/60 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 hover:bg-indigo-700 transition-colors">
                  {isSingleSending && (
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
                    </svg>
                  )}
                  {isSingleSending ? 'Processing…' : !isFheReady ? 'Waiting for FHE…' : '🔒 Encrypt & Send'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            BATCH PAYMENT FORM
        ══════════════════════════════════════════════════════════════════════ */}
        {isConnected && mode === 'batch' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Header */}
            <div className="px-8 py-6 border-b border-slate-100 flex items-center gap-3">
              <button onClick={() => { setMode(null); resetBatch(); }}
                className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-700 hover:border-slate-300 transition-all">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/>
                </svg>
              </button>
              <div>
                <h2 className="font-bold text-slate-900 text-lg">Batch Payroll</h2>
                <p className="text-slate-400 text-xs">Upload Excel/CSV — each salary encrypted separately</p>
              </div>
            </div>

            {batchStep === 'done' ? (
              /* Batch success */
              <div className="px-8 py-12">
                <div className="text-center mb-8">
                  <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-5">
                    <svg className="w-10 h-10 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7"/>
                    </svg>
                  </div>
                  <h3 className="text-2xl font-bold text-slate-900 mb-1">Batch complete!</h3>
                  <p className="text-slate-500 text-sm">{batchTxs.length} payments sent successfully</p>
                </div>

                <div className="space-y-2 mb-8 max-h-64 overflow-y-auto">
                  {batchTxs.map((tx, i) => (
                    <div key={i} className="flex items-center justify-between bg-emerald-50/60 rounded-2xl px-5 py-3 border border-emerald-100">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center">
                          <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7"/>
                          </svg>
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-800">{tx.name}</p>
                          <p className="text-xs font-mono text-slate-400">{shortenAddr(tx.address)}</p>
                        </div>
                      </div>
                      <a href={`https://sepolia.etherscan.io/tx/${tx.txHash}`} target="_blank" rel="noopener noreferrer"
                        className="text-xs font-mono text-indigo-500 hover:text-indigo-700 underline underline-offset-2">
                        {shortenTx(tx.txHash)} ↗
                      </a>
                    </div>
                  ))}
                </div>

                <div className="flex gap-3 justify-center flex-wrap">
                  <button onClick={resetBatch}
                    className="px-6 py-3 rounded-2xl bg-violet-600 text-white font-bold text-sm hover:bg-violet-700 transition-colors shadow-lg shadow-violet-200">
                    New batch
                  </button>
                  <button onClick={() => navigate('/dashboard')}
                    className="px-6 py-3 rounded-2xl border border-slate-200 text-slate-600 font-bold text-sm hover:border-slate-300 transition-colors">
                    Back to Dashboard
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-8 space-y-6">
                {/* Treasury empty warning */}
                {treasuryEmpty && (
                  <div className="flex items-center gap-3 bg-red-50 border border-red-100 rounded-2xl px-5 py-4">
                    <svg className="w-5 h-5 shrink-0 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                    </svg>
                    <p className="text-red-700 text-sm font-medium">Treasury is empty — fund it on the Dashboard before sending.</p>
                  </div>
                )}

                {/* Batch name */}
                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Batch Name (optional)</label>
                  <input
                    disabled={isBatchSending}
                    placeholder="e.g. December 2025 Payroll"
                    value={batchName}
                    onChange={(e) => setBatchName(e.target.value)}
                    className="w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:border-violet-400 outline-none transition font-medium text-slate-800 placeholder:text-slate-300 disabled:opacity-50"
                  />
                </div>

                {/* File upload */}
                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Upload File</label>
                  <div
                    onClick={() => !isBatchSending && fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                      batchRows.length > 0
                        ? 'border-violet-300 bg-violet-50/40'
                        : 'border-slate-200 hover:border-violet-300 hover:bg-violet-50/20'
                    } ${isBatchSending ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <div className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                      <svg className="w-6 h-6 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                      </svg>
                    </div>
                    {batchRows.length > 0 ? (
                      <p className="text-violet-700 font-semibold text-sm">{batchRows.length} rows loaded — click to replace</p>
                    ) : (
                      <>
                        <p className="text-slate-700 font-semibold text-sm mb-1">Click to upload .xlsx or .csv</p>
                        <p className="text-slate-400 text-xs">Required columns: <span className="font-mono font-bold">address</span>, <span className="font-mono font-bold">amount</span></p>
                      </>
                    )}
                    <input ref={fileInputRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={handleFileChange} />
                  </div>
                  {batchErr && <p className="text-red-600 text-xs font-semibold mt-2">⚠ {batchErr}</p>}
                </div>

                {/* Preview table */}
                {batchRows.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-black text-slate-400 uppercase tracking-widest">Preview</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700">{validBatchRows.length} valid</span>
                        {invalidBatchRows.length > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-red-100 text-red-600">{invalidBatchRows.length} invalid</span>
                        )}
                      </div>
                      <button onClick={resetBatch} disabled={isBatchSending}
                        className="text-xs text-slate-400 hover:text-red-500 font-semibold transition-colors disabled:opacity-40">
                        Clear
                      </button>
                    </div>

                    <div className="rounded-2xl border border-slate-100 overflow-hidden">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50">
                          <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                            <th className="px-5 py-3">Name</th>
                            <th className="px-5 py-3">Address</th>
                            <th className="px-5 py-3 text-right">Amount</th>
                            <th className="px-5 py-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {batchRows.map((row) => {
                            const isProcessing = currentRow === row.name && isBatchSending;
                            const isDone       = batchTxs.some((t) => t.address === row.address);
                            return (
                              <tr key={row.index} className={`transition-colors ${isProcessing ? 'bg-violet-50' : ''}`}>
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-100 to-indigo-100 flex items-center justify-center shrink-0">
                                      <span className="text-[10px] font-black text-violet-600">
                                        {row.name.charAt(0).toUpperCase()}
                                      </span>
                                    </div>
                                    <span className="text-sm font-semibold text-slate-800">{row.name}</span>
                                  </div>
                                </td>
                                <td className="px-5 py-3.5 font-mono text-xs text-slate-500">{shortenAddr(row.address)}</td>
                                <td className="px-5 py-3.5 text-right font-mono font-bold text-sm text-slate-900">{row.amount}</td>
                                <td className="px-5 py-3.5 text-center">
                                  {!row.valid ? (
                                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-red-50 text-red-600 border border-red-100">Invalid</span>
                                  ) : isDone ? (
                                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100">Sent ✓</span>
                                  ) : isProcessing ? (
                                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-violet-50 text-violet-600 border border-violet-100 animate-pulse">Processing…</span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-50 text-slate-500 border border-slate-100">Queued</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Batch progress */}
                {isBatchSending && (
                  <div className="bg-violet-50 border border-violet-100 rounded-2xl px-6 py-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-violet-600 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
                        </svg>
                        <span className="text-sm font-bold text-violet-700">
                          {batchStep === 'encrypting' ? `Encrypting ${currentRow || ''}…` : `Sending payment to ${currentRow || ''}…`}
                        </span>
                      </div>
                      <span className="text-violet-600 font-bold text-sm">{batchProgress}%</span>
                    </div>
                    <div className="w-full bg-violet-100 rounded-full h-2 overflow-hidden">
                      <div className="h-2 bg-violet-600 rounded-full transition-all duration-500" style={{ width: `${batchProgress}%` }} />
                    </div>
                    <p className="text-violet-500 text-xs">{batchTxs.length} of {validBatchRows.length} payments complete</p>
                  </div>
                )}

                {/* Batch error */}
                {batchStep === 'error' && (
                  <div className="bg-red-50 border border-red-100 rounded-2xl px-5 py-4">
                    <p className="text-red-700 text-xs font-bold mb-0.5">Batch failed</p>
                    <p className="text-red-600 text-xs break-words">{batchErr}</p>
                  </div>
                )}

                {/* Submit */}
                <button
                  onClick={handleBatchSubmit}
                  disabled={isBatchSending || !isFheReady || treasuryEmpty || validBatchRows.length === 0}
                  className="w-full bg-violet-600 text-white py-5 rounded-2xl font-bold text-base shadow-xl shadow-violet-200/60 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 hover:bg-violet-700 transition-colors">
                  {isBatchSending && (
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
                    </svg>
                  )}
                  {isBatchSending
                    ? 'Processing batch…'
                    : !isFheReady
                      ? 'Waiting for FHE…'
                      : validBatchRows.length === 0
                        ? 'Upload a valid file first'
                        : `🔒 Encrypt & Send ${validBatchRows.length} Payment${validBatchRows.length !== 1 ? 's' : ''}`}
                </button>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
};

export default Payments;