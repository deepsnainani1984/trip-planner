import React from 'react';
import { PlusCircle, Compass, TrendingUp, MapPin, Star, Instagram, Twitter, ExternalLink, ArrowRight } from 'lucide-react';
import { Trip } from '../App';

interface HomeTabProps {
  onCreateTrip: (initialData?: Partial<Trip> | null) => void;
}

const popularDestinations = [
  {
    name: 'Paris, France',
    image: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?ixlib=rb-1.2.1&auto=format&fit=crop&w=1000&q=80',
    description: 'The city of love and lights, perfect for romantic getaways.',
  },
  {
    name: 'Bali, Indonesia',
    image: 'https://images.unsplash.com/photo-1518548419970-58e3b4079ab2?ixlib=rb-1.2.1&auto=format&fit=crop&w=1000&q=80',
    description: 'Tropical paradise with beautiful beaches and cultural experiences.',
  },
  {
    name: 'Tokyo, Japan',
    image: 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?ixlib=rb-1.2.1&auto=format&fit=crop&w=1000&q=80',
    description: 'A fascinating blend of traditional culture and futuristic technology.',
  },
];

const tripIdeas = [
  { title: 'Weekend Getaway', description: 'Quick 2-3 day trips to nearby destinations', icon: <Compass size={24} className="text-[#1877F2]" />, suggested: 'Local attractions' },
  { title: 'Summer Adventure', description: 'Outdoor activities and nature exploration', icon: <TrendingUp size={24} className="text-[#1877F2]" />, suggested: 'National Parks' },
  { title: 'City Exploration', description: 'Cultural immersion in famous metropolitan areas', icon: <MapPin size={24} className="text-[#1877F2]" />, suggested: 'Urban destinations' },
];

const travelPicks = [
  {
    name: 'Emma Watson',
    handle: '@emmawatson',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?ixlib=rb-1.2.1&auto=format&fit=crop&w=256&h=256&q=80',
    destination: 'Santorini, Greece',
    image: 'https://images.unsplash.com/photo-1613395877344-13d4a8e0d49e?ixlib=rb-1.2.1&auto=format&fit=crop&w=800&q=80',
    quote: "The sunsets in Santorini are absolutely breathtaking. It's my favorite place to disconnect and recharge.",
    socialIcon: <Instagram size={16} className="text-pink-500" />,
    followers: '28.5M followers',
  },
  {
    name: 'Anthony Bourdain',
    handle: '@bourdain',
    avatar: 'https://images.unsplash.com/photo-1568602471122-7832951cc4c5?ixlib=rb-1.2.1&auto=format&fit=crop&w=256&h=256&q=80',
    destination: 'Tokyo, Japan',
    image: 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?ixlib=rb-1.2.1&auto=format&fit=crop&w=800&q=80',
    quote: "Tokyo is an endlessly fascinating city. If you're a food lover, you'll never want to leave.",
    socialIcon: <Twitter size={16} className="text-blue-400" />,
    followers: '7.2M followers',
  },
  {
    name: 'Chrissy Teigen',
    handle: '@chrissyteigen',
    avatar: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?ixlib=rb-1.2.1&auto=format&fit=crop&w=256&h=256&q=80',
    destination: 'Amalfi Coast, Italy',
    image: 'https://images.unsplash.com/photo-1533587851505-d119e13fa0d7?ixlib=rb-1.2.1&auto=format&fit=crop&w=800&q=80',
    quote: 'The Amalfi Coast has the perfect mix of amazing food, beautiful beaches, and incredible views. A must-visit!',
    socialIcon: <Instagram size={16} className="text-pink-500" />,
    followers: '38.9M followers',
  },
];

