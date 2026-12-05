import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ConnectionProvider, WalletProvider, useWallet } from '@solana/wallet-adapter-react';
import { WalletModalProvider, useWalletModal } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { clusterApiUrl } from '@solana/web3.js';
import { WalletBalances } from '../types/trading';

const STORAGE_BALANCES_KEY = 'pulse_terminal_balances_v1';
const STORAGE_DEMO_WALLET_KEY = 'pulse_demo_wallet_connected_v1';

interface PulseWalletContextValue {
  address: string | null;
  isConnected: boolean;
  isDemoSession: boolean;
  walletLabel: string;
  balances: WalletBalances;
  isRefreshingBalances: boolean;
  openConnectModal: () => void;
  connectDemoWallet: () => void;
  disconnectWallet: () => Promise<void>;
  refreshOnChainBalances: () => Promise<void>;
  depositFunds: (asset: 'SOL' | 'USDC', amount: number) => void;
  withdrawFunds: (asset: 'SOL' | 'USDC', amount: number, destination: string) => void;
  transferFunds: (asset: 'SOL' | 'USDC', amount: number, recipient: string) => void;
  applySwapBalances: (fromAsset: 'SOL' | 'USDC', fromAmount: number, toAmount: number) => void;
  adjustUsdcBalance: (delta: number) => void;
}

const PulseWalletContext = createContext<PulseWalletContextValue | null>(null);

const DEMO_PUBKEY = 'PuLsE9xK4mN8vQr7wT2yBz6cDf3hJk5Lp9Mn2St4Vw8X';

