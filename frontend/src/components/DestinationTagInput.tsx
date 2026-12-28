import React, { useEffect, useRef, useState } from 'react';
import { X, MapPin, Loader2, Plus } from 'lucide-react';

export interface DestinationTag {
  id: string;
  label: string;
  place_id?: string;
  days?: number; // days to spend here; unset = share evenly
}

interface DestinationTagInputProps {
  tags: DestinationTag[];
  onChange: (tags: DestinationTag[]) => void;
  startingPointLocation?: string; // used to bias nearby suggestions
}

interface NearbySuggestion {
  place_id: string;
  name: string;
  description: string;
  rating: number | null;
}

const TAG_COLORS = [
  'bg-blue-100 text-blue-800 border-blue-200',
  'bg-purple-100 text-purple-800 border-purple-200',
  'bg-green-100 text-green-800 border-green-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-pink-100 text-pink-800 border-pink-200',
  'bg-teal-100 text-teal-800 border-teal-200',
];

export function DestinationTagInput({ tags, onChange, startingPointLocation }: DestinationTagInputProps) {
  const [inputValue, setInputValue] = useState('');
  const [suggestions, setSuggestions] = useState<NearbySuggestion[]>([]);
  const [autocomplete, setAutocomplete] = useState<{ place_id: string; description: string; main_text: string; secondary_text: string }[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [nearbySuggestions, setNearbySuggestions] = useState<NearbySuggestion[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch nearby suggestions when starting point changes
  useEffect(() => {
    if (!startingPointLocation || startingPointLocation.length < 3) return;
    const fetch_ = async () => {
      try {
        const res = await fetch(`/api/nearby-destinations?location=${encodeURIComponent(startingPointLocation)}`);
        const data = await res.json();
        setNearbySuggestions(data.suggestions || []);
      } catch {}
    };
    fetch_();
  }, [startingPointLocation]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);

    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (val.length < 2) {
      setAutocomplete([]);
      setSuggestions(nearbySuggestions);
      setIsOpen(true);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/autocomplete?input=${encodeURIComponent(val)}&mode=destination`);
        const data = await res.json();
        setAutocomplete(data.suggestions || []);
        setSuggestions([]);
        setIsOpen(true);
      } catch {
        setAutocomplete([]);
      } finally {
        setIsLoading(false);
      }
    }, 300);
  };

  const addTag = (label: string, place_id?: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    if (tags.some((t) => t.label.toLowerCase() === trimmed.toLowerCase())) return;
    onChange([...tags, { id: `dest-${Date.now()}`, label: trimmed, place_id }]);
    setInputValue('');
    setAutocomplete([]);
    setSuggestions([]);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  const removeTag = (id: string) => {
    onChange(tags.filter((t) => t.id !== id));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && inputValue.trim()) {
      e.preventDefault();
      addTag(inputValue);
    } else if (e.key === 'Backspace' && !inputValue && tags.length > 0) {
      removeTag(tags[tags.length - 1].id);
    }
  };

  const displaySuggestions = autocomplete.length > 0
    ? autocomplete.map((a) => ({ place_id: a.place_id, name: a.main_text, description: a.description, rating: null }))
    : nearbySuggestions.filter((s) => !tags.some((t) => t.label.toLowerCase().includes(s.name.toLowerCase())));

  return (
    <div ref={containerRef} className="relative">
      {/* Tags + Input row */}
      <div
        className="min-h-[42px] w-full border border-gray-300 rounded-lg px-2 py-1.5 flex flex-wrap gap-1.5 cursor-text focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 transition-all bg-white"
        onClick={() => { inputRef.current?.focus(); if (nearbySuggestions.length > 0) setIsOpen(true); }}
      >
        {tags.map((tag, i) => (
          <span
            key={tag.id}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${TAG_COLORS[i % TAG_COLORS.length]}`}
          >
            <MapPin size={10} />
            {tag.label}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); removeTag(tag.id); }}
              className="ml-0.5 hover:opacity-70 transition-opacity"
            >
              <X size={11} />
            </button>
          </span>
        ))}
        <div className="flex items-center flex-1 min-w-[120px]">
          <input
            ref={inputRef}
            id="destination-tag-input"
            type="text"
            value={inputValue}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            onFocus={() => nearbySuggestions.length > 0 && setIsOpen(true)}
            placeholder={tags.length === 0 ? 'Type a destination or choose below…' : 'Add another…'}
            className="flex-1 outline-none text-sm bg-transparent placeholder-gray-400 py-0.5"
            autoComplete="off"
          />
          {isLoading && <Loader2 size={14} className="text-blue-400 animate-spin mr-1" />}
        </div>
      </div>

      {/* Dropdown */}
      {isOpen && displaySuggestions.length > 0 && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          <div className="px-3 py-1.5 text-xs font-medium text-gray-400 uppercase tracking-wide border-b bg-gray-50">
            {autocomplete.length > 0 ? 'Search results' : '✨ Famous places nearby'}
          </div>
          {displaySuggestions.slice(0, 7).map((s) => (
            <button
              key={s.place_id || s.name}
              type="button"
              className="w-full text-left px-4 py-2.5 hover:bg-blue-50 transition-colors flex items-center gap-3 border-b border-gray-50 last:border-0"
              onMouseDown={() => addTag(s.description || s.name, s.place_id)}
            >
              <div className="w-7 h-7 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                <MapPin size={13} className="text-blue-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-800 truncate">{s.name}</div>
                {s.description !== s.name && (
                  <div className="text-xs text-gray-500 truncate">{s.description}</div>
                )}
              </div>
              {s.rating && (
                <span className="text-xs text-amber-500 font-medium flex-shrink-0">⭐ {s.rating}</span>
              )}
              <Plus size={14} className="text-gray-400 flex-shrink-0" />
            </button>
          ))}
          {inputValue && (
            <button
              type="button"
              className="w-full text-left px-4 py-2.5 hover:bg-blue-50 transition-colors flex items-center gap-3 border-t border-gray-100"
              onMouseDown={() => addTag(inputValue)}
            >
              <Plus size={14} className="text-blue-500" />
              <span className="text-sm text-blue-600 font-medium">Add "{inputValue}" as destination</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
