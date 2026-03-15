import React from 'react';
import { Link } from 'react-router-dom';

const Footer = () => {
  const year = new Date().getFullYear();

  const links = {
    Product: [
      { label: 'Dashboard',      to: '/dashboard'  },
      { label: 'Make a Payment', to: '/payments'   },
      { label: 'Privacy Bridge', to: '/wrapusdc'   },
      { label: 'Transaction History', to: '/dashboard' },
    ],
    Resources: [
      { label: 'Zama FHE Docs',    href: 'https://docs.zama.ai/fhevm', ext: true },
      { label: 'Sepolia Faucet',   href: 'https://sepoliafaucet.com',   ext: true },
      { label: 'Etherscan Sepolia',href: 'https://sepolia.etherscan.io',ext: true },
      { label: 'RainbowKit',       href: 'https://www.rainbowkit.com',  ext: true },
    ],
    Company: [
      { label: 'About',   to: '/' },
      { label: 'Support', to: '/' },
      { label: 'Privacy', to: '/' },
      { label: 'Terms',   to: '/' },
    ],
  };

  return (
    <footer style={{ background: '#06040f', fontFamily: "'DM Sans', sans-serif", borderTop: '1px solid rgba(255,255,255,0.06)' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Fraunces:wght@700;900&display=swap');
        .footer-link { color: #64748b; font-size: 13.5px; font-weight: 500; text-decoration: none; transition: color 0.18s; line-height: 1; }
        .footer-link:hover { color: #c7d2fe; }
        .footer-social { width: 36px; height: 36px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.03); display: flex; align-items: center; justify-content: center; text-decoration: none; transition: background 0.18s, border-color 0.18s; }
        .footer-social:hover { background: rgba(99,102,241,0.15); border-color: rgba(99,102,241,0.3); }
        .footer-badge { display: inline-flex; align-items: center; gap: 6px; background: rgba(34,197,94,0.08); border: 1px solid rgba(34,197,94,0.15); border-radius: 20px; padding: 4px 12px; font-size: 11px; font-weight: 700; color: #22c55e; }
        .footer-badge-dot { width: 5px; height: 5px; border-radius: 50%; background: #22c55e; animation: fp 2s ease-in-out infinite; }
        @keyframes fp { 0%,100%{opacity:1} 50%{opacity:0.4} }
        @media (max-width: 768px) {
          .footer-top { flex-direction: column !important; gap: 40px !important; }
          .footer-cols { grid-template-columns: 1fr 1fr !important; }
        }
      `}</style>

      {/* Main footer body */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '64px 24px 48px' }}>
        <div className="footer-top" style={{ display: 'flex', justifyContent: 'space-between', gap: 48, marginBottom: 56 }}>

          {/* Brand column */}
          <div style={{ maxWidth: 280 }}>
            {/* Logo */}
            <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 9, textDecoration: 'none', marginBottom: 16 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg,#4338ca,#6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 12px rgba(67,56,202,0.4)' }}>
                <svg width="17" height="17" fill="none" stroke="#fff" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                </svg>
              </div>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#f8fafc', letterSpacing: '-0.03em', fontFamily: "'Fraunces', serif" }}>Paycrypt</span>
            </Link>

            <p style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.7, margin: '0 0 20px' }}>
              Confidential payroll infrastructure built on Zama's Fully Homomorphic Encryption. Salaries processed without ever being exposed.
            </p>

            <div className="footer-badge" style={{ marginBottom: 24 }}>
              <span className="footer-badge-dot" />
              Sepolia Testnet Live
            </div>

            {/* Social icons */}
            <div style={{ display: 'flex', gap: 8 }}>
              <a href="https://github.com" target="_blank" rel="noopener noreferrer" className="footer-social" aria-label="GitHub">
                <svg width="16" height="16" fill="#94a3b8" viewBox="0 0 24 24">
                  <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 21.795 24 17.295 24 12c0-6.63-5.37-12-12-12z"/>
                </svg>
              </a>
              <a href="https://twitter.com" target="_blank" rel="noopener noreferrer" className="footer-social" aria-label="Twitter/X">
                <svg width="15" height="15" fill="#94a3b8" viewBox="0 0 24 24">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
              </a>
              <a href="https://discord.com" target="_blank" rel="noopener noreferrer" className="footer-social" aria-label="Discord">
                <svg width="16" height="16" fill="#94a3b8" viewBox="0 0 24 24">
                  <path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.03z"/>
                </svg>
              </a>
            </div>
          </div>

          {/* Link columns */}
          <div className="footer-cols" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 140px)', gap: '0 48px' }}>
            {Object.entries(links).map(([section, items]) => (
              <div key={section}>
                <p style={{ fontSize: 11, fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 0 16px' }}>
                  {section}
                </p>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {items.map(({ label, to, href, ext }) => (
                    <li key={label}>
                      {ext ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="footer-link"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {label}
                          <svg width="10" height="10" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ opacity: 0.5 }}>
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/>
                          </svg>
                        </a>
                      ) : (
                        <Link to={to} className="footer-link">{label}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Divider */}
        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', marginBottom: 28 }} />

        {/* Bottom bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <p style={{ fontSize: 12, color: '#334155', margin: 0 }}>
            © {year} Paycrypt. Built with{' '}
            <span style={{ color: '#6366f1', fontWeight: 700 }}>Zama FHEVM</span>
            {' '}on Ethereum Sepolia.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            {['Privacy Policy', 'Terms of Service', 'Cookie Policy'].map(label => (
              <a key={label} href="#" className="footer-link" style={{ fontSize: 12 }}>{label}</a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;