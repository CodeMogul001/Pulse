import React, { useState } from 'react';
import { Palette, Wallet } from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import { ThemePopover } from './ThemePopover';
import { shortenAddress } from '../lib/format';
import { THEME_PRESETS } from '../lib/themes';
import { ThemeId } from '../types/trading';

export type ActiveTab = 'pulse' | 'perps' | 'predictions' | 'community' | 'wallet';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  activeTheme: ThemeId;
  customAccent: string | null;
  onSelectTheme: (themeId: ThemeId) => void;
  onSelectAccent: (hex: string | null) => void;
  onOpenWalletModal: () => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'pulse', label: 'Pulse' },
  { id: 'perps', label: 'Perps' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'community', label: 'Community' },
  { id: 'wallet', label: 'Wallet' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  activeTheme,
  customAccent,
  onSelectTheme,
  onSelectAccent,
  onOpenWalletModal,
}: TopBarProps) {
  const [themeOpen, setThemeOpen] = useState(false);
  const { isConnected, address, balances, openConnectModal } = usePulseWallet();
  const activeThemeName =
    THEME_PRESETS.find((preset) => preset.id === activeTheme)?.name ?? 'Dark';

  return (
    <header
      className="sticky top-0 z-40 w-full backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 90%, transparent)',
        borderBottom: '1px solid var(--border-hairline)',
      }}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('pulse')}
          className="flex items-center gap-2.5 text-[17px] font-display font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
          style={{ color: 'var(--text-primary)' }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            style={{ color: 'var(--accent)' }}
          >
            <rect
              x="2"
              y="2"
              width="20"
              height="20"
              rx="6"
              stroke="currentColor"
              strokeWidth="1.75"
              fill="var(--accent-soft)"
            />
            <path
              d="M5.5 12.5H8.5L10.5 7.5L13.5 16.5L15.5 12.5H18.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Pulse</span>
        </button>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className="relative py-1 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {item.label}
                {active && (
                  <span
                    className="absolute left-0 right-0 -bottom-[21px] h-[2px]"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme Switcher + Balances + Wallet Action */}
        <div className="flex items-center gap-2 shrink-0">
          {isConnected && (
            <button
              type="button"
              onClick={onOpenWalletModal}
              className="hidden sm:flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium tabular-nums whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
              title="Open Wallet & Balances"
            >
              <span>{balances.sol.toFixed(2)} SOL</span>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span>${balances.usdc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC</span>
            </button>
          )}

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setThemeOpen((v) => !v)}
              aria-label="Change terminal theme"
              aria-expanded={themeOpen}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              <Palette className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span className="hidden sm:inline">{activeThemeName}</span>
            </button>

            <ThemePopover
              isOpen={themeOpen}
              onClose={() => setThemeOpen(false)}
              activeTheme={activeTheme}
              customAccent={customAccent}
              onSelectTheme={onSelectTheme}
              onSelectAccent={onSelectAccent}
            />
          </div>

          {isConnected && address ? (
            <button
              type="button"
              onClick={onOpenWalletModal}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span className="font-mono">{shortenAddress(address)}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openConnectModal}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Connect Wallet</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile navigation strip */}
      <div
        className="flex md:hidden items-center justify-around px-2 py-1.5"
        style={{ borderTop: '1px solid var(--border-hairline)' }}
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className="px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                color: active ? 'var(--accent-ink)' : 'var(--text-secondary)',
                backgroundColor: active ? 'var(--accent)' : 'transparent',
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
