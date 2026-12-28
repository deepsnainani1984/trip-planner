import React, { useState } from 'react';
import { X, Copy, Check, MessageCircle, Mail, UserPlus, Link } from 'lucide-react';
import { Trip } from '../App';

interface ShareTripPanelProps {
  trip: Trip;
  onClose: () => void;
  onTripUpdated: (trip: Trip) => void;
}

export function ShareTripPanel({ trip, onClose, onTripUpdated }: ShareTripPanelProps) {
  const [copied, setCopied] = useState(false);
  const [emailInput, setEmailInput] = useState('');

  // Build a shareable URL — encodes trip summary in the hash for v1 (no server storage)
  const baseUrl = window.location.origin;
  const tripSummary = encodeURIComponent(
    `${trip.name} | ${trip.destination} | ${trip.startDate ? `${trip.startDate} to ${trip.endDate}` : 'Dates TBD'}`
  );
  const shareUrl = `${baseUrl}/?trip=${encodeURIComponent(trip.id.toString())}`;

  const whatsappText = encodeURIComponent(
    `🌍 Join me on a trip!\n\n*${trip.name}*\n📍 ${trip.destination}\n${trip.startDate ? `📅 ${trip.startDate} to ${trip.endDate}` : ''}\n\nHelp me plan it: ${shareUrl}`
  );

  const emailSubject = encodeURIComponent(`Join me on: ${trip.name}`);
  const emailBody = encodeURIComponent(
    `Hi!\n\nI'm planning a trip and would love for you to join:\n\n🌍 ${trip.name}\n📍 ${trip.destination}\n${trip.startDate ? `📅 ${trip.startDate} to ${trip.endDate}` : ''}\n\nHelp me plan it here: ${shareUrl}\n\nLet me know what you think!`
  );

  const handleCopy = () => {
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const addCollaborator = () => {
    const email = emailInput.trim();
    if (!email || !email.includes('@')) return;
    const existing = trip.collaborators || [];
    if (existing.includes(email)) return;
    const updated = { ...trip, collaborators: [...existing, email] };
    onTripUpdated(updated);
    setEmailInput('');
  };

  const removeCollaborator = (email: string) => {
    const updated = { ...trip, collaborators: (trip.collaborators || []).filter((e) => e !== email) };
    onTripUpdated(updated);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Share Trip</h2>
            <p className="text-xs text-gray-500 mt-0.5">{trip.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100 transition-colors">
            <X size={20} className="text-gray-500" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Shareable Link */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1.5">
              <Link size={14} />
              Shareable Link
            </label>
            <div className="flex gap-2">
              <div className="flex-1 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 truncate font-mono">
                {shareUrl}
              </div>
              <button
                onClick={handleCopy}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                  copied ? 'bg-green-100 text-green-700' : 'bg-[#1877F2] text-white hover:bg-blue-600'
                }`}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Share Buttons */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Share via</label>
            <div className="grid grid-cols-2 gap-3">
              <a
                href={`https://wa.me/?text=${whatsappText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl text-green-700 font-medium text-sm hover:bg-green-100 transition-colors"
              >
                <MessageCircle size={18} />
                WhatsApp
              </a>
              <a
                href={`mailto:?subject=${emailSubject}&body=${emailBody}`}
                className="flex items-center justify-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-700 font-medium text-sm hover:bg-blue-100 transition-colors"
              >
                <Mail size={18} />
                Email
              </a>
            </div>
          </div>

          {/* Add collaborators by email */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1.5">
              <UserPlus size={14} />
              Add Collaborators
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                id="collaborator-email-input"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addCollaborator()}
                placeholder="friend@example.com"
                className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={addCollaborator}
                className="px-3 py-2 bg-[#1877F2] text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition-colors"
              >
                Add
              </button>
            </div>

            {(trip.collaborators || []).length > 0 && (
              <div className="mt-3 space-y-2">
                {(trip.collaborators || []).map((email) => (
                  <div key={email} className="flex items-center justify-between bg-blue-50 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 bg-blue-200 rounded-full flex items-center justify-center text-xs font-bold text-blue-700">
                        {email[0].toUpperCase()}
                      </div>
                      <span className="text-sm text-gray-700">{email}</span>
                    </div>
                    <button
                      onClick={() => removeCollaborator(email)}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 bg-gray-50 border-t">
          <p className="text-xs text-gray-400 text-center">
            Anyone with the link can view this trip plan. Collaborators can help make decisions on activities and restaurants.
          </p>
        </div>
      </div>
    </div>
  );
}
