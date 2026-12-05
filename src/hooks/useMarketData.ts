import { useCallback, useEffect, useRef, useState } from 'react';
import { PerpMarket, PredictionMarket } from '../types/trading';

export type WsConnectionStatus = 'connecting' | 'live' | 'reconnecting';

const PHOENIX_WS_URL = 'wss://perp-api.phoenix.trade/v1/ws';

export function useMarketData(trackedSymbols: string[] = []) {
  const [perps, setPerps] = useState<PerpMarket[]>([]);
  const [predictions, setPredictions] = useState<PredictionMarket[]>([]);
  const [loadingPerps, setLoadingPerps] = useState(true);
  const [loadingPredictions, setLoadingPredictions] = useState(true);
  const [perpsError, setPerpsError] = useState<string | null>(null);
  const [predictionsError, setPredictionsError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [lastUpdated, setLastUpdated] = useState<number>(Date.now());

  const wsRef = useRef<WebSocket | null>(null);
  const subscribedRef = useRef<Set<string>>(new Set());

  const fetchPerps = useCallback(async () => {
    try {
      const res = await fetch('/api/perps');
      if (!res.ok) throw new Error(`Phoenix API status ${res.status}`);
      const data = (await res.json()) as { markets?: PerpMarket[]; error?: string };
      if (data.error) throw new Error(data.error);
      if (Array.isArray(data.markets)) {
        setPerps((prev) => {
          // Preserve fresher WS prices if already streaming
          const prevMap = new Map(prev.map((m) => [m.symbol, m]));
          return data.markets!.map((m) => {
            const existing = prevMap.get(m.symbol);
            if (existing && existing.midPrice > 0) {
              return {
                ...m,
                bids: existing.bids.length ? existing.bids : m.bids,
                asks: existing.asks.length ? existing.asks : m.asks,
              };
            }
            return m;
          });
        });
        setPerpsError(null);
        setLastUpdated(Date.now());
      }
    } catch (err) {
      setPerpsError(err instanceof Error ? err.message : 'Unable to fetch Phoenix perps');
    } finally {
      setLoadingPerps(false);
    }
  }, []);

  const fetchPredictions = useCallback(async () => {
    try {
      const res = await fetch('/api/predictions');
      if (!res.ok) throw new Error(`Jupiter Prediction API status ${res.status}`);
      const data = (await res.json()) as { markets?: PredictionMarket[]; error?: string };
      if (data.error) throw new Error(data.error);
      if (Array.isArray(data.markets)) {
        setPredictions(data.markets);
        setPredictionsError(null);
        setLastUpdated(Date.now());
      }
    } catch (err) {
      setPredictionsError(
        err instanceof Error ? err.message : 'Unable to fetch Jupiter prediction markets'
      );
    } finally {
      setLoadingPredictions(false);
    }
  }, []);

  useEffect(() => {
    fetchPerps();
    fetchPredictions();

    const perpInterval = setInterval(fetchPerps, 15_000);
    const predInterval = setInterval(fetchPredictions, 25_000);

    return () => {
      clearInterval(perpInterval);
      clearInterval(predInterval);
    };
  }, [fetchPerps, fetchPredictions]);

  // Phoenix live WebSocket stream
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closedByCleanup) return;
      setWsStatus('connecting');

      try {
        const ws = new WebSocket(PHOENIX_WS_URL);
        wsRef.current = ws;

        ws.onopen = () => {
          setWsStatus('live');
          subscribedRef.current.clear();

          ws.send(JSON.stringify({ type: 'subscribe', subscription: { channel: 'allMids' } }));

          const coreSymbols = Array.from(
            new Set(['SOL', 'BTC', 'ETH', 'HYPE', 'SUI', 'JUP', 'BONK', 'WIF', ...trackedSymbols])
          );
          for (const sym of coreSymbols) {
            subscribedRef.current.add(sym);
            ws.send(
              JSON.stringify({
                type: 'subscribe',
                subscription: { channel: 'orderbook', symbol: sym },
              })
            );
          }
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data as string) as {
              channel?: string;
              symbol?: string;
              mids?: Record<string, number | string>;
              orderbook?: {
                bids?: [number, number][];
                asks?: [number, number][];
                mid?: number;
              };
            };

            if (msg.channel === 'allMids' && msg.mids) {
              const mids = msg.mids;
              setPerps((prev) =>
                prev.map((m) => {
                  const nextMid = Number(mids[m.symbol]);
                  if (!Number.isFinite(nextMid) || nextMid <= 0) return m;
                  return {
                    ...m,
                    markPrice: nextMid,
                    midPrice: nextMid,
                  };
                })
              );
              setLastUpdated(Date.now());
            } else if (msg.channel === 'orderbook' && msg.symbol && msg.orderbook) {
              const bids = Array.isArray(msg.orderbook.bids) ? msg.orderbook.bids : [];
              const asks = Array.isArray(msg.orderbook.asks) ? msg.orderbook.asks : [];
              const rawBid = Number(bids[0]?.[0]);
              const rawAsk = Number(asks[0]?.[0]);
              const bestBid = Number.isFinite(rawBid) && rawBid > 0 ? rawBid : undefined;
              const bestAsk = Number.isFinite(rawAsk) && rawAsk > 0 ? rawAsk : undefined;
              const rawMid = Number(msg.orderbook.mid);
              const nextMid =
                (Number.isFinite(rawMid) && rawMid > 0 ? rawMid : undefined) ||
                (bestBid && bestAsk ? (bestBid + bestAsk) / 2 : undefined);

              setPerps((prev) =>
                prev.map((m) => {
                  if (m.symbol !== msg.symbol) return m;
                  return {
                    ...m,
                    bestBid: bestBid ?? m.bestBid,
                    bestAsk: bestAsk ?? m.bestAsk,
                    markPrice: nextMid && nextMid > 0 ? nextMid : m.markPrice,
                    midPrice: nextMid && nextMid > 0 ? nextMid : m.midPrice,
                    bids: bids.length ? bids.slice(0, 12) : m.bids,
                    asks: asks.length ? asks.slice(0, 12) : m.asks,
                  };
                })
              );
              setLastUpdated(Date.now());
            }
          } catch {
            // ignore malformed frames
          }
        };

        ws.onclose = () => {
          if (closedByCleanup) return;
          setWsStatus('reconnecting');
          reconnectTimer = setTimeout(connect, 3000);
        };

        ws.onerror = () => {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close();
          }
        };
      } catch {
        setWsStatus('reconnecting');
        reconnectTimer = setTimeout(connect, 4000);
      }
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        wsRef.current.close();
      }
    };
  }, []);

  // Dynamically subscribe to any newly opened position symbols
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    for (const sym of trackedSymbols) {
      if (!subscribedRef.current.has(sym)) {
        subscribedRef.current.add(sym);
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            subscription: { channel: 'orderbook', symbol: sym },
          })
        );
      }
    }
  }, [trackedSymbols]);

  return {
    perps,
    predictions,
    loadingPerps,
    loadingPredictions,
    perpsError,
    predictionsError,
    wsStatus,
    lastUpdated,
    refreshPerps: fetchPerps,
    refreshPredictions: fetchPredictions,
  };
}
