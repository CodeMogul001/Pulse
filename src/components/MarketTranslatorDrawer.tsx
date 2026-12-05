import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, RefreshCw, Sparkles, X } from 'lucide-react';
import { translateMarketWithGemini } from '../lib/communityApi';
import { TranslatorAnalysis, TranslatorMarketInput } from '../types/community';

interface MarketTranslatorDrawerProps {
  target: TranslatorMarketInput | null;
  onClose: () => void;
}

export function MarketTranslatorDrawer({ target, onClose }: MarketTranslatorDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<TranslatorAnalysis | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runTranslation = async (input: TranslatorMarketInput) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await translateMarketWithGemini(input);
      setAnalysis(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach Market Translator endpoint.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!target) {
      setAnalysis(null);
      setErrorMsg(null);
      return;
    }
    setAnalysis(null);
    runTranslation(target);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          key="translator-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex justify-end backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(6, 8, 12, 0.56)' }}
          onClick={onClose}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Market Translator analysis"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full p-6 overflow-y-auto pulse-scroll flex flex-col"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderLeft: '1px solid var(--border-strong)',
              boxShadow: '-16px 0 40px rgba(0, 0, 0, 0.32)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Market Translator</span>
                </div>
                <h2 className="text-lg font-display font-bold mt-1 leading-snug" style={{ color: 'var(--text-primary)' }}>
                  {target.title}
                </h2>
                {target.subtitle && (
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                    {target.subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Market Translator"
                className="p-2 rounded-lg cursor-pointer shrink-0"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Market Snapshot */}
            <div
              className="mt-5 rounded-[10px] p-3.5 text-xs space-y-1.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div className="font-medium" style={{ color: 'var(--text-muted)' }}>
                Current Market Telemetry
              </div>
              <div className="font-mono" style={{ color: 'var(--text-primary)' }}>
                {target.outcomesSummary}
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>{target.metricsSummary}</div>
            </div>

            {/* Analysis Body */}
            <div className="mt-5 flex-1 space-y-4">
              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={`trans-skel-${i}`}
                      className="h-24 rounded-[10px] animate-pulse pulse-surface"
                    />
                  ))}
                </div>
              ) : errorMsg ? (
                <div
                  className="rounded-[10px] p-4 space-y-3"
                  style={{
                    backgroundColor: 'var(--short-soft)',
                    color: 'var(--short)',
                  }}
                >
                  <div className="flex items-start gap-2 text-xs leading-relaxed">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => runTranslation(target)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Translation</span>
                  </button>
                </div>
              ) : analysis ? (
                <>
                  <div className="rounded-[10px] p-4 pulse-surface space-y-1.5">
                    <div className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      Implied Odds &amp; Pricing
                    </div>
                    <p className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                      {analysis.impliedOdds}
                    </p>
                  </div>

                  <div className="rounded-[10px] p-4 pulse-surface space-y-1.5">
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Recent Movement &amp; Skew
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {analysis.movementSummary}
                    </p>
                  </div>

                  <div className="rounded-[10px] p-4 pulse-surface space-y-1.5">
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Activity &amp; Liquidity Context
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {analysis.activitySummary}
                    </p>
                  </div>

                  <div
                    className="rounded-[10px] p-4 space-y-1.5"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      border: '1px solid var(--accent)',
                    }}
                  >
                    <div className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      Plain-English Takeaway
                    </div>
                    <p className="text-sm font-medium leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                      {analysis.plainEnglishSummary}
                    </p>
                  </div>
                </>
              ) : null}
            </div>

            <div className="mt-6 pt-4 text-[11px]" style={{ borderTop: '1px solid var(--border-hairline)', color: 'var(--text-muted)' }}>
              Informational market translation only — never financial advice.
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
