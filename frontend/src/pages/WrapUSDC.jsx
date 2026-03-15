import React, { useState, useEffect, useCallback } from 'react';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { parseUnits, formatUnits } from 'viem';

// ── Auto-generated contract addresses + ABIs ──────────────────────────────
// These update automatically when you redeploy via scripts/deploy.js
import { cUsdcAbi, cUsdcAddress, underlyingUsdcAddress } from '../contracts/index.js';

const USDC_ADDRESS  = underlyingUsdcAddress;
const CUSDC_ADDRESS = cUsdcAddress;

// ── Minimal ERC-20 ABI (approve / allowance / balanceOf) ──────────────────
const ERC20_ABI = [
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs:  [{ name: 'account', type: 'address' }],
    outputs: [{ name: '',        type: 'uint256' }],
  },
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs:  [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }],
    outputs: [{ name: '',      type: 'uint256' }],
  },
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs:  [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }],
    outputs: [{ name: '',        type: 'bool'    }],
  },
];

// ── Helpers ────────────────────────────────────────────────────────────────
const fmt6 = (raw) =>
  raw !== null && raw !== undefined
    ? Number(formatUnits(raw, 6)).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : '—';

const shortenTx = (hash) => `${hash.slice(0, 8)}…${hash.slice(-6)}`;

