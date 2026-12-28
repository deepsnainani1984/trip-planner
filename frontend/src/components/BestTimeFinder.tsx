import React, { useState } from 'react';
import { CloudSun, Loader2, Users } from 'lucide-react';
import { PriceChecker } from './PriceChecker';
import { DestinationTag } from './DestinationTagInput';

interface Option {
  start_date: string;
  end_date: string;
  score: number;
  weather_score: number;
  quiet_score: number;
  busy_periods: string[];
  stops: { name: string; high_f: number; low_f: number; high_c: number; low_c: number; rain_chance: number; extreme_heat: boolean }[];
}

interface BestTimeFinderProps {
  destinations: DestinationTag[];
  onChoose: (startDate: string, endDate: string) => void;
}

function toIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function daysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toIso(date);
}

// Noon avoids the date shifting a day in time zones behind UTC.
export function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export const FIELD = 'w-full px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

export function BestTimeFinder({ destinations, onChoose }: BestTimeFinderProps) {
  const chosenDays = destinations.reduce((sum, d) => sum + (d.days ?? 0), 0);
  const [isOpen, setIsOpen] = useState(false);
  const [earliest, setEarliest] = useState(daysFromNow(14));
  const [latest, setLatest] = useState(daysFromNow(104));
  const [length, setLength] = useState('');
  const [priority, setPriority] = useState('balanced');
  const [options, setOptions] = useState<Option[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // What the options shown were based on, so prices are checked for the same trip.
  const [searched, setSearched] = useState<Record<string, unknown>>({});

  const days = Number(length) || Math.max(chosenDays, destinations.length, destinations.every((d) => d.days) ? 1 : 7);

  const search = async () => {
    setIsLoading(true);
    setError('');
    setOptions([]);
    setNotes([]);
    const trip = {
      destinations: destinations.map((d) => d.label),
      destination_days: destinations.map((d) => d.days ?? null),
      earliest,
      latest,
      days,
      priority,
    };
    try {
      const res = await fetch('/api/best-time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trip),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        const detail = data?.detail;
        const message = typeof detail === 'string' ? detail : detail?.[0]?.msg?.replace(/^Value error, /, '');
        throw new Error(message || 'Could not compare dates. Please try again.');
      }
      setSearched(trip);
      setOptions(data.options);
      setNotes(data.notes);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        id="best-time-open-btn"
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-1.5 text-sm font-medium text-[#1877F2] hover:underline"
      >
        <CloudSun size={15} /> Not sure when to go? Find the best dates
      </button>
    );
  }

  return (
    <div className="border border-blue-100 bg-blue-50/50 rounded-xl p-3 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-700">Find the best dates</span>
        <button type="button" onClick={() => setIsOpen(false)} className="text-xs text-gray-500 hover:underline">Close</button>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
        <label>Earliest start
          <input type="date" value={earliest} min={toIso(new Date())} onChange={(e) => setEarliest(e.target.value)} className={FIELD} />
        </label>
        <label>Latest return
          <input type="date" value={latest} min={earliest} onChange={(e) => setLatest(e.target.value)} className={FIELD} />
        </label>
        <label>Trip length (days)
          <input type="number" min={1} max={60} value={length} placeholder={String(days)} onChange={(e) => setLength(e.target.value)} className={FIELD} />
        </label>
        <label>What matters most
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={FIELD}>
            <option value="balanced">Balanced</option>
            <option value="weather">Best weather</option>
            <option value="crowds">Fewest crowds</option>
          </select>
        </label>
      </div>
      <button
        type="button"
        id="best-time-search-btn"
        onClick={search}
        disabled={isLoading || destinations.length === 0 || !earliest || !latest}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#1877F2] text-white rounded-lg text-sm font-medium hover:bg-blue-600 disabled:opacity-50 transition-colors"
      >
        {isLoading && <Loader2 size={14} className="animate-spin" />}
        {destinations.length === 0 ? 'Add a destination first' : isLoading ? 'Comparing dates…' : 'Compare dates'}
      </button>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {options.map((o, i) => (
        <div key={o.start_date} className="bg-white border border-gray-200 rounded-lg p-3 text-xs text-gray-600 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-gray-800">
              {i + 1}. {formatDate(o.start_date)} – {formatDate(o.end_date)}
            </span>
            <span className="font-semibold text-blue-700 whitespace-nowrap">{o.score}/100</span>
          </div>
          <div className="flex gap-4">
            <span className="flex items-center gap-1"><CloudSun size={12} /> Weather {o.weather_score}</span>
            <span className="flex items-center gap-1"><Users size={12} /> Quietness {o.quiet_score}</span>
          </div>
          {o.stops.map((s) => (
            <div key={s.name}>
              {s.name.split(',')[0]}: {s.high_f}°/{s.low_f}°F ({s.high_c}°/{s.low_c}°C), {s.rain_chance}% chance of rain a day
              {s.extreme_heat && <span className="font-medium text-red-600"> · Extreme heat</span>}
            </div>
          ))}
          <div className={o.busy_periods.length > 0 ? 'text-amber-700' : 'text-green-700'}>
            {o.busy_periods.length > 0 ? `Busy: ${o.busy_periods.join(', ')}` : 'No major holidays or school breaks'}
          </div>
          <button type="button" onClick={() => onChoose(o.start_date, o.end_date)} className="font-medium text-[#1877F2] hover:underline">
            Use these dates
          </button>
        </div>
      ))}
      {options.length > 0 && (
        <p className="text-xs text-gray-500">
          Weather is a 5-year average, not a forecast. Crowds are estimated from holidays, school breaks and weekends.
          {' '}{notes.join(' ')}
          {' '}Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline">Open-Meteo.com</a>.
        </p>
      )}
      {options.length > 0 && (
        <PriceChecker search={searched} onChoose={onChoose} />
      )}
    </div>
  );
}
