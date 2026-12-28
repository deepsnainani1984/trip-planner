import React, { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { Navigation } from './components/Navigation';
import { HomeTab } from './components/HomeTab';
import { MyTripsTab } from './components/MyTripsTab';
import { TripDashboard } from './components/TripDashboard';
import { CreateTripModal } from './components/CreateTripModal';
import { ActivityTag } from './components/DraggableItinerary';
import { StructuredItinerary } from './components/DraggableItinerary';
import { StructuredRestaurants } from './components/DraggableRestaurants';

export type Trip = {
  id: number;
  name: string;
  destination: string; // display label
  destinations?: string[]; // one entry per stop; missing on trips saved by older versions
  startingPoint?: string;
  destinationDays?: (number | null)[]; // same order as destinations; null = share evenly
  returnToStart?: boolean; // drive back to the starting point at the end
  startDate: string;
  endDate: string;
  numTravelers: number;
  travelerType: string;
  budgetMin?: number | null;
  budgetMax?: number | null;
  dietary: string[];
  // AI-generated content sections (markdown)
  itinerary?: string;
  hotels?: string;
  car_rental?: string;
  restaurants?: string;
  generating?: boolean;
  sectionErrors?: Record<string, string>; // section id → why it is missing
  // Structured JSON for interactive UI
  structuredItinerary?: StructuredItinerary;
  structuredRestaurants?: StructuredRestaurants;
  // Collaboration
  collaborators?: string[];
  // Interactive state (activity/restaurant voting, tagging, ordering)
  activityTags?: Record<string, ActivityTag>;
  activityUpvotes?: Record<string, number>;
  selectedActivities?: Record<string, string>;  // slot_id → chosen activity id
  selectedRestaurants?: Record<string, string>; // slot_id → chosen restaurant id
  restaurantTags?: Record<string, ActivityTag>;
  restaurantUpvotes?: Record<string, number>;
  activitySlotOrder?: Record<string, string[]>; // day key → slot id order
  restaurantSlotOrder?: Record<string, string[]>; // dest key → slot id order
};

const TRIPS_KEY = 'tripplanner_myTrips';

export function App() {
  const [activeTrip, setActiveTrip] = useState<Trip | null>(null);
  const [myTrips, setMyTrips] = useState<Trip[]>([]);
  const [activeTab, setActiveTab] = useState<'home' | 'myTrips'>('home');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [initialTripData, setInitialTripData] = useState<Partial<Trip> | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(TRIPS_KEY);
      if (saved) setMyTrips(JSON.parse(saved));
    } catch {}
  }, []);

  // Always change the latest list: a trip can finish generating after others were added or deleted.
  const changeTrips = (change: (trips: Trip[]) => Trip[]) => {
    setMyTrips((current) => {
      const updated = change(current);
      try { localStorage.setItem(TRIPS_KEY, JSON.stringify(updated)); } catch {}
      return updated;
    });
  };

  const handleCreateTrip = (initialData: Partial<Trip> | null = null) => {
    setInitialTripData(initialData);
    setIsCreateModalOpen(true);
  };

  const handleTripCreated = (newTrip: Trip) => {
    const trip: Trip = { ...newTrip, id: newTrip.id || Date.now() };
    changeTrips((trips) => [...trips, trip]);
    setActiveTrip(trip);
    setActiveTab('myTrips');
    setIsCreateModalOpen(false);
    setInitialTripData(null);
  };

  const handleTripUpdated = (updatedTrip: Trip) => {
    changeTrips((trips) => trips.map((t) => (t.id === updatedTrip.id ? updatedTrip : t)));
    setActiveTrip((current) => (current?.id === updatedTrip.id ? updatedTrip : current));
  };

  const handleTripDeleted = (trip: Trip) => {
    if (!window.confirm(`Delete "${trip.name}"? This can't be undone.`)) return;
    changeTrips((trips) => trips.filter((t) => t.id !== trip.id));
  };

  const renderContent = () => {
    if (activeTrip) {
      return (
        <TripDashboard
          trip={activeTrip}
          onTripUpdated={handleTripUpdated}
        />
      );
    }
    switch (activeTab) {
      case 'home':
        return <HomeTab onCreateTrip={handleCreateTrip} />;
      case 'myTrips':
        return (
          <MyTripsTab
            trips={myTrips}
            setActiveTrip={setActiveTrip}
            onCreateTrip={handleCreateTrip}
            onDeleteTrip={handleTripDeleted}
          />
        );
      default:
        return <HomeTab onCreateTrip={handleCreateTrip} />;
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#f0f2f5] w-full">
      <Header activeTrip={activeTrip} setActiveTrip={setActiveTrip} myTrips={myTrips} />
      {!activeTrip && (
        <Navigation activeTab={activeTab} setActiveTab={setActiveTab} />
      )}
      {activeTrip && (
        <div className="container max-w-7xl mx-auto px-4 py-3">
          <button
            onClick={() => setActiveTrip(null)}
            className="text-[#1877F2] font-medium text-sm hover:underline"
          >
            ← Back to {activeTab === 'home' ? 'Home' : 'My Trips'}
          </button>
        </div>
      )}
      {renderContent()}
      {isCreateModalOpen && (
        <CreateTripModal
          onClose={() => { setIsCreateModalOpen(false); setInitialTripData(null); }}
          onCreate={handleTripCreated}
          initialData={initialTripData}
        />
      )}
    </div>
  );
}
