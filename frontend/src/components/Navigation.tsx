import React from 'react';
import { Home, Map } from 'lucide-react';

interface NavigationProps {
  activeTab: 'home' | 'myTrips';
  setActiveTab: (tab: 'home' | 'myTrips') => void;
}

export function Navigation({ activeTab, setActiveTab }: NavigationProps) {
  const tabs = [
    { id: 'home' as const, label: 'Home', icon: <Home size={18} className="mr-2" /> },
    { id: 'myTrips' as const, label: 'My Trips', icon: <Map size={18} className="mr-2" /> },
  ];
  return (
    <div className="bg-white border-b border-gray-200">
      <div className="container max-w-7xl mx-auto px-4">
        <div className="flex space-x-1 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`nav-${tab.id}`}
              className={`px-4 py-3 font-medium text-sm flex items-center whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'text-[#1877F2] border-b-2 border-[#1877F2]'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