function loadInitialBalances(): WalletBalances {
  try {
    const raw = localStorage.getItem(STORAGE_BALANCES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WalletBalances>;
      return {
        sol: typeof parsed.sol === 'number' && Number.isFinite(parsed.sol) ? parsed.sol : 12.5,
        usdc: typeof parsed.usdc === 'number' && Number.isFinite(parsed.usdc) ? parsed.usdc : 2500,
        onChainSol: null,
        onChainUsdc: null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { sol: 12.5, usdc: 2500, onChainSol: null, onChainUsdc: null };
}

function PulseWalletStateBridge({ children }: { children: React.ReactNode }) {
  const { publicKey, connected, wallet, disconnect } = useWallet();
  const { setVisible } = useWalletModal();

  const [demoConnected, setDemoConnected] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_DEMO_WALLET_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [balances, setBalances] = useState<WalletBalances>(loadInitialBalances);
  const [isRefreshingBalances, setIsRefreshingBalances] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_BALANCES_KEY,
        JSON.stringify({ sol: balances.sol, usdc: balances.usdc })
      );
    } catch {
      // ignore
    }
  }, [balances.sol, balances.usdc]);

  const realAddress = publicKey ? publicKey.toBase58() : null;
  const address = realAddress || (demoConnected ? DEMO_PUBKEY : null);
  const isConnected = Boolean(connected && realAddress) || demoConnected;
  const isDemoSession = !connected && demoConnected;

  const walletLabel = useMemo(() => {
    if (connected && wallet?.adapter?.name) return wallet.adapter.name;
    if (demoConnected) return 'Pulse Demo Wallet';
    return 'Connect Wallet';
  }, [connected, wallet, demoConnected]);

  const refreshOnChainBalances = useCallback(async () => {
    if (!realAddress) return;
    setIsRefreshingBalances(true);
    try {
      const res = await fetch(`/api/solana/balances/${encodeURIComponent(realAddress)}`);
      if (res.ok) {
        const data = (await res.json()) as { sol: number; usdc: number };
        setBalances((prev) => ({
          ...prev,
          onChainSol: Number.isFinite(data.sol) ? data.sol : prev.onChainSol,
          onChainUsdc: Number.isFinite(data.usdc) ? data.usdc : prev.onChainUsdc,
        }));
      }
    } catch {
      // keep previous balances
    } finally {
      setIsRefreshingBalances(false);
    }
  }, [realAddress]);

  useEffect(() => {
    if (realAddress) {
      refreshOnChainBalances();
    }
  }, [realAddress, refreshOnChainBalances]);

  const openConnectModal = useCallback(() => {
    setVisible(true);
  }, [setVisible]);

  const connectDemoWallet = useCallback(() => {
    setDemoConnected(true);
    try {
      localStorage.setItem(STORAGE_DEMO_WALLET_KEY, 'true');
    } catch {
      // ignore
    }
  }, []);

  const disconnectWallet = useCallback(async () => {
    if (connected) {
      try {
        await disconnect();
      } catch {
        // ignore adapter disconnect errors
      }
    }
    setDemoConnected(false);
    try {
      localStorage.removeItem(STORAGE_DEMO_WALLET_KEY);
    } catch {
      // ignore
    }
  }, [connected, disconnect]);

  const depositFunds = useCallback((asset: 'SOL' | 'USDC', amount: number) => {
    if (amount <= 0 || !Number.isFinite(amount)) return;
    setBalances((prev) => ({
      ...prev,
      sol: asset === 'SOL' ? prev.sol + amount : prev.sol,
      usdc: asset === 'USDC' ? prev.usdc + amount : prev.usdc,
    }));
  }, []);

  const withdrawFunds = useCallback((asset: 'SOL' | 'USDC', amount: number, _destination: string) => {
    if (amount <= 0 || !Number.isFinite(amount)) return;
    setBalances((prev) => ({
      ...prev,
      sol: asset === 'SOL' ? Math.max(0, prev.sol - amount) : prev.sol,
      usdc: asset === 'USDC' ? Math.max(0, prev.usdc - amount) : prev.usdc,
    }));
  }, []);

  const transferFunds = useCallback((asset: 'SOL' | 'USDC', amount: number, _recipient: string) => {
    if (amount <= 0 || !Number.isFinite(amount)) return;
    setBalances((prev) => ({
      ...prev,
      sol: asset === 'SOL' ? Math.max(0, prev.sol - amount) : prev.sol,
      usdc: asset === 'USDC' ? Math.max(0, prev.usdc - amount) : prev.usdc,
    }));
  }, []);

  const applySwapBalances = useCallback(
    (fromAsset: 'SOL' | 'USDC', fromAmount: number, toAmount: number) => {
      setBalances((prev) => {
        if (fromAsset === 'SOL') {
          return {
            ...prev,
            sol: Math.max(0, prev.sol - fromAmount),
            usdc: prev.usdc + toAmount,
          };
        }
        return {
          ...prev,
          usdc: Math.max(0, prev.usdc - fromAmount),
          sol: prev.sol + toAmount,
        };
      });
    },
    []
  );

  const adjustUsdcBalance = useCallback((delta: number) => {
    setBalances((prev) => ({
      ...prev,
      usdc: Math.max(0, Number((prev.usdc + delta).toFixed(2))),
    }));
  }, []);

  const value = useMemo<PulseWalletContextValue>(
    () => ({
      address,
      isConnected,
      isDemoSession,
      walletLabel,
      balances,
      isRefreshingBalances,
      openConnectModal,
      connectDemoWallet,
      disconnectWallet,
      refreshOnChainBalances,
      depositFunds,
      withdrawFunds,
      transferFunds,
      applySwapBalances,
      adjustUsdcBalance,
    }),
    [
      address,
      isConnected,
      isDemoSession,
      walletLabel,
      balances,
      isRefreshingBalances,
      openConnectModal,
      connectDemoWallet,
      disconnectWallet,
      refreshOnChainBalances,
      depositFunds,
      withdrawFunds,
      transferFunds,
      applySwapBalances,
      adjustUsdcBalance,
    ]
  );

  return <PulseWalletContext.Provider value={value}>{children}</PulseWalletContext.Provider>;
}

export function SolanaWalletProvider({ children }: { children: React.ReactNode }) {
  const endpoint = useMemo(() => clusterApiUrl('mainnet-beta'), []);
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    []
  );

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={false}>
        <WalletModalProvider>
          <PulseWalletStateBridge>{children}</PulseWalletStateBridge>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export function usePulseWallet(): PulseWalletContextValue {
  const ctx = useContext(PulseWalletContext);
  if (!ctx) {
    throw new Error('usePulseWallet must be used inside SolanaWalletProvider');
  }
  return ctx;
}
