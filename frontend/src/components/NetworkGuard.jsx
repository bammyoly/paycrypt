import React from 'react';
import { useAccount, useSwitchChain } from 'wagmi';
import { sepolia } from 'wagmi/chains';

const NetworkGuard = ({ children }) => {
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  // If not connected, we usually let them see the page (or show a "Connect Wallet" state)
  // But if connected and on the WRONG chain, we block the UI.
  if (isConnected && chainId !== sepolia.id) {
    return (
      <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-6">
        <div className="bg-white w-full max-w-md rounded-[2.5rem] p-10 text-center shadow-2xl animate-in fade-in zoom-in duration-300">
          <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Switch Network</h2>
          <p className="text-slate-500 mb-8 text-sm leading-relaxed">
            UniPay uses <span className="font-bold text-slate-700">Zama FHE</span> which is currently optimized for the Sepolia Testnet. Please switch networks to continue.
          </p>

          <button 
            onClick={() => switchChain({ chainId: sepolia.id })}
            disabled={isPending}
            className="w-full bg-blue-600 text-white py-4 rounded-2xl font-bold text-lg hover:bg-blue-700 transition-all shadow-xl shadow-blue-100 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isPending ? (
              <>
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                Check Wallet...
              </>
            ) : (
              'Switch to Sepolia'
            )}
          </button>
          
          <p className="mt-6 text-[11px] text-slate-400 uppercase tracking-widest font-bold">
            Secure Encryption Environment
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default NetworkGuard;