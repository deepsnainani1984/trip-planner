import React, { useEffect, useRef, useState } from 'react';
import { BedDouble, Loader2, Plane } from 'lucide-react';
import { FIELD, formatDate } from './BestTimeFinder';

interface PricedOption {
  labels: string[];
  start_date: string;
  end_date: string;
  total: number;
  over_budget_by: number | null;
  weather_score: number;
  quiet_score: number;
  busy_periods: string[];
  flight: {
    price: number; airline: string; from: string; to: string; stops: number; nonstop_price: number | null;
  } | null;
  hotels: { name: string; stop: string; nights: number; total: number; rating: number | null }[];
}

interface Result {
  reason: string;
  options: PricedOption[];
  dates_compared: number;
  searches_used: number;
}

interface PriceCheckerProps {
  search: Record<string, unknown>;
  onChoose: (startDate: string, endDate: string) => void;
}

const money = (n: number) => `$${Math.round(n).toLocaleString()}`;

export function PriceChecker({ search, onChoose }: PriceCheckerProps) {
  const [flyingFrom, setFlyingFrom] = useState('');
  const [travelers, setTravelers] = useState('1');
  const [budget, setBudget] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Closing the panel stops the agent, so it doesn't keep using searches.
  useEffect(() => () => abortRef.current?.abort(), []);

  const check = async () => {
    const abort = new AbortController();
    abortRef.current = abort;
    setIsLoading(true);
    setLog([]);
    setStatus('');
    setResult(null);
    setError('');
    try {
      const res = await fetch('/api/best-prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abort.signal,
        body: JSON.stringify({
          ...search,
          flying_from: flyingFrom.trim() || null,
          travelers: Number(travelers) || 1,
          budget: Number(budget) || null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(typeof data?.detail === 'string' ? data.detail : 'Please check the details and try again.');
      }
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finished = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop()!;
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === 'status') setStatus(event.message);
          else if (event.type === 'search') setLog((l) => [...l, event.message]);
          else if (event.type === 'error') throw new Error(event.message);
          else if (event.type === 'result') { setResult(event); finished = true; }
        }
      }
      if (!finished) throw new Error('The price check stopped early. Please try again.');
    } catch (err: any) {
      if (!abort.signal.aborted) setError(err.message);
    } finally {
      if (!abort.signal.aborted) setIsLoading(false);
    }
  };

  return (
    <div className="border-t border-blue-100 pt-3 space-y-3">
      <span className="block text-sm font-medium text-gray-700">Check real prices for these dates</span>
      <div className="grid grid-cols-3 gap-2 text-xs text-gray-600">
        <label>Flying from
          <input type="text" value={flyingFrom} placeholder="Blank if driving" onChange={(e) => setFlyingFrom(e.target.value)} className={FIELD} />
        </label>
        <label>Travelers
          <input type="number" min={1} max={8} value={travelers} onChange={(e) => setTravelers(e.target.value)} className={FIELD} />
        </label>
        <label>Budget (USD)
          <input type="number" min={1} value={budget} placeholder="No limit" onChange={(e) => setBudget(e.target.value)} className={FIELD} />
        </label>
      </div>
      <button
        type="button"
        id="check-prices-btn"
        onClick={check}
        disabled={isLoading}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#1877F2] text-white rounded-lg text-sm font-medium hover:bg-blue-600 disabled:opacity-50 transition-colors"
      >
        {isLoading && <Loader2 size={14} className="animate-spin" />}
        {isLoading ? status || 'Starting…' : 'Find the best price'}
      </button>

      {isLoading && log.length > 0 && (
        <ul className="text-xs text-gray-500 space-y-0.5 max-h-28 overflow-y-auto">
          {log.map((entry, i) => <li key={i}>{entry}</li>)}
        </ul>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {result && (
        <>
          {result.reason && <p className="text-sm text-gray-700">{result.reason}</p>}
          {result.options.map((o) => (
            <div key={o.start_date} className="bg-white border border-gray-200 rounded-lg p-3 text-xs text-gray-600 space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {o.labels.map((l) => (
                  <span key={l} className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-medium">{l}</span>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-gray-800">
                <span>{formatDate(o.start_date)} – {formatDate(o.end_date)}</span>
                <span>{money(o.total)}</span>
              </div>
              {!!o.over_budget_by && <div className="text-red-600 font-medium">{money(o.over_budget_by)} over budget</div>}
              {o.flight && (
                <div className="flex items-start gap-1.5">
                  <Plane size={12} className="mt-0.5 flex-shrink-0" />
                  <span>
                    {money(o.flight.price)} · {o.flight.airline} {o.flight.from} → {o.flight.to},{' '}
                    {o.flight.stops === 0 ? 'nonstop' : `${o.flight.stops} stop${o.flight.stops > 1 ? 's' : ''}`}
                    {o.flight.stops > 0 && o.flight.nonstop_price && ` (nonstop ${money(o.flight.nonstop_price)})`}
                  </span>
                </div>
              )}
              {o.hotels.map((h, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <BedDouble size={12} className="mt-0.5 flex-shrink-0" />
                  <span>
                    {money(h.total)} · {h.name}{h.rating ? ` (${h.rating})` : ''}, {h.nights} night{h.nights > 1 ? 's' : ''} in {h.stop.split(',')[0]}
                  </span>
                </div>
              ))}
              <div>Weather {o.weather_score} · Quietness {o.quiet_score}{o.busy_periods.length > 0 && ` · Busy: ${o.busy_periods.join(', ')}`}</div>
              <button type="button" onClick={() => onChoose(o.start_date, o.end_date)} className="font-medium text-[#1877F2] hover:underline">
                Use these dates
              </button>
            </div>
          ))}
          <p className="text-xs text-gray-500">
            Compared {result.dates_compared} date{result.dates_compared === 1 ? '' : 's'} using {result.searches_used} new
            searches. Totals cover round-trip flights and one hotel room for the whole group, not car rental, food or
            baggage. Some hotels leave out taxes and fees. Prices can change, so confirm before booking.
          </p>
        </>
      )}
    </div>
  );
}
