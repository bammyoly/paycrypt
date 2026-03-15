import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

// ── Animated counter ────────────────────────────────────────────────────────
const Counter = ({ target, suffix = '', duration = 2000 }) => {
  const [count, setCount] = useState(0);
  const ref = useRef(null);
  const started = useRef(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !started.current) {
        started.current = true;
        const start = Date.now();
        const tick = () => {
          const elapsed = Date.now() - start;
          const progress = Math.min(elapsed / duration, 1);
          const ease = 1 - Math.pow(1 - progress, 3);
          setCount(Math.floor(ease * target));
          if (progress < 1) requestAnimationFrame(tick);
          else setCount(target);
        };
        requestAnimationFrame(tick);
      }
    }, { threshold: 0.5 });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [target, duration]);

  return <span ref={ref}>{count.toLocaleString()}{suffix}</span>;
};

const Home = () => {
  return (
    <div style={{ fontFamily: "'DM Sans', 'Outfit', sans-serif", background: '#fff', overflowX: 'hidden' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,400&family=DM+Mono:wght@400;500&family=Fraunces:ital,wght@0,700;0,900;1,700;1,900&display=swap');

        * { box-sizing: border-box; }

        .home-hero {
          min-height: 100vh;
          background: #06040f;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          position: relative; overflow: hidden; padding: 120px 24px 80px;
        }
        .hero-grid {
          position: absolute; inset: 0;
          background-image: linear-gradient(rgba(67,56,202,0.06) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(67,56,202,0.06) 1px, transparent 1px);
          background-size: 48px 48px;
          mask-image: radial-gradient(ellipse 80% 60% at 50% 50%, black 0%, transparent 100%);
        }
        .hero-glow {
          position: absolute; top: 10%; left: 50%; transform: translateX(-50%);
          width: 700px; height: 400px;
          background: radial-gradient(ellipse, rgba(99,102,241,0.22) 0%, rgba(67,56,202,0.08) 50%, transparent 70%);
          pointer-events: none;
        }
        .hero-glow-2 {
          position: absolute; bottom: -10%; right: -10%;
          width: 500px; height: 500px;
          background: radial-gradient(ellipse, rgba(16,185,129,0.08) 0%, transparent 70%);
          pointer-events: none;
        }
        .badge {
          display: inline-flex; align-items: center; gap: 8px;
          padding: 6px 16px; border-radius: 100px;
          border: 1px solid rgba(99,102,241,0.3);
          background: rgba(99,102,241,0.08);
          font-size: 12px; font-weight: 700; color: #a5b4fc;
          letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 28px;
          animation: fadeUp 0.6s ease both;
        }
        .badge-dot { width: 6px; height: 6px; border-radius: 50%; background: #818cf8; animation: pulse-badge 2s ease-in-out infinite; }
        @keyframes pulse-badge { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.5;transform:scale(1.3)} }

        .hero-title {
          font-family: 'Fraunces', Georgia, serif;
          font-size: clamp(42px, 7vw, 88px);
          font-weight: 900; line-height: 1.0; letter-spacing: -0.03em;
          color: #f8fafc; text-align: center; margin: 0 0 8px;
          animation: fadeUp 0.7s 0.1s ease both;
        }
        .hero-title-italic {
          font-style: italic;
          background: linear-gradient(135deg, #818cf8 0%, #6366f1 40%, #22d3ee 100%);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        .hero-sub {
          font-size: clamp(15px, 2vw, 18px); color: rgba(148,163,184,0.9); font-weight: 400;
          max-width: 560px; text-align: center; line-height: 1.7; margin: 20px auto 40px;
          animation: fadeUp 0.7s 0.2s ease both;
        }
        .hero-cta-row {
          display: flex; flex-wrap: wrap; gap: 12px; justify-content: center;
          animation: fadeUp 0.7s 0.3s ease both;
        }
        .btn-primary {
          display: inline-flex; align-items: center; gap: 8px;
          padding: 14px 28px; border-radius: 14px;
          background: linear-gradient(135deg, #4f46e5, #6366f1);
          color: #fff; font-size: 15px; font-weight: 700;
          text-decoration: none; border: none; cursor: pointer;
          box-shadow: 0 4px 24px rgba(79,70,229,0.4);
          transition: transform 0.2s, box-shadow 0.2s;
        }
        .btn-primary:hover { transform: translateY(-2px); box-shadow: 0 8px 32px rgba(79,70,229,0.5); }
        .btn-ghost {
          display: inline-flex; align-items: center; gap: 8px;
          padding: 14px 28px; border-radius: 14px;
          background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12);
          color: #cbd5e1; font-size: 15px; font-weight: 600;
          text-decoration: none; cursor: pointer;
          transition: background 0.2s, border-color 0.2s;
        }
        .btn-ghost:hover { background: rgba(255,255,255,0.09); border-color: rgba(255,255,255,0.2); }

        /* ── Floating encryption card ── */
        .hero-card {
          position: relative; margin-top: 72px; width: 100%; max-width: 680px;
          background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08);
          border-radius: 20px; padding: 24px 28px;
          backdrop-filter: blur(12px);
          box-shadow: 0 0 0 1px rgba(99,102,241,0.1), 0 24px 64px rgba(0,0,0,0.4);
          animation: fadeUp 0.8s 0.4s ease both;
        }
        .hero-card-label { font-size: 10px; font-weight: 800; color: #6366f1; text-transform: uppercase; letter-spacing: 0.12em; margin-bottom: 16px; display: flex; align-items: center; gap: 6px; }
        .hero-card-label::before { content:''; display:block; width:6px; height:6px; border-radius:50%; background:#6366f1; animation: pulse-badge 2s ease-in-out infinite; }
        .hero-card-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
        .hero-card-field { font-size: 12px; color: rgba(148,163,184,0.7); font-weight: 500; }
        .hero-card-value { font-family: 'DM Mono', monospace; font-size: 12px; color: #818cf8; background: rgba(99,102,241,0.1); border: 1px solid rgba(99,102,241,0.2); padding: 3px 10px; border-radius: 6px; }
        .hero-card-divider { height: 1px; background: rgba(255,255,255,0.06); margin: 12px 0; }
        .hero-card-lock { font-size: 11px; color: #22d3ee; display: flex; align-items: center; gap: 6px; font-weight: 600; }

        @keyframes fadeUp { from{opacity:0;transform:translateY(20px)} to{opacity:1;transform:translateY(0)} }

        /* ── Stats bar ── */
        .stats-bar {
          background: #0f0e1a; border-top: 1px solid rgba(255,255,255,0.06);
          border-bottom: 1px solid rgba(255,255,255,0.06);
          padding: 32px 24px;
        }
        .stats-inner { max-width: 900px; margin: 0 auto; display: grid; grid-template-columns: repeat(4,1fr); gap: 0; }
        .stat-item { text-align: center; padding: 16px; border-right: 1px solid rgba(255,255,255,0.06); }
        .stat-item:last-child { border-right: none; }
        .stat-num { font-family: 'Fraunces', serif; font-size: 36px; font-weight: 900; color: #f1f5f9; line-height: 1; margin-bottom: 6px; }
        .stat-label { font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }

        /* ── Features ── */
        .features-section { background: #fff; padding: 100px 24px; }
        .features-label { text-align: center; font-size: 11px; font-weight: 800; color: #6366f1; text-transform: uppercase; letter-spacing: 0.12em; margin-bottom: 16px; }
        .features-title { font-family: 'Fraunces', serif; font-size: clamp(32px,5vw,52px); font-weight: 900; color: #0f172a; text-align: center; line-height: 1.1; letter-spacing: -0.03em; margin: 0 auto 16px; max-width: 700px; }
        .features-sub { color: #64748b; font-size: 17px; text-align: center; max-width: 520px; margin: 0 auto 64px; line-height: 1.7; }
        .features-grid { max-width: 1100px; margin: 0 auto; display: grid; grid-template-columns: repeat(3,1fr); gap: 28px; }
        .feat-card {
          border-radius: 20px; padding: 32px 28px; border: 1px solid #f1f5f9;
          background: #fafbff; position: relative; overflow: hidden;
          transition: transform 0.25s, box-shadow 0.25s, border-color 0.25s;
        }
        .feat-card:hover { transform: translateY(-4px); box-shadow: 0 16px 48px rgba(0,0,0,0.08); border-color: #e0e7ff; }
        .feat-card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px;
          background: linear-gradient(90deg, #6366f1, #22d3ee);
          opacity: 0; transition: opacity 0.3s;
        }
        .feat-card:hover::before { opacity: 1; }
        .feat-icon { width: 48px; height: 48px; border-radius: 14px; display: flex; align-items: center; justify-content: center; margin-bottom: 20px; }
        .feat-title { font-size: 18px; font-weight: 800; color: #0f172a; margin: 0 0 10px; letter-spacing: -0.02em; }
        .feat-desc { font-size: 14px; color: #64748b; line-height: 1.7; margin: 0; }

        /* ── How it works ── */
        .how-section { background: #06040f; padding: 100px 24px; }
        .how-inner { max-width: 1000px; margin: 0 auto; }
        .how-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 2px; margin-top: 64px; position: relative; }
        .how-grid::before { content:''; position:absolute; top:28px; left:calc(16.66% + 24px); right:calc(16.66% + 24px); height:1px; background:rgba(99,102,241,0.3); }
        .how-step { background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.07); border-radius: 18px; padding: 28px 24px; text-align: center; }
        .how-num { width: 56px; height: 56px; border-radius: 50%; background: rgba(99,102,241,0.12); border: 1px solid rgba(99,102,241,0.25); display: flex; align-items: center; justify-content: center; margin: 0 auto 20px; font-family: 'Fraunces',serif; font-size: 22px; font-weight: 900; color: #818cf8; }
        .how-title { font-size: 15px; font-weight: 800; color: #f1f5f9; margin: 0 0 8px; }
        .how-desc { font-size: 13px; color: #64748b; line-height: 1.7; margin: 0; }

        /* ── CTA section ── */
        .cta-section {
          padding: 100px 24px;
          background: linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #1e1b4b 100%);
          position: relative; overflow: hidden; text-align: center;
        }
        .cta-section::before { content:''; position:absolute; inset:0; background-image: radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px); background-size:32px 32px; }
        .cta-glow { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); width:600px; height:300px; background:radial-gradient(ellipse, rgba(99,102,241,0.3) 0%, transparent 70%); pointer-events:none; }
        .cta-title { font-family:'Fraunces',serif; font-size:clamp(32px,5vw,56px); font-weight:900; color:#fff; letter-spacing:-0.03em; margin:0 0 16px; position:relative; }
        .cta-sub { font-size:16px; color:rgba(199,210,254,0.8); max-width:480px; margin:0 auto 40px; line-height:1.7; position:relative; }

        /* ── Trust logos ── */
        .trust-section { background: #f8fafc; padding: 56px 24px; border-top: 1px solid #f1f5f9; }
        .trust-label { text-align:center; font-size:11px; font-weight:800; color:#94a3b8; text-transform:uppercase; letter-spacing:0.1em; margin-bottom:32px; }
        .trust-logos { display:flex; flex-wrap:wrap; justify-content:center; gap:40px; align-items:center; opacity:0.45; filter:grayscale(1); }
        .trust-logo { font-size:15px; font-weight:800; color:#334155; letter-spacing:0.05em; }

        /* ── Responsive ── */
        @media (max-width: 768px) {
          .stats-inner { grid-template-columns: repeat(2,1fr); }
          .stat-item:nth-child(2) { border-right: none; }
          .stat-item:nth-child(3) { border-top: 1px solid rgba(255,255,255,0.06); }
          .features-grid { grid-template-columns: 1fr; }
          .how-grid { grid-template-columns: 1fr; }
          .how-grid::before { display: none; }
          .hero-card { padding: 18px; }
        }
      `}</style>

      {/* ══════════════════════════════════════════════════════════════════════
          HERO
      ══════════════════════════════════════════════════════════════════════ */}
      <section className="home-hero">
        <div className="hero-grid" />
        <div className="hero-glow" />
        <div className="hero-glow-2" />

        <div className="badge">
          <span className="badge-dot" />
          Powered by Zama FHEVM · Sepolia Testnet
        </div>

        <h1 className="hero-title">
          Payroll that runs on<br />
          <span className="hero-title-italic">encrypted data</span>
        </h1>

        <p className="hero-sub">
          Paycrypt processes salaries, bonuses and batch distributions on fully homomorphic encrypted values — no one sees the numbers, not even the chain.
        </p>

        <div className="hero-cta-row">
          <Link to="/dashboard" className="btn-primary">
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 7l5 5m0 0l-5 5m5-5H6"/>
            </svg>
            Launch Dashboard
          </Link>
          <a href="https://docs.zama.ai/fhevm" target="_blank" rel="noopener noreferrer" className="btn-ghost">
            View FHE Docs
            <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/>
            </svg>
          </a>
        </div>

        {/* Encrypted transaction preview card */}
        <div className="hero-card">
          <div className="hero-card-label">Live encrypted transaction preview</div>
          <div className="hero-card-row">
            <span className="hero-card-field">Recipient</span>
            <span className="hero-card-value">0x5Db6…028D</span>
          </div>
          <div className="hero-card-row">
            <span className="hero-card-field">Encrypted Amount</span>
            <span className="hero-card-value">0x4ac9…8012 (euint64)</span>
          </div>
          <div className="hero-card-row">
            <span className="hero-card-field">Input Proof</span>
            <span className="hero-card-value">0xb2f1…93a7</span>
          </div>
          <div className="hero-card-divider" />
          <div className="hero-card-row" style={{ marginBottom: 0 }}>
            <div className="hero-card-lock">
              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
              </svg>
              Salary amount never exposed on-chain
            </div>
            <span style={{ fontSize: 10, color: '#22c55e', fontWeight: 700, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 20, padding: '3px 10px' }}>✓ FHE Verified</span>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          STATS BAR
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="stats-bar">
        <div className="stats-inner">
          {[
            { target: 10452, suffix: '+', label: 'Blocks Processed' },
            { target: 100,   suffix: '%', label: 'Data Privacy'     },
            { target: 256,   suffix: '-bit', label: 'Encryption Grade' },
            { target: 50,    suffix: '+',  label: 'Max Batch Size'  },
          ].map(({ target, suffix, label }) => (
            <div className="stat-item" key={label}>
              <div className="stat-num">
                <Counter target={target} suffix={suffix} />
              </div>
              <p className="stat-label">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          FEATURES
      ══════════════════════════════════════════════════════════════════════ */}
      <section className="features-section">
        <p className="features-label">Why Paycrypt</p>
        <h2 className="features-title">The only payroll that is<br/>mathematically private</h2>
        <p className="features-sub">
          Traditional payroll leaks salary data to servers, auditors, and blockchain explorers. Paycrypt computes entirely on encrypted values.
        </p>

        <div className="features-grid">
          {[
            {
              icon: (
                <svg width="22" height="22" fill="none" stroke="#4f46e5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                </svg>
              ),
              bg: '#eef2ff', title: 'FHE Encryption',
              desc: 'Salaries are encrypted client-side before they touch the chain. Smart contracts compute on ciphertext — the plaintext is never revealed.',
            },
            {
              icon: (
                <svg width="22" height="22" fill="none" stroke="#0891b2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
                </svg>
              ),
              bg: '#ecfeff', title: 'Batch Payroll',
              desc: 'Upload an Excel or CSV of up to 50 employees. Each salary is individually encrypted and distributed in a single on-chain run.',
            },
            {
              icon: (
                <svg width="22" height="22" fill="none" stroke="#059669" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/>
                </svg>
              ),
              bg: '#ecfdf5', title: 'Auditability',
              desc: 'Employers can reveal their own balance on demand via a signed EIP-712 request. Full transparency on your own terms.',
            },
            {
              icon: (
                <svg width="22" height="22" fill="none" stroke="#d97706" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M13 10V3L4 14h7v7l9-11h-7z"/>
                </svg>
              ),
              bg: '#fffbeb', title: 'Instant Settlement',
              desc: 'Payments settle on Sepolia within seconds. No waiting for batch clearing windows or multi-day ACH delays.',
            },
            {
              icon: (
                <svg width="22" height="22" fill="none" stroke="#7c3aed" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/>
                </svg>
              ),
              bg: '#f5f3ff', title: 'cUSDC Treasury',
              desc: 'Fund the payroll contract with wrapped confidential USDC. The treasury balance is readable; individual payments are not.',
            },
            {
              icon: (
                <svg width="22" height="22" fill="none" stroke="#dc2626" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                </svg>
              ),
              bg: '#fef2f2', title: 'Zero Knowledge to Chain',
              desc: 'Blockchain explorers see transaction hashes only. Salary amounts, recipient balances, and payment history are all hidden.',
            },
          ].map(({ icon, bg, title, desc }) => (
            <div className="feat-card" key={title}>
              <div className="feat-icon" style={{ background: bg }}>{icon}</div>
              <h3 className="feat-title">{title}</h3>
              <p className="feat-desc">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          HOW IT WORKS
      ══════════════════════════════════════════════════════════════════════ */}
      <section className="how-section">
        <div className="how-inner">
          <p style={{ textAlign:'center', fontSize:11, fontWeight:800, color:'#6366f1', textTransform:'uppercase', letterSpacing:'0.12em', marginBottom:16 }}>How it works</p>
          <h2 style={{ fontFamily:"'Fraunces',serif", fontSize:'clamp(32px,5vw,48px)', fontWeight:900, color:'#f8fafc', textAlign:'center', letterSpacing:'-0.03em', margin:'0 auto', maxWidth:600, lineHeight:1.1 }}>
            Three steps to private payroll
          </h2>

          <div className="how-grid">
            {[
              {
                n: '01', title: 'Wrap Your USDC',
                desc: 'Convert plain USDC to cUSDC on the Privacy Bridge. Your balance is encrypted under Zama\'s FHE scheme and stored on-chain.',
                icon: (
                  <svg width="20" height="20" fill="none" stroke="#818cf8" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                  </svg>
                ),
              },
              {
                n: '02', title: 'Fund the Treasury',
                desc: 'Transfer cUSDC from your wallet into the payroll contract. The treasury holds funds without revealing how much belongs to whom.',
                icon: (
                  <svg width="20" height="20" fill="none" stroke="#818cf8" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8V7m0 1v8m0 0v1"/>
                  </svg>
                ),
              },
              {
                n: '03', title: 'Distribute Encrypted',
                desc: 'Run a single or batch payroll. Each salary is FHE-encrypted before the transaction is signed — only the recipient can decrypt their amount.',
                icon: (
                  <svg width="20" height="20" fill="none" stroke="#818cf8" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M13 7l5 5m0 0l-5 5m5-5H6"/>
                  </svg>
                ),
              },
            ].map(({ n, title, desc, icon }) => (
              <div className="how-step" key={n}>
                <div className="how-num">{n}</div>
                <h3 className="how-title">{title}</h3>
                <p className="how-desc">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          CTA
      ══════════════════════════════════════════════════════════════════════ */}
      <section className="cta-section">
        <div className="cta-glow" />
        <h2 className="cta-title">Ready to encrypt your payroll?</h2>
        <p className="cta-sub">
          Connect your wallet and run your first confidential payment in under two minutes.
        </p>
        <div style={{ display:'flex', gap:12, justifyContent:'center', flexWrap:'wrap', position:'relative' }}>
          <Link to="/dashboard" className="btn-primary" style={{ fontSize:16, padding:'16px 32px', borderRadius:16 }}>
            Get Started — It's Free
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 7l5 5m0 0l-5 5m5-5H6"/>
            </svg>
          </Link>
          <Link to="/wrapusdc" className="btn-ghost" style={{ fontSize:16, padding:'16px 32px', borderRadius:16 }}>
            Privacy Bridge
          </Link>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════
          TRUST LOGOS
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="trust-section">
        <p className="trust-label">Trusted by private teams everywhere</p>
        <div className="trust-logos">
          {['CRYPTO-CORP', 'NODE-FLOW', 'ZAMA-LABS', 'BLOCK-PAY', 'DEFI-PAY'].map(name => (
            <span className="trust-logo" key={name}>{name}</span>
          ))}
        </div>
      </div>

    </div>
  );
};

export default Home;