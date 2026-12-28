import React from 'react';
import { Wifi, WifiOff, Loader2 } from 'lucide-react';

interface PresenceBarProps {
  onlineCount: number;
  connectionStatus: 'connecting' | 'connected' | 'disconnected' | 'error';
  clientId: string;
  collaborators?: string[];
}

const AVATAR_COLORS = [
  'bg-blue-500',
  'bg-purple-500',
  'bg-green-500',
  'bg-amber-500',
  'bg-pink-500',
  'bg-teal-500',
  'bg-red-500',
  'bg-indigo-500',
];

function avatarColor(label: string): string {
  let hash = 0;
  for (let i = 0; i < label.length; i++) hash = label.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function initials(label: string): string {
  const parts = label.split(/[@.\s_-]/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
}

export function PresenceBar({ onlineCount, connectionStatus, clientId, collaborators = [] }: PresenceBarProps) {
  const StatusIcon =
    connectionStatus === 'connected' ? Wifi
    : connectionStatus === 'connecting' ? Loader2
    : WifiOff;

  const statusColor =
    connectionStatus === 'connected' ? 'text-green-500'
    : connectionStatus === 'connecting' ? 'text-yellow-500 animate-spin'
    : 'text-red-400';

  const statusLabel =
    connectionStatus === 'connected' ? 'Live'
    : connectionStatus === 'connecting' ? 'Connecting…'
    : 'Offline';

  // Build avatar list: "You" first, then collaborators
  const avatars: string[] = ['You', ...collaborators.slice(0, 4)];
  const extra = Math.max(0, onlineCount - avatars.length);

  return (
    <div className="flex items-center gap-3">
      {/* Live status badge */}
      <div className={`flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full border ${
        connectionStatus === 'connected'
          ? 'bg-green-50 border-green-200 text-green-700'
          : connectionStatus === 'connecting'
          ? 'bg-yellow-50 border-yellow-200 text-yellow-700'
          : 'bg-red-50 border-red-200 text-red-600'
      }`}>
        <StatusIcon size={11} className={statusColor} />
        {statusLabel}
      </div>

      {/* Online avatars */}
      {connectionStatus === 'connected' && onlineCount > 0 && (
        <div className="flex items-center">
          <div className="flex -space-x-2">
            {avatars.map((label, i) => (
              <div
                key={i}
                title={label === 'You' ? `You (${clientId})` : label}
                className={`w-7 h-7 rounded-full border-2 border-white flex items-center justify-center text-white text-[10px] font-bold ${avatarColor(label)} shadow-sm`}
              >
                {label === 'You' ? '✦' : initials(label)}
              </div>
            ))}
            {extra > 0 && (
              <div className="w-7 h-7 rounded-full border-2 border-white bg-gray-300 flex items-center justify-center text-gray-600 text-[10px] font-bold shadow-sm">
                +{extra}
              </div>
            )}
          </div>
          <span className="ml-2 text-xs text-gray-500">
            {onlineCount === 1 ? 'Just you' : `${onlineCount} viewing`}
          </span>
        </div>
      )}
    </div>
  );
}