export function HomeTab({ onCreateTrip }: HomeTabProps) {
  return (
    <div className="container max-w-7xl mx-auto px-4 py-6">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-blue-500 to-blue-700 rounded-xl p-8 mb-8 text-white shadow-md">
        <h1 className="text-3xl font-bold mb-2">Welcome to AI Trip Planner</h1>
        <p className="mb-5 opacity-90 max-w-lg">
          Plan, collaborate, and create unforgettable travel experiences — powered by Gemini AI and Google Maps.
        </p>
        <button
          id="hero-create-trip-btn"
          onClick={() => onCreateTrip()}
          className="inline-flex items-center px-5 py-2.5 bg-white text-blue-600 font-semibold rounded-lg hover:bg-blue-50 transition-colors shadow-sm"
        >
          <PlusCircle size={18} className="mr-2" />
          Plan a new trip with AI
        </button>
      </div>

      {/* Travel Picks */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-800">Travel Inspiration</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {travelPicks.map((pick, i) => (
            <div key={i} className="bg-white rounded-xl shadow-sm overflow-hidden hover:shadow-md transition-shadow">
              <div className="h-48 overflow-hidden relative">
                <img src={pick.image} alt={pick.destination} className="w-full h-full object-cover" />
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-4">
                  <h3 className="text-white font-bold">{pick.destination}</h3>
                </div>
              </div>
              <div className="p-4">
                <div className="flex items-center mb-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden mr-3">
                    <img src={pick.avatar} alt={pick.name} className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <div className="font-medium text-gray-800 text-sm">{pick.name}</div>
                    <div className="text-xs flex items-center text-gray-500">
                      {pick.socialIcon}
                      <span className="ml-1">{pick.handle}</span>
                      <span className="mx-1">•</span>
                      <span>{pick.followers}</span>
                    </div>
                  </div>
                </div>
                <p className="text-gray-600 text-sm italic mb-3">"{pick.quote}"</p>
                <button
                  id={`create-inspired-${i}`}
                  onClick={() => onCreateTrip({ destination: pick.destination, name: `Trip to ${pick.destination}` })}
                  className="text-sm font-medium text-[#1877F2] flex items-center hover:underline"
                >
                  Plan a trip inspired by {pick.name.split(' ')[0]}
                  <ExternalLink size={14} className="ml-1" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Popular Destinations */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-800">Popular Destinations</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {popularDestinations.map((dest, i) => (
            <div key={i} className="bg-white rounded-xl shadow-sm overflow-hidden hover:shadow-md transition-shadow">
              <div className="h-40 overflow-hidden">
                <img src={dest.image} alt={dest.name} className="w-full h-full object-cover" />
              </div>
              <div className="p-4">
                <h3 className="font-semibold text-gray-800 mb-1">{dest.name}</h3>
                <p className="text-sm text-gray-600 mb-3">{dest.description}</p>
                <button
                  id={`create-dest-${i}`}
                  onClick={() => onCreateTrip({ destination: dest.name, name: `Trip to ${dest.name}` })}
                  className="text-sm font-medium text-[#1877F2] hover:underline"
                >
                  Plan a trip here
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Trip Ideas */}
      <div>
        <h2 className="text-xl font-bold text-gray-800 mb-4">Quick Trip Ideas</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tripIdeas.map((idea, i) => (
            <div key={i} className="bg-white rounded-xl shadow-sm p-4 flex flex-col hover:shadow-md transition-shadow">
              <div className="flex items-start mb-3">
                <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center mr-3 flex-shrink-0">
                  {idea.icon}
                </div>
                <div>
                  <h3 className="font-semibold text-gray-800 mb-1">{idea.title}</h3>
                  <p className="text-sm text-gray-600">{idea.description}</p>
                </div>
              </div>
              <div className="mt-auto pt-3 border-t flex justify-between items-center">
                <button
                  id={`create-idea-${i}`}
                  onClick={() => onCreateTrip({ name: idea.title })}
                  className="text-sm font-medium text-[#1877F2] hover:underline"
                >
                  Create this type of trip
                </button>
                <ArrowRight size={16} className="text-gray-400" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
