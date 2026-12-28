import React, { useState } from 'react';
import { ChevronDown, Bell, MessageCircle, User, LogOut, Plane } from 'lucide-react';
import { Trip } from '../App';

interface HeaderProps {
  activeTrip: Trip | null;
  setActiveTrip: (trip: Trip | null) => void;
  myTrips: Trip[];
}

export function Header({ activeTrip, setActiveTrip, myTrips }: HeaderProps) {
  const [isTripDropdownOpen, setIsTripDropdownOpen] = useState(false);
  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);

  return (
    <header className="sticky top-0 z-10 bg-white shadow-sm">
      <div className="container max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
        {/* Left: logo + active trip */}
        <div className="flex items-center space-x-4">
          <div className="flex items-center gap-2 text-[#1877F2] font-bold text-xl select-none">
            <Plane size={22} className="text-[#1877F2]" />
            AI Trip Planner
          </div>
          {activeTrip && (
            <div
              className="relative flex items-center cursor-pointer bg-gray-100 rounded-full px-3 py-1.5"
              onClick={() => setIsTripDropdownOpen(!isTripDropdownOpen)}
            >
              <span className="font-medium text-gray-800 text-sm">{activeTrip.name}</span>
              <ChevronDown size={16} className="ml-1 text-gray-500" />
              {isTripDropdownOpen && myTrips.length > 0 && (
                <div className="absolute top-10 left-0 bg-white shadow-lg rounded-md w-64 p-2 border border-gray-200 z-20">
                  <div className="py-1 font-medium text-xs text-gray-500 px-3 uppercase tracking-wide">My Trips</div>
                  {myTrips.map((trip) => (
                    <div
                      key={trip.id}
                      className="px-3 py-2 hover:bg-gray-100 rounded-md cursor-pointer text-sm"
                      onClick={() => { setActiveTrip(trip); setIsTripDropdownOpen(false); }}
                    >
                      {trip.name}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: icons + avatar */}
        <div className="flex items-center space-x-2">
          <button className="p-2 rounded-full hover:bg-gray-100" aria-label="Messages">
            <MessageCircle size={20} className="text-gray-600" />
          </button>
          <button className="p-2 rounded-full hover:bg-gray-100" aria-label="Notifications">
            <Bell size={20} className="text-gray-600" />
          </button>
          <div className="relative">
            <div
              className="w-9 h-9 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full flex items-center justify-center cursor-pointer"
              onClick={() => setIsProfileDropdownOpen(!isProfileDropdownOpen)}
              aria-label="Profile"
            >
              <User size={18} className="text-white" />
            </div>
            {isProfileDropdownOpen && (
              <div className="absolute top-11 right-0 bg-white shadow-lg rounded-md w-48 p-2 border border-gray-200 z-20">
                <a
                  href="#"
                  className="flex items-center px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-md"
                  onClick={(e) => { e.preventDefault(); setIsProfileDropdownOpen(false); }}
                >
                  <User size={16} className="mr-2" />
                  Profile
                </a>
                <a href="#" className="flex items-center px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-md">
                  <LogOut size={16} className="mr-2" />
                  Sign out
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
