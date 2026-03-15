import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAccount, useSwitchChain, useDisconnect } from 'wagmi';
import { sepolia } from 'wagmi/chains';
import { useConnectModal } from '@rainbow-me/rainbowkit';

const Navbar = () => {
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [isScrolled, setIsScrolled]         = useState(false);

  const { isConnected, chainId, address } = useAccount();
  const { switchChain }                   = useSwitchChain();
  const { openConnectModal }              = useConnectModal();
  const { disconnect }                    = useDisconnect();
  const [showWalletMenu, setShowWalletMenu] = useState(false);
  const location                          = useLocation();

  // Force Sepolia
  useEffect(() => {
    if (isConnected && chainId !== sepolia.id) {
      switchChain({ chainId: sepolia.id });
    }
  }, [isConnected, chainId, switchChain]);

  // Lock body scroll when mobile menu open
  useEffect(() => {
    document.body.style.overflow = showMobileMenu ? 'hidden' : 'auto';
    return () => { document.body.style.overflow = 'auto'; };
  }, [showMobileMenu]);

  // Scroll detection
  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close mobile menu on route change
  useEffect(() => { setShowMobileMenu(false); }, [location.pathname]);

  const isActive = (path) => location.pathname === path;

  const shortenAddr = (a) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '';

  const navLinks = [
    { path: '/',          label: 'Home'        },
    { path: '/dashboard', label: 'Dashboard'   },
    { path: '/wrapusdc',  label: 'Privacy Bridge' },
    { path: '/payments',  label: 'Payments'    },
  ];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');
        .nav-root { font-family: 'DM Sans', sans-serif; }
        .nav-link {
          position: relative; font-size: 13.5px; font-weight: 600;
          color: #475569; text-decoration: none; padding: 6px 2px;
          transition: color 0.2s;
        }
        .nav-link::after {
          content: ''; position: absolute; bottom: -2px; left: 0; right: 0;
          height: 2px; border-radius: 2px; background: #4338ca;
          transform: scaleX(0); transition: transform 0.2s ease;
        }
        .nav-link:hover { color: #4338ca; }
        .nav-link:hover::after { transform: scaleX(1); }
        .nav-link.active { color: #4338ca; font-weight: 700; }
        .nav-link.active::after { transform: scaleX(1); }
        .login-btn {
          display: inline-flex; align-items: center; gap: 7px;
          background: #4338ca; color: #fff; font-size: 13px; font-weight: 700;
          border: none; border-radius: 22px; padding: 9px 20px; cursor: pointer;
          box-shadow: 0 2px 10px rgba(67,56,202,0.28); transition: background 0.18s, box-shadow 0.18s, transform 0.15s;
          text-decoration: none; white-space: nowrap;
        }
        .login-btn:hover { background: #3730a3; box-shadow: 0 4px 16px rgba(67,56,202,0.38); transform: translateY(-1px); }
        .wallet-chip {
          display: inline-flex; align-items: center; gap: 8px;
          background: #f8fafc; border: 1.5px solid #e2e8f0;
          border-radius: 22px; padding: 7px 14px; font-size: 13px; font-weight: 700;
          color: #334155; cursor: default;
        }
        .wallet-dot { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; animation: pulse-dot 2s ease-in-out infinite; }
        @keyframes pulse-dot { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.6;transform:scale(1.2)} }
        .hamburger-btn { background: none; border: 1.5px solid #e2e8f0; border-radius: 10px; padding: 7px 9px; cursor: pointer; display: flex; flex-direction: column; gap: 4px; }
        .hamburger-btn span { display: block; width: 18px; height: 2px; background: #475569; border-radius: 2px; transition: all 0.25s; }
        .mobile-overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.45); backdrop-filter: blur(4px); z-index: 89; }
        .mobile-drawer {
          position: fixed; top: 0; right: 0; height: 100%; width: min(320px, 88vw);
          background: #fff; z-index: 90; padding: 28px 28px 40px;
          box-shadow: -8px 0 40px rgba(0,0,0,0.12);
          transition: transform 0.35s cubic-bezier(0.32,0.72,0,1);
          display: flex; flex-direction: column;
        }
        .mobile-drawer.closed { transform: translateX(100%); }
        .mobile-drawer.open { transform: translateX(0); }
        .mobile-nav-link {
          display: flex; align-items: center; gap: 10px;
          font-size: 16px; font-weight: 700; color: #334155;
          padding: 14px 0; text-decoration: none;
          border-bottom: 1px solid #f1f5f9; transition: color 0.15s;
        }
        .mobile-nav-link.active { color: #4338ca; }
        .mobile-nav-link:hover { color: #4338ca; }
        .mobile-nav-link:last-of-type { border-bottom: none; }
        .wallet-menu {
          position: absolute; top: calc(100% + 8px); right: 0;
          background: #fff; border: 1.5px solid #e2e8f0; border-radius: 14px;
          box-shadow: 0 8px 32px rgba(0,0,0,0.1); padding: 6px; min-width: 200px;
          z-index: 200; animation: fadeDown 0.15s ease;
        }
        @keyframes fadeDown { from{opacity:0;transform:translateY(-6px)} to{opacity:1;transform:translateY(0)} }
        .wallet-menu-item {
          display: flex; align-items: center; gap: 10px; width: 100%;
          padding: 10px 12px; border-radius: 10px; border: none; background: none;
          font-size: 13px; font-weight: 600; color: #334155; cursor: pointer;
          text-align: left; transition: background 0.15s;
        }
        .wallet-menu-item:hover { background: #f8fafc; }
        .wallet-menu-item.danger { color: #dc2626; }
        .wallet-menu-item.danger:hover { background: #fef2f2; }
        .wallet-chip-btn { cursor: pointer; border: 1.5px solid #e2e8f0; background: #f8fafc; border-radius: 22px; padding: 7px 14px; display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: #334155; transition: border-color 0.15s, box-shadow 0.15s; }
        .wallet-chip-btn:hover { border-color: #c7d2fe; box-shadow: 0 2px 8px rgba(67,56,202,0.1); }
      `}</style>

      <div className="nav-root" style={{
        position: 'fixed', top: 0, left: 0, width: '100%', zIndex: 80,
        transition: 'all 0.3s',
        background: isScrolled ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.7)',
        backdropFilter: 'blur(12px)',
        borderBottom: isScrolled ? '1px solid #e8eaf0' : '1px solid transparent',
        boxShadow: isScrolled ? '0 2px 16px rgba(0,0,0,0.06)' : 'none',
      }}>
        {/* Wrong network banner */}
        {isConnected && chainId !== sepolia.id && (
          <div style={{ background: '#dc2626', color: '#fff', fontSize: 11, fontWeight: 800, textAlign: 'center', padding: '5px 0', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            ⚠ Wrong network — please switch to Sepolia
          </div>
        )}

        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 64 }}>

          {/* Logo */}
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 9, textDecoration: 'none' }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg,#4338ca,#6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(67,56,202,0.35)' }}>
              <svg width="18" height="18" fill="none" stroke="#fff" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
              </svg>
            </div>
            <span style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.03em' }}>Paycrypt</span>
          </Link>

          {/* Desktop nav links */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: 28 }} className="desktop-nav">
            {navLinks.map(({ path, label }) => (
              <Link key={path} to={path} className={`nav-link${isActive(path) ? ' active' : ''}`}>
                {label}
              </Link>
            ))}
          </nav>

          {/* Right side — wallet / login */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {isConnected ? (
              <div style={{ position: 'relative' }}>
                <button className="wallet-chip-btn" onClick={() => setShowWalletMenu(v => !v)}>
                  <span className="wallet-dot" />
                  <span style={{ fontFamily: 'DM Mono, monospace', fontSize: 12 }}>{shortenAddr(address)}</span>
                  <svg width="12" height="12" fill="none" stroke="#94a3b8" viewBox="0 0 24 24" style={{ transition: 'transform 0.2s', transform: showWalletMenu ? 'rotate(180deg)' : 'none' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7"/>
                  </svg>
                </button>
                {showWalletMenu && (
                  <>
                    <div style={{ position:'fixed', inset:0, zIndex:199 }} onClick={() => setShowWalletMenu(false)} />
                    <div className="wallet-menu">
                      <div style={{ padding: '8px 12px 10px', borderBottom: '1px solid #f1f5f9', marginBottom: 4 }}>
                        <p style={{ fontSize: 10, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 3px' }}>Connected wallet</p>
                        <p style={{ fontFamily: 'DM Mono, monospace', fontSize: 12, color: '#334155', fontWeight: 600, margin: 0, wordBreak: 'break-all' }}>{address}</p>
                        <p style={{ fontSize: 11, color: '#22c55e', fontWeight: 700, margin: '3px 0 0' }}>● Sepolia Testnet</p>
                      </div>
                      <button className="wallet-menu-item" onClick={() => { navigator.clipboard.writeText(address); setShowWalletMenu(false); }}>
                        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
                        </svg>
                        Copy address
                      </button>
                      <a className="wallet-menu-item" href={`https://sepolia.etherscan.io/address/${address}`} target="_blank" rel="noopener noreferrer" onClick={() => setShowWalletMenu(false)} style={{ textDecoration: 'none' }}>
                        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/>
                        </svg>
                        View on Etherscan
                      </a>
                      <button className="wallet-menu-item danger" onClick={() => { disconnect(); setShowWalletMenu(false); }}>
                        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/>
                        </svg>
                        Disconnect
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <button className="login-btn" onClick={openConnectModal}>
                <svg width="14" height="14" fill="none" stroke="#fff" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"/>
                </svg>
                Login
              </button>
            )}

            {/* Hamburger */}
            <button className="hamburger-btn mobile-only" onClick={() => setShowMobileMenu(true)}
              style={{ display: 'none' }} aria-label="Open menu">
              <span /><span /><span />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {showMobileMenu && <div className="mobile-overlay" onClick={() => setShowMobileMenu(false)} />}
      <div className={`mobile-drawer ${showMobileMenu ? 'open' : 'closed'}`}>
        {/* Drawer header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 32 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, background: 'linear-gradient(135deg,#4338ca,#6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="15" height="15" fill="none" stroke="#fff" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
              </svg>
            </div>
            <span style={{ fontWeight: 800, fontSize: 16, color: '#0f172a' }}>Paycrypt</span>
          </div>
          <button onClick={() => setShowMobileMenu(false)}
            style={{ width: 32, height: 32, borderRadius: '50%', border: '1.5px solid #e2e8f0', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <svg width="14" height="14" fill="none" stroke="#475569" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {/* Mobile nav links */}
        <nav style={{ flex: 1 }}>
          {navLinks.map(({ path, label }) => {
            const active = isActive(path);
            return (
              <Link key={path} to={path} className={`mobile-nav-link${active ? ' active' : ''}`}
                onClick={() => setShowMobileMenu(false)}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: active ? '#4338ca' : '#e2e8f0', transition: 'background 0.2s' }} />
                {label}
                {active && (
                  <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 800, color: '#4338ca', background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: 10, padding: '2px 8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Current
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Mobile wallet / login */}
        <div style={{ marginTop: 24, paddingTop: 24, borderTop: '1px solid #f1f5f9' }}>
          {isConnected ? (
            <div style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', borderRadius: 14, padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="wallet-dot" />
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#22c55e' }}>Connected</span>
                </div>
                <button onClick={() => { disconnect(); setShowMobileMenu(false); }}
                  style={{ fontSize: 11, fontWeight: 700, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: '3px 10px', cursor: 'pointer' }}>
                  Disconnect
                </button>
              </div>
              <p style={{ fontFamily: 'DM Mono, monospace', fontSize: 12, color: '#334155', fontWeight: 600, margin: 0, wordBreak: 'break-all' }}>
                {address}
              </p>
              <p style={{ fontSize: 11, color: '#94a3b8', margin: '4px 0 0', fontWeight: 500 }}>
                Sepolia Testnet
              </p>
            </div>
          ) : (
            <button className="login-btn" onClick={() => { openConnectModal?.(); setShowMobileMenu(false); }}
              style={{ width: '100%', justifyContent: 'center', borderRadius: 14, padding: '14px' }}>
              <svg width="16" height="16" fill="none" stroke="#fff" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"/>
              </svg>
              Login to Paycrypt
            </button>
          )}
        </div>
      </div>

      {/* Responsive styles for the hamburger visibility */}
      <style>{`
        @media (max-width: 768px) {
          .desktop-nav { display: none !important; }
          .mobile-only { display: flex !important; }
        }
        @media (min-width: 769px) {
          .mobile-only { display: none !important; }
        }
      `}</style>
    </>
  );
};

export default Navbar;