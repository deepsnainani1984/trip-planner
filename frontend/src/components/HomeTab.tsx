import React from 'react';
import { Car, MapPin, PlusCircle } from 'lucide-react';
import { Trip } from '../App';

interface HomeTabProps {
  onCreateTrip: (initialData?: Partial<Trip> | null) => void;
}

interface SampleTrip {
  name: string;
  startingPoint: string;
  stops: { label: string; days: number }[];
  description: string;
}

const sampleTrips: SampleTrip[] = [
  {
    name: 'Death Valley and the giant sequoias',
    startingPoint: 'Fremont, CA, USA',
    stops: [
      { label: 'Death Valley National Park, CA, USA', days: 2 },
      { label: 'Sequoia National Park, CA, USA', days: 3 },
    ],
    description: 'Desert dunes, then the largest trees on Earth.',
  },
  {
    name: 'Miami Beach and Key West',
    startingPoint: 'Miami Beach, FL, USA',
    stops: [
      { label: 'Miami Beach, FL, USA', days: 5 },
      { label: 'Key West, FL, USA', days: 2 },
    ],
    description: 'A beach base with a short trip down the Keys.',
  },
  {
    name: 'Zion and Bryce Canyon',
    startingPoint: 'Las Vegas, NV, USA',
    stops: [
      { label: 'Zion National Park, UT, USA', days: 3 },
      { label: 'Bryce Canyon National Park, UT, USA', days: 2 },
    ],
    description: 'Two red-rock parks from one airport.',
  },
];

export function HomeTab({ onCreateTrip }: HomeTabProps) {
  return (
    <div className="container max-w-7xl mx-auto px-4 py-6">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-blue-500 to-blue-700 rounded-xl p-8 mb-8 text-white shadow-md">
        <h1 className="text-3xl font-bold mb-2">Family road trips with more than one stop</h1>
        <p className="mb-5 opacity-90 max-w-lg">
          Choose your stops and how long to stay. Get a day-by-day plan built around real drive times.
        </p>
        <button
          id="hero-create-trip-btn"
          onClick={() => onCreateTrip()}
          className="inline-flex items-center px-5 py-2.5 bg-white text-blue-600 font-semibold rounded-lg hover:bg-blue-50 transition-colors shadow-sm"
        >
          <PlusCircle size={18} className="mr-2" />
          Plan a road trip
        </button>
      </div>

      {/* Sample trips */}
      <h2 className="text-xl font-bold text-gray-800 mb-4">Start from a sample road trip</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {sampleTrips.map((trip, i) => (
          <div key={trip.name} className="bg-white rounded-xl shadow-sm p-4 flex flex-col hover:shadow-md transition-shadow">
            <h3 className="font-semibold text-gray-800 mb-1">{trip.name}</h3>
            <p className="text-sm text-gray-600 mb-3">{trip.description}</p>
            <ul className="text-sm text-gray-600 space-y-1 mb-4">
              <li className="flex items-center gap-2">
                <Car size={14} className="text-gray-400" /> From {trip.startingPoint.split(',')[0]}
              </li>
              {trip.stops.map((stop) => (
                <li key={stop.label} className="flex items-center gap-2">
                  <MapPin size={14} className="text-[#1877F2]" /> {stop.label.split(',')[0]}, {stop.days} days
                </li>
              ))}
            </ul>
            <button
              id={`create-sample-${i}`}
              onClick={() => onCreateTrip({
                name: trip.name,
                startingPoint: trip.startingPoint,
                destinations: trip.stops.map((s) => s.label),
                destinationDays: trip.stops.map((s) => s.days),
                travelerType: 'family',
              })}
              className="mt-auto text-sm font-medium text-[#1877F2] hover:underline text-left"
            >
              Plan this trip
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