// ── TxRow ──────────────────────────────────────────────────────────────────
const TxRow = ({ label, hash, className = '' }) => (
  <div className={`flex items-center justify-between gap-2 ${className}`}>
    <span className="text-[11px] text-slate-400 font-medium">{label}</span>
    <a
      href={`https://sepolia.etherscan.io/tx/${hash}`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[11px] font-mono text-blue-500 hover:text-blue-700 underline underline-offset-2 transition-colors"
    >
      {shortenTx(hash)} ↗
    </a>
  </div>
);

// ── Main Component ─────────────────────────────────────────────────────────
const WrapUSDC = () => {
  const { address, isConnected } = useAccount();
  const publicClient             = usePublicClient();
  const { data: walletClient }   = useWalletClient();

  // ── Tab state ─────────────────────────────────────────────────────────────
  const [tab, setTab] = useState('wrap'); // 'wrap' | 'unwrap'

  // ── Balances ──────────────────────────────────────────────────────────────
  const [usdcBalance,  setUsdcBalance]  = useState(null);  // raw BigInt
  const [cUsdcSupply,  setCUsdcSupply]  = useState(null);  // raw BigInt (TVL)
  const [loadingBal,   setLoadingBal]   = useState(false);

  // ── Shared form state ─────────────────────────────────────────────────────
  const [amount,    setAmount]    = useState('');
  const [step,      setStep]      = useState('idle'); // idle | approving | approved | processing | done | error
  const [errorMsg,  setErrorMsg]  = useState('');
  const [approveTx, setApproveTx] = useState('');
  const [mainTx,    setMainTx]    = useState('');

  // ── Fetch balances ─────────────────────────────────────────────────────────
  const fetchBalances = useCallback(async () => {
    if (!address || !publicClient) return;
    setLoadingBal(true);
    try {
      const [usdcBal, tvl] = await Promise.all([
        publicClient.readContract({
          address:      USDC_ADDRESS,
          abi:          ERC20_ABI,
          functionName: 'balanceOf',
          args:         [address],
        }),
        publicClient.readContract({
          address:      CUSDC_ADDRESS,
          abi:          cUsdcAbi,
          functionName: 'totalSupply',
          args:         [],
        }),
      ]);
      setUsdcBalance(usdcBal);
      setCUsdcSupply(tvl);
    } catch (e) {
      console.error('fetchBalances:', e);
    } finally {
      setLoadingBal(false);
    }
  }, [address, publicClient]);

  useEffect(() => { fetchBalances(); }, [fetchBalances]);

  // Reset form when switching tabs
  useEffect(() => { reset(); setAmount(''); }, [tab]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const parsedAmount  = amount ? parseUnits(amount, 6) : 0n;
  const isProcessing  = ['approving', 'approved', 'processing'].includes(step);

  const reset = () => {
    setStep('idle');
    setErrorMsg('');
    setApproveTx('');
    setMainTx('');
  };

  // ── WRAP ───────────────────────────────────────────────────────────────────
  const handleWrap = async (e) => {
    e.preventDefault();
    if (!isConnected || !walletClient || !parsedAmount) return;

    reset();

    try {
      // Check existing allowance
      const allowance = await publicClient.readContract({
        address:      USDC_ADDRESS,
        abi:          ERC20_ABI,
        functionName: 'allowance',
        args:         [address, CUSDC_ADDRESS],
      });

      // Approve if needed
      if (allowance < parsedAmount) {
        setStep('approving');
        const appHash = await walletClient.writeContract({
          address:      USDC_ADDRESS,
          abi:          ERC20_ABI,
          functionName: 'approve',
          args:         [CUSDC_ADDRESS, parsedAmount],
        });
        setApproveTx(appHash);
        await publicClient.waitForTransactionReceipt({ hash: appHash });
        setStep('approved');
      }

      // Wrap
      setStep('processing');
      const wrapHash = await walletClient.writeContract({
        address:      CUSDC_ADDRESS,
        abi:          cUsdcAbi,
        functionName: 'wrap',
        args:         [parsedAmount],
        gas:          300_000n,
      });
      setMainTx(wrapHash);
      await publicClient.waitForTransactionReceipt({ hash: wrapHash });

      setStep('done');
      setAmount('');
      await fetchBalances();
    } catch (err) {
      console.error('Wrap error:', err);
      setErrorMsg(err?.shortMessage || err?.message || 'Transaction failed');
      setStep('error');
    }
  };

  // ── UNWRAP ─────────────────────────────────────────────────────────────────
  const handleUnwrap = async (e) => {
    e.preventDefault();
    if (!isConnected || !walletClient || !parsedAmount) return;

    reset();

    try {
      setStep('processing');
      const unwrapHash = await walletClient.writeContract({
        address:      CUSDC_ADDRESS,
        abi:          cUsdcAbi,
        functionName: 'unwrap',
        args:         [parsedAmount],
        gas:          300_000n,
      });
      setMainTx(unwrapHash);
      await publicClient.waitForTransactionReceipt({ hash: unwrapHash });

      setStep('done');
      setAmount('');
      await fetchBalances();
    } catch (err) {
      console.error('Unwrap error:', err);
      setErrorMsg(err?.shortMessage || err?.message || 'Transaction failed');
      setStep('error');
    }
  };

  // ── Step labels ───────────────────────────────────────────────────────────
  const stepLabel = {
    approving:  'Approving USDC spend…',
    approved:   'Approval confirmed',
    processing: tab === 'wrap' ? 'Wrapping to cUSDC…' : 'Unwrapping to USDC…',
    done:       tab === 'wrap' ? 'Successfully wrapped!' : 'Successfully unwrapped!',
  }[step] || '';

  const progressPct = {
    approving: 35, approved: 60, processing: 80, done: 100,
  }[step] || 0;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50 pt-32 pb-12 flex items-start justify-center px-6">
      <div className="w-full max-w-md">

        {/* Card */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xl p-8 transition-all hover:shadow-2xl">

          {/* Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 bg-blue-50 rounded-full mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Privacy Bridge</h2>
            <p className="text-slate-500 text-sm mt-1">
              Move assets between{' '}
              <span className="text-slate-700 font-semibold">Public</span>
              {' '}and{' '}
              <span className="text-blue-600 font-semibold italic">Confidential</span>
              {' '}layers
            </p>
          </div>

          {/* Tabs */}
          <div className="flex bg-slate-100 rounded-2xl p-1 mb-6">
            {['wrap', 'unwrap'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all ${
                  tab === t
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                {t === 'wrap' ? '🔒 Wrap' : '🔓 Unwrap'}
              </button>
            ))}
          </div>

          {/* Not connected */}
          {!isConnected && (
            <div className="text-center py-8 text-slate-400 text-sm">
              Connect your wallet to continue
            </div>
          )}

          {isConnected && (
            <form onSubmit={tab === 'wrap' ? handleWrap : handleUnwrap} className="space-y-5">

              {/* ── WRAP TAB ────────────────────────────────────────────── */}
              {tab === 'wrap' && (
                <>
                  {/* USDC input */}
                  <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 focus-within:border-blue-300 transition-all">
                    <div className="flex justify-between mb-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        You send
                      </label>
                      <span className="text-xs text-slate-500 font-medium">
                        {loadingBal ? 'Loading…' : `Balance: ${fmt6(usdcBalance)} USDC`}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        value={amount}
                        onChange={(e) => { setAmount(e.target.value); reset(); }}
                        placeholder="0.00"
                        min="0"
                        step="0.000001"
                        disabled={isProcessing}
                        className="bg-transparent text-2xl font-bold text-slate-900 outline-none w-full placeholder:text-slate-300 disabled:opacity-50"
                        required
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-bold text-slate-500 bg-white border border-slate-200 px-2 py-1 rounded-lg">USDC</span>
                        <button
                          type="button"
                          onClick={() => usdcBalance !== null && setAmount(formatUnits(usdcBalance, 6))}
                          disabled={isProcessing || usdcBalance === null}
                          className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-lg hover:bg-blue-100 transition-all disabled:opacity-40"
                        >
                          MAX
                        </button>
                      </div>
                    </div>
                    {amount && usdcBalance !== null && parsedAmount > usdcBalance && (
                      <p className="text-red-500 text-[11px] font-semibold mt-2">⚠ Insufficient USDC balance</p>
                    )}
                  </div>

                  {/* Arrow */}
                  <div className="flex justify-center">
                    <div className="bg-white p-2 rounded-full border border-slate-100 shadow-md">
                      <svg className="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                      </svg>
                    </div>
                  </div>

                  {/* cUSDC output */}
                  <div className="bg-slate-900 p-5 rounded-2xl shadow-xl">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-blue-400 text-[10px] font-black uppercase tracking-widest mb-1">You receive</p>
                        <div className="flex items-center gap-2">
                          <span className="text-white font-bold">cUSDC</span>
                          <span className="bg-blue-500/20 text-blue-400 text-[10px] px-2 py-0.5 rounded border border-blue-500/30">FHE</span>
                        </div>
                      </div>
                      <p className="text-xl font-mono font-bold text-blue-400">
                        {amount ? Number(amount).toFixed(2) : '0.00'}
                      </p>
                    </div>
                    <p className="text-slate-500 text-[10px] mt-3">
                      Protocol TVL:{' '}
                      <span className="text-blue-400 font-mono font-bold">
                        {cUsdcSupply != null ? `${fmt6(cUsdcSupply)} USDC` : '—'}
                      </span>
                    </p>
                  </div>
                </>
              )}

              {/* ── UNWRAP TAB ──────────────────────────────────────────── */}
              {tab === 'unwrap' && (
                <>
                  {/* cUSDC input */}
                  <div className="bg-slate-900 p-5 rounded-2xl">
                    <div className="flex justify-between mb-2">
                      <label className="text-[10px] font-black text-blue-400 uppercase tracking-widest">
                        You burn
                      </label>
                      <span className="text-xs text-slate-400 font-medium">
                        Encrypted — reveal balance on Dashboard
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        value={amount}
                        onChange={(e) => { setAmount(e.target.value); reset(); }}
                        placeholder="0.00"
                        min="0"
                        step="0.000001"
                        disabled={isProcessing}
                        className="bg-transparent text-2xl font-bold text-white outline-none w-full placeholder:text-slate-600 disabled:opacity-50"
                        required
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-bold text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2 py-1 rounded-lg">cUSDC</span>
                      </div>
                    </div>
                    <p className="text-slate-500 text-[10px] mt-2">
                      Use the 👁 Reveal balance button on the Dashboard to see your cUSDC amount
                    </p>
                  </div>

                  {/* Arrow */}
                  <div className="flex justify-center">
                    <div className="bg-white p-2 rounded-full border border-slate-100 shadow-md">
                      <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                      </svg>
                    </div>
                  </div>

                  {/* USDC output */}
                  <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">You receive</p>
                        <span className="text-slate-700 font-bold text-sm">Sepolia USDC</span>
                      </div>
                      <p className="text-xl font-mono font-bold text-slate-900">
                        {amount ? Number(amount).toFixed(2) : '0.00'}
                      </p>
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <p className="text-slate-400 text-[10px]">
                        Current wallet balance
                      </p>
                      <p className="text-slate-500 text-[10px] font-mono font-semibold">
                        {loadingBal ? 'Loading…' : `${fmt6(usdcBalance)} USDC`}
                      </p>
                    </div>
                    {amount && usdcBalance !== null && (
                      <p className="text-emerald-600 text-[10px] font-semibold mt-1">
                        After unwrap: ~{fmt6(usdcBalance + parseUnits(amount || '0', 6))} USDC
                      </p>
                    )}
                  </div>

                  {/* Info note for unwrap */}
                  <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 flex gap-2">
                    <span className="text-amber-500 text-sm shrink-0">ℹ</span>
                    <p className="text-amber-700 text-[11px] leading-relaxed">
                      The unwrap amount is revealed on-chain at the time of the transaction. Make sure the amount doesn't exceed your cUSDC balance — check the dashboard first.
                    </p>
                  </div>
                </>
              )}

              {/* Progress bar */}
              {step !== 'idle' && step !== 'error' && (
                <div className="space-y-2">
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-1.5 rounded-full transition-all duration-500"
                      style={{
                        width: `${progressPct}%`,
                        background: tab === 'wrap' ? '#3b82f6' : '#10b981',
                      }}
                    />
                  </div>
                  <p className="text-xs font-semibold text-slate-500 text-center">{stepLabel}</p>
                  <div className="space-y-1">
                    {approveTx && <TxRow label="Approve tx" hash={approveTx} />}
                    {mainTx    && <TxRow label={tab === 'wrap' ? 'Wrap tx' : 'Unwrap tx'} hash={mainTx} />}
                  </div>
                </div>
              )}

              {/* Error */}
              {step === 'error' && (
                <div className="bg-red-50 border border-red-100 rounded-xl p-4 text-red-600 text-xs">
                  <p className="font-bold mb-1">Transaction failed</p>
                  <p className="break-words">{errorMsg}</p>
                </div>
              )}

              {/* CTA */}
              {step !== 'done' && (
                <button
                  type="submit"
                  disabled={isProcessing || !parsedAmount || (tab === 'wrap' && usdcBalance !== null && parsedAmount > usdcBalance)}
                  className={`w-full text-white py-4 rounded-2xl font-bold text-lg transition-all active:scale-[0.98] shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 ${
                    tab === 'wrap'
                      ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-200'
                      : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200'
                  }`}
                >
                  {isProcessing && (
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                  )}
                  {isProcessing
                    ? stepLabel
                    : tab === 'wrap' ? '🔒 Shield Assets' : '🔓 Unshield Assets'
                  }
                </button>
              )}

              {/* Success */}
              {step === 'done' && (
                <div className="space-y-3">
                  <div className={`border rounded-2xl p-5 text-center ${
                    tab === 'wrap'
                      ? 'bg-emerald-50 border-emerald-100'
                      : 'bg-blue-50 border-blue-100'
                  }`}>
                    <div className={`inline-flex items-center justify-center w-10 h-10 rounded-full mb-3 ${
                      tab === 'wrap' ? 'bg-emerald-100' : 'bg-blue-100'
                    }`}>
                      <svg className={`w-5 h-5 ${tab === 'wrap' ? 'text-emerald-600' : 'text-blue-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <p className={`font-bold text-sm ${tab === 'wrap' ? 'text-emerald-700' : 'text-blue-700'}`}>
                      {tab === 'wrap' ? 'Assets shielded successfully' : 'Assets unshielded successfully'}
                    </p>
                    <p className={`text-xs mt-1 ${tab === 'wrap' ? 'text-emerald-600' : 'text-blue-600'}`}>
                      {tab === 'wrap'
                        ? 'Your cUSDC balance is now encrypted on-chain'
                        : 'USDC has been returned to your wallet'}
                    </p>
                    {mainTx && <TxRow label={tab === 'wrap' ? 'Wrap tx' : 'Unwrap tx'} hash={mainTx} className="mt-3 justify-center" />}
                  </div>
                  <button
                    type="button"
                    onClick={() => { reset(); setAmount(''); }}
                    className="w-full border border-slate-200 text-slate-600 py-3 rounded-2xl font-semibold text-sm hover:border-blue-300 hover:text-blue-600 transition-all"
                  >
                    {tab === 'wrap' ? 'Wrap more' : 'Unwrap more'}
                  </button>
                </div>
              )}

            </form>
          )}

          {/* Footer */}
          <div className="mt-6 pt-5 border-t border-slate-100 flex items-start gap-3">
            <svg className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
            </svg>
            <p className="text-[11px] text-slate-400 leading-relaxed italic">
              {tab === 'wrap'
                ? "Once wrapped, your balance and future transfers are completely invisible to public explorers — secured by Zama's FHEVM."
                : "Unwrapping converts your encrypted cUSDC back into regular USDC in your wallet. Only the amount you specify is revealed at transaction time."}
            </p>
          </div>
        </div>

      </div>
    </div>
  );
};

export default WrapUSDC;