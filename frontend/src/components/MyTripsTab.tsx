import React from 'react';
import { MapPin, Calendar, Clock, PlusCircle, CheckCircle, Trash2 } from 'lucide-react';
import { Trip } from '../App';

interface MyTripsTabProps {
  trips: Trip[];
  setActiveTrip: (trip: Trip) => void;
  onCreateTrip: () => void;
  onDeleteTrip: (trip: Trip) => void;
}

export function MyTripsTab({ trips, setActiveTrip, onCreateTrip, onDeleteTrip }: MyTripsTabProps) {
  const currentDate = new Date();
  const upcomingTrips = trips.filter((t) => t.endDate && new Date(t.endDate) >= currentDate);
  const pastTrips = trips.filter((t) => t.endDate && new Date(t.endDate) < currentDate);
  const unscheduled = trips.filter((t) => !t.endDate);
  const allUpcoming = [...upcomingTrips, ...unscheduled];

  if (trips.length === 0) {
    return (
      <div className="container max-w-7xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-800">My Trips</h1>
          <button
            id="my-trips-create-btn"
            onClick={onCreateTrip}
            className="inline-flex items-center px-4 py-2 bg-[#1877F2] text-white font-medium rounded-lg hover:bg-blue-600 transition-colors"
          >
            <PlusCircle size={18} className="mr-2" />
            Create Trip
          </button>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-10 text-center">
          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <MapPin size={28} className="text-[#1877F2]" />
          </div>
          <h2 className="text-xl font-semibold text-gray-800 mb-2">No trips yet</h2>
          <p className="text-gray-600 mb-6">
            Create your first AI-powered trip and start planning your adventure!
          </p>
          <button
            onClick={onCreateTrip}
            className="inline-flex items-center px-4 py-2 bg-[#1877F2] text-white font-medium rounded-lg hover:bg-blue-600 transition-colors"
          >
            <PlusCircle size={18} className="mr-2" />
            Create a new trip
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="container max-w-7xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">My Trips</h1>
        <button
          id="my-trips-create-top-btn"
          onClick={onCreateTrip}
          className="inline-flex items-center px-4 py-2 bg-[#1877F2] text-white font-medium rounded-lg hover:bg-blue-600 transition-colors"
        >
          <PlusCircle size={18} className="mr-2" />
          Create Trip
        </button>
      </div>

      <div className="space-y-8">
        {allUpcoming.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-800 mb-4">Upcoming & Active Trips</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {allUpcoming.map((trip) => (
                <TripCard key={trip.id} trip={trip} onClick={() => setActiveTrip(trip)} onDelete={() => onDeleteTrip(trip)} past={false} />
              ))}
            </div>
          </div>
        )}
        {pastTrips.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-800 mb-4">Past Trips</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pastTrips.map((trip) => (
                <TripCard key={trip.id} trip={trip} onClick={() => setActiveTrip(trip)} onDelete={() => onDeleteTrip(trip)} past={true} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TripCard({ trip, onClick, onDelete, past }: { trip: Trip; onClick: () => void; onDelete: () => void; past: boolean }) {
  return (
    <div
      className={`bg-white rounded-xl shadow-sm overflow-hidden cursor-pointer hover:shadow-md transition-shadow ${past ? 'opacity-80' : ''}`}
      onClick={onClick}
    >
      <div className={`h-32 relative p-4 ${past ? 'bg-gradient-to-r from-gray-400 to-gray-600' : 'bg-gradient-to-r from-blue-400 to-blue-600'}`}>
        {past && (
          <div className="absolute top-2 right-2 bg-white bg-opacity-90 rounded-full p-1">
            <CheckCircle size={16} className="text-green-600" />
          </div>
        )}
        {trip.generating && (
          <div className="absolute top-2 right-2 bg-yellow-400 text-white text-xs rounded-full px-2 py-0.5 font-medium">
            Generating…
          </div>
        )}
        <h3 className="text-white font-semibold text-lg">{trip.name}</h3>
        <div className="flex items-center text-white text-sm mt-1 opacity-90">
          <MapPin size={14} className="mr-1" />
          {trip.destination}
        </div>
      </div>
      <div className="p-4">
        {trip.startDate && trip.endDate ? (
          <div className="flex items-center text-sm text-gray-600 mb-2">
            <Calendar size={14} className="mr-2 text-gray-500" />
            {new Date(trip.startDate).toLocaleDateString()} – {new Date(trip.endDate).toLocaleDateString()}
          </div>
        ) : (
          <div className="flex items-center text-sm text-gray-600 mb-2">
            <Clock size={14} className="mr-2 text-gray-500" />
            Dates not set
          </div>
        )}
        <div className="flex items-center justify-between">
          <button className="text-[#1877F2] text-sm font-medium">
            {past ? 'View Trip Memories' : 'Continue Planning'}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            aria-label={`Delete ${trip.name}`}
            title="Delete trip"
            className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
