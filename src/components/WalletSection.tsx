import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Check,
  Copy,
  LogOut,
  RefreshCw,
  Send,
  Wallet,
} from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import { shortenAddress } from '../lib/format';
import { JupiterQuoteResponse } from '../types/trading';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

type WalletActionTab = 'convert' | 'deposit' | 'withdraw' | 'transfer';

interface WalletSectionProps {
  solMarkPrice?: number;
  compact?: boolean;
  onClose?: () => void;
}

export function WalletSection({ solMarkPrice = 60, compact = false, onClose }: WalletSectionProps) {
  const {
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
  } = usePulseWallet();

  const [actionTab, setActionTab] = useState<WalletActionTab>('convert');
  const [copiedAddr, setCopiedAddr] = useState(false);

  // Convert (USDC <-> SOL via Jupiter)
  const [swapDirection, setSwapDirection] = useState<'USDC_TO_SOL' | 'SOL_TO_USDC'>('USDC_TO_SOL');
  const [swapAmountStr, setSwapAmountStr] = useState('100');
  const [quote, setQuote] = useState<JupiterQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Deposit / Withdraw / Transfer
  const [assetChoice, setAssetChoice] = useState<'USDC' | 'SOL'>('USDC');
  const [txAmountStr, setTxAmountStr] = useState('250');
  const [targetAddress, setTargetAddress] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const swapAmount = Math.max(0, Number(swapAmountStr) || 0);

  useEffect(() => {
    if (actionTab !== 'convert' || swapAmount <= 0) {
      setQuote(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const inputMint = swapDirection === 'USDC_TO_SOL' ? USDC_MINT : SOL_MINT;
        const outputMint = swapDirection === 'USDC_TO_SOL' ? SOL_MINT : USDC_MINT;
        const decimals = swapDirection === 'USDC_TO_SOL' ? 1_000_000 : 1_000_000_000;
        const rawAmount = Math.floor(swapAmount * decimals);
        if (rawAmount <= 0) return;

        const res = await fetch(
          `/api/jupiter/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${rawAmount}&slippageBps=50`
        );
        if (!res.ok) throw new Error('Jupiter quote unavailable');
        const data = (await res.json()) as JupiterQuoteResponse;
        if (!cancelled) setQuote(data);
      } catch (err) {
        if (!cancelled) {
          setQuoteError(err instanceof Error ? err.message : 'Unable to fetch quote');
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [actionTab, swapAmount, swapDirection]);

  const estimatedOut = quote
    ? Number(quote.outAmount) / (swapDirection === 'USDC_TO_SOL' ? 1_000_000_000 : 1_000_000)
    : swapDirection === 'USDC_TO_SOL'
      ? solMarkPrice > 0
        ? swapAmount / solMarkPrice
        : 0
      : swapAmount * solMarkPrice;

  const totalUsdValue = balances.usdc + balances.sol * solMarkPrice;

  const handleCopyAddress = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleExecuteSwap = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (swapAmount <= 0) return;

    const fromAsset = swapDirection === 'USDC_TO_SOL' ? 'USDC' : 'SOL';
    const available = fromAsset === 'USDC' ? balances.usdc : balances.sol;
    if (swapAmount > available) {
      setFeedback(`Insufficient ${fromAsset} balance.`);
      return;
    }

    applySwapBalances(fromAsset, swapAmount, estimatedOut);
    setFeedback(
      `Converted ${swapAmount.toFixed(fromAsset === 'SOL' ? 3 : 2)} ${fromAsset} → ${estimatedOut.toFixed(
        fromAsset === 'USDC' ? 4 : 2
      )} ${fromAsset === 'USDC' ? 'SOL' : 'USDC'} via Jupiter.`
    );
  };

  const handleDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(txAmountStr) || 0);
    if (amt <= 0) return;
    depositFunds(assetChoice, amt);
    setFeedback(`Deposited ${amt} ${assetChoice} into Pulse margin account.`);
  };

  const handleWithdrawOrTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(txAmountStr) || 0);
    if (amt <= 0) return;
    const avail = assetChoice === 'USDC' ? balances.usdc : balances.sol;
    if (amt > avail) {
      setFeedback(`Insufficient ${assetChoice} balance.`);
      return;
    }
    const dest = targetAddress.trim() || 'External Solana Wallet';
    if (actionTab === 'withdraw') {
      withdrawFunds(assetChoice, amt, dest);
      setFeedback(`Withdrew ${amt} ${assetChoice} to ${shortenAddress(dest, 6)}.`);
    } else {
      transferFunds(assetChoice, amt, dest);
      setFeedback(`Transferred ${amt} ${assetChoice} to ${shortenAddress(dest, 6)}.`);
    }
    setTargetAddress('');
  };

  return (
    <div className={compact ? '' : 'max-w-4xl mx-auto'}>
      {/* Wallet Header Card */}
      <div className="rounded-xl p-6 pulse-surface">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Wallet className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>{walletLabel}</span>
              {isConnected && address && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="inline-flex items-center gap-1 font-mono hover:underline cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span>{shortenAddress(address, 6)}</span>
                    {copiedAddr ? (
                      <Check className="w-3 h-3" style={{ color: 'var(--long)' }} />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </>
              )}
            </div>
            <div className="text-3xl font-mono font-bold tabular-nums mt-1.5" style={{ color: 'var(--text-primary)' }}>
              ${totalUsdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isConnected ? (
              <>
                {!isDemoSession && (
                  <button
                    type="button"
                    onClick={refreshOnChainBalances}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-hairline)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingBalances ? 'animate-spin' : ''}`} />
                    <span>Sync RPC</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={disconnectWallet}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--short-soft)',
                    color: 'var(--short)',
                  }}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openConnectModal}
                  className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  Connect Wallet
                </button>
                <button
                  type="button"
                  onClick={connectDemoWallet}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Demo Wallet
                </button>
              </div>
            )}
          </div>
        </div>

        {/* SOL & USDC Balance Strip */}
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5 pt-4"
          style={{ borderTop: '1px solid var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                USDC Balance
              </div>
              <div className="text-xl font-mono font-semibold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                ${balances.usdc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            {balances.onChainUsdc !== null && (
              <div className="text-right text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                On-chain: {balances.onChainUsdc.toFixed(2)} USDC
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                SOL Balance
              </div>
              <div className="text-xl font-mono font-semibold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {balances.sol.toFixed(4)} SOL
              </div>
            </div>
            {balances.onChainSol !== null && (
              <div className="text-right text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                On-chain: {balances.onChainSol.toFixed(4)} SOL
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Action Tabs: Convert, Deposit, Withdraw, Transfer */}
      <div className="rounded-xl p-6 mt-4 pulse-surface">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
          {[
            { id: 'convert' as const, label: 'Convert', Icon: ArrowLeftRight },
            { id: 'deposit' as const, label: 'Deposit', Icon: ArrowDownToLine },
            { id: 'withdraw' as const, label: 'Withdraw', Icon: ArrowUpFromLine },
            { id: 'transfer' as const, label: 'Transfer', Icon: Send },
          ].map(({ id, label, Icon }) => {
            const active = actionTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActionTab(id);
                  setFeedback(null);
                }}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-elevated)',
                  color: active ? 'var(--accent-ink)' : 'var(--text-secondary)',
                  border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {actionTab === 'convert' ? (
          <form onSubmit={handleExecuteSwap} className="space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>
                Jupiter Aggregator Swap ({swapDirection === 'USDC_TO_SOL' ? 'USDC → SOL' : 'SOL → USDC'})
              </span>
              <button
                type="button"
                onClick={() =>
                  setSwapDirection((d) => (d === 'USDC_TO_SOL' ? 'SOL_TO_USDC' : 'USDC_TO_SOL'))
                }
                className="inline-flex items-center gap-1.5 font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Flip Pair</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                className="rounded-xl p-3.5"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex justify-between text-[11px] mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  <span>You Pay ({swapDirection === 'USDC_TO_SOL' ? 'USDC' : 'SOL'})</span>
                  <span className="font-mono">
                    Bal:{' '}
                    {swapDirection === 'USDC_TO_SOL'
                      ? `${balances.usdc.toFixed(2)} USDC`
                      : `${balances.sol.toFixed(3)} SOL`}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={swapAmountStr}
                  onChange={(e) => setSwapAmountStr(e.target.value)}
                  className="w-full bg-transparent text-xl font-mono font-bold tabular-nums focus:outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>

              <div
                className="rounded-xl p-3.5"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex justify-between text-[11px] mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  <span>You Receive ({swapDirection === 'USDC_TO_SOL' ? 'SOL' : 'USDC'})</span>
                  <span className="font-mono">{quoteLoading ? 'Quoting...' : 'Jupiter Quote'}</span>
                </div>
                <div className="text-xl font-mono font-bold tabular-nums" style={{ color: 'var(--long)' }}>
                  {estimatedOut.toFixed(swapDirection === 'USDC_TO_SOL' ? 4 : 2)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              <span>
                Rate: 1 SOL ≈{' '}
                {swapAmount > 0 && estimatedOut > 0
                  ? `$${(swapDirection === 'USDC_TO_SOL'
                      ? swapAmount / estimatedOut
                      : estimatedOut / swapAmount
                    ).toFixed(2)}`
                  : `$${solMarkPrice.toFixed(2)}`}
              </span>
              {quote && (
                <span>
                  Impact {Number(quote.priceImpactPct || 0).toFixed(4)}%
                  {quote.routePlan?.[0]?.swapInfo?.label
                    ? ` · via ${quote.routePlan[0].swapInfo.label}`
                    : ''}
                </span>
              )}
              {quoteError && <span style={{ color: 'var(--short)' }}>{quoteError}</span>}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              Convert via Jupiter
            </button>
          </form>
        ) : (
          <form
            onSubmit={actionTab === 'deposit' ? handleDeposit : handleWithdrawOrTransfer}
            className="space-y-4"
          >
            <div className="flex items-center gap-2">
              {(['USDC', 'SOL'] as const).map((asset) => (
                <button
                  key={asset}
                  type="button"
                  onClick={() => setAssetChoice(asset)}
                  className="px-4 py-2 rounded-lg text-xs font-mono font-semibold cursor-pointer"
                  style={{
                    backgroundColor: assetChoice === asset ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    color: assetChoice === asset ? 'var(--accent)' : 'var(--text-secondary)',
                    border:
                      assetChoice === asset
                        ? '1px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
                  }}
                >
                  {asset}
                </button>
              ))}
            </div>

            {actionTab !== 'deposit' && (
              <div>
                <label className="block text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  {actionTab === 'withdraw' ? 'Destination Solana Address' : 'Recipient Solana Address'}
                </label>
                <input
                  type="text"
                  placeholder="Enter Solana wallet address..."
                  value={targetAddress}
                  onChange={(e) => setTargetAddress(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-xs font-mono focus:outline-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}

            <div>
              <label className="block text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Amount ({assetChoice})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={txAmountStr}
                onChange={(e) => setTxAmountStr(e.target.value)}
                className="w-full rounded-xl px-3.5 py-2.5 text-base font-mono font-bold tabular-nums focus:outline-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              {actionTab === 'deposit'
                ? `Deposit ${assetChoice}`
                : actionTab === 'withdraw'
                  ? `Withdraw ${assetChoice}`
                  : `Transfer ${assetChoice}`}
            </button>
          </form>
        )}

        {feedback && (
          <div
            className="mt-4 rounded-xl px-3.5 py-2.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            {feedback}
          </div>
        )}

        {compact && onClose && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium px-3 py-1.5 rounded-lg cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
