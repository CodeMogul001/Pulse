import React, { useEffect, useRef } from 'react';
import { Check, Palette } from 'lucide-react';
import { ACCENT_SWATCHES, THEME_PRESETS } from '../lib/themes';
import { ThemeId } from '../types/trading';

interface ThemePopoverProps {
  isOpen: boolean;
  onClose: () => void;
  activeTheme: ThemeId;
  customAccent: string | null;
  onSelectTheme: (themeId: ThemeId) => void;
  onSelectAccent: (hex: string | null) => void;
}

export function ThemePopover({
  isOpen,
  onClose,
  activeTheme,
  customAccent,
  onSelectTheme,
  onSelectAccent,
}: ThemePopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activePreset = THEME_PRESETS.find((t) => t.id === activeTheme) || THEME_PRESETS[0];
  const currentAccent = customAccent || activePreset.defaultAccent;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Theme settings"
      className="absolute right-0 top-full mt-2 w-72 rounded-xl p-4 z-50"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--border-strong)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.22)',
      }}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
          <Palette className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          <span>Terminal Theme</span>
        </div>
        {customAccent && (
          <button
            type="button"
            onClick={() => onSelectAccent(null)}
            className="text-xs font-medium hover:underline"
            style={{ color: 'var(--text-muted)' }}
          >
            Reset accent
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4">
        {THEME_PRESETS.map((preset) => {
          const selected = preset.id === activeTheme;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectTheme(preset.id)}
              className="flex flex-col items-start rounded-lg px-3 py-2 text-left transition-colors cursor-pointer"
              style={{
                backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                border: selected ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
              }}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {preset.name}
                </span>
                {selected && <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />}
              </div>
              <span className="text-[11px] mt-0.5 truncate w-full" style={{ color: 'var(--text-muted)' }}>
                {preset.description}
              </span>
            </button>
          );
        })}
      </div>

      <div className="pt-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Accent Color
          </span>
          <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
            {currentAccent.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {ACCENT_SWATCHES.map((swatch) => {
              const isSelected = currentAccent.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.label}
                  aria-label={`Select ${swatch.label} accent`}
                  onClick={() => onSelectAccent(swatch.hex)}
                  className="w-6 h-6 rounded-md transition-transform hover:scale-110 cursor-pointer flex items-center justify-center"
                  style={{
                    backgroundColor: swatch.hex,
                    outline: isSelected ? '2px solid var(--text-primary)' : 'none',
                    outlineOffset: '2px',
                  }}
                />
              );
            })}
          </div>

          <label
            title="Custom accent color"
            className="relative w-7 h-6 rounded-md overflow-hidden cursor-pointer flex items-center justify-center text-[10px] font-mono"
            style={{
              border: '1px solid var(--border-strong)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
            }}
          >
            +
            <input
              type="color"
              aria-label="Pick custom accent color"
              value={currentAccent}
              onChange={(e) => onSelectAccent(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
