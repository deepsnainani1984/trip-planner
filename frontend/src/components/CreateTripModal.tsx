import React, { useEffect, useState } from 'react';
import { X, Calendar, ChevronRight, Utensils, DollarSign, Users, UserPlus, Mail, MessageCircle } from 'lucide-react';
import { Trip } from '../App';
import { LocationAutocomplete, PlaceSuggestion } from './LocationAutocomplete';
import { DestinationTagInput, DestinationTag } from './DestinationTagInput';
import { BestTimeFinder } from './BestTimeFinder';

interface CreateTripModalProps {
  onClose: () => void;
  onCreate: (trip: Trip) => void;
  initialData?: Partial<Trip> | null;
}

export function CreateTripModal({ onClose, onCreate, initialData }: CreateTripModalProps) {
  const [step, setStep] = useState(1);

  // Step 1
  const [tripName, setTripName] = useState('');
  const [startingPoint, setStartingPoint] = useState('');
  const [startingPointSuggestion, setStartingPointSuggestion] = useState<PlaceSuggestion | null>(null);
  const [destinations, setDestinations] = useState<DestinationTag[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Step 2
  const [returnToStart, setReturnToStart] = useState(true);
  const [numTravelers, setNumTravelers] = useState(1);
  const [travelerType, setTravelerType] = useState<'solo' | 'family'>('solo');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [dietary, setDietary] = useState('');

  // Step 3 — sharing
  const [collaboratorEmail, setCollaboratorEmail] = useState('');
  const [collaborators, setCollaborators] = useState<string[]>([]);

  useEffect(() => {
    if (initialData) {
      setTripName(initialData.name || '');
      if (initialData.startingPoint) setStartingPoint(initialData.startingPoint);
      if (initialData.travelerType === 'family') setTravelerType('family');
      if (initialData.destinations) {
        setDestinations(initialData.destinations.map((label, i) => ({
          id: `dest-${Date.now()}-${i}`, label, days: initialData.destinationDays?.[i] ?? undefined,
        })));
      }
    }
  }, [initialData]);

  const tripDays = startDate && endDate
    ? Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1
    : 7; // matches the default used when no dates are chosen
  const chosenDays = destinations.reduce((sum, d) => sum + (d.days ?? 0), 0);
  const autoStops = destinations.filter((d) => !d.days).length;
  const daysLeft = tripDays - chosenDays;
  const daysMessage = daysLeft < autoStops
    ? `That's more than your ${tripDays}-day trip allows. Longer stays will be shortened.`
    : autoStops > 0
    ? `${daysLeft} of ${tripDays} days will be shared between the stops left on auto.`
    : daysLeft > 0
    ? `${daysLeft} of ${tripDays} days not assigned. They'll be added to your longest stay.`
    : `All ${tripDays} days assigned.`;

  const canStep1 = tripName.trim() && startingPoint.trim() && destinations.length > 0;

  const addCollaborator = () => {
    const email = collaboratorEmail.trim();
    if (!email || !email.includes('@') || collaborators.includes(email)) return;
    setCollaborators([...collaborators, email]);
    setCollaboratorEmail('');
  };

  const handleCreate = () => {
    const trip: Trip = {
      id: Date.now(),
      name: tripName.trim(),
      destination: destinations.map((d) => d.label).join(' • '),
      destinations: destinations.map((d) => d.label),
      startingPoint: startingPoint.trim(),
      destinationDays: destinations.map((d) => d.days ?? null),
      returnToStart,
      startDate,
      endDate,
      numTravelers: Number(numTravelers) || 1,
      travelerType,
      budgetMin: budgetMin ? Number(budgetMin) : null,
      budgetMax: budgetMax ? Number(budgetMax) : null,
      dietary: dietary ? dietary.split(',').map((s) => s.trim()).filter(Boolean) : [],
      collaborators,
      generating: true,
      activityTags: {},
      activityUpvotes: {},
      selectedActivities: {},
      selectedRestaurants: {},
      restaurantTags: {},
      restaurantUpvotes: {},
      activitySlotOrder: {},
      restaurantSlotOrder: {},
    };
    onCreate(trip);
  };

  const STEPS = [
    { label: 'Trip Details', num: 1 },
    { label: 'Preferences', num: 2 },
    { label: 'Share', num: 3 },
  ];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b flex-shrink-0">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">Plan a new trip</h2>
            <div className="flex items-center gap-2 mt-1">
              {STEPS.map((s, i) => (
                <React.Fragment key={s.num}>
                  <span className={`text-xs font-medium ${step === s.num ? 'text-[#1877F2]' : step > s.num ? 'text-green-600' : 'text-gray-400'}`}>
                    {step > s.num ? '✓' : s.num}. {s.label}
                  </span>
                  {i < STEPS.length - 1 && <span className="text-gray-300 text-xs">›</span>}
                </React.Fragment>
              ))}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100 transition-colors">
            <X size={20} className="text-gray-500" />
          </button>
        </div>

        {/* Progress bar */}
        <div className="w-full h-1 bg-gray-100 flex-shrink-0">
          <div
            className="h-1 bg-[#1877F2] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>

        {/* Scrollable body */}
        <div className="p-6 overflow-y-auto flex-1">
          {/* ── Step 1: Trip Details ─────────────────────────────────────── */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Trip name *</label>
                <input
                  id="trip-name-input"
                  type="text"
                  value={tripName}
                  onChange={(e) => setTripName(e.target.value)}
                  placeholder="Summer vacation, Family reunion…"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Starting Point *</label>
                <LocationAutocomplete
                  id="starting-point-input"
                  placeholder="e.g. Seattle, WA"
                  value={startingPoint}
                  onChange={setStartingPoint}
                  onSelect={(s: PlaceSuggestion) => {
                    setStartingPoint(s.description);
                    setStartingPointSuggestion(s);
                  }}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Destinations *
                  <span className="text-gray-400 font-normal ml-1">(add as tags)</span>
                </label>
                <DestinationTagInput
                  tags={destinations}
                  onChange={setDestinations}
                  startingPointLocation={startingPoint}
                />
                <p className="text-xs text-gray-400 mt-1">
                  Type to search or pick from nearby suggestions · Press Enter or click + to add
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  Staying at your starting point for a few days? Add it here as a destination too.
                </p>
                <label className="flex items-center gap-2 mt-2 text-sm text-gray-700">
                  <input
                    id="return-to-start-input"
                    type="checkbox"
                    checked={returnToStart}
                    onChange={(e) => setReturnToStart(e.target.checked)}
                  />
                  Drive back to the starting point at the end
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Start date</label>
                  <div className="relative">
                    <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      id="start-date-input"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">End date</label>
                  <div className="relative">
                    <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      id="end-date-input"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              <BestTimeFinder
                destinations={destinations}
                onChoose={(start, end) => { setStartDate(start); setEndDate(end); }}
              />

              {destinations.length > 0 && (
                <div>
                  <span className="block text-sm font-medium text-gray-700 mb-1">Days at each stop</span>
                  <div className="space-y-1.5">
                    {destinations.map((d) => (
                      <label key={d.id} className="flex items-center justify-between gap-3 text-sm text-gray-700">
                        <span className="truncate">{d.label}</span>
                        <input
                          type="number"
                          min={1}
                          placeholder="Auto"
                          value={d.days ?? ''}
                          onChange={(e) => {
                            const days = Math.floor(Number(e.target.value));
                            setDestinations(destinations.map((x) =>
                              x.id === d.id ? { ...x, days: days >= 1 ? days : undefined } : x
                            ));
                          }}
                          className="w-20 px-2 py-1 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">Stops are visited in this order. {daysMessage}</p>
                </div>
              )}
            </div>
          )}

          {/* ── Step 2: Preferences ──────────────────────────────────────── */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    <Users size={13} className="inline mr-1" />Travelers
                  </label>
                  <input
                    id="num-travelers-input"
                    type="number"
                    min={1}
                    value={numTravelers}
                    onChange={(e) => setNumTravelers(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                  <select
                    id="traveler-type-select"
                    value={travelerType}
                    onChange={(e) => setTravelerType(e.target.value as 'solo' | 'family')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="solo">Solo / Couple</option>
                    <option value="family">Family / Group</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  <DollarSign size={13} className="inline mr-1" />Hotel Budget / Night (USD, optional)
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    id="budget-min-input"
                    type="number"
                    value={budgetMin}
                    onChange={(e) => setBudgetMin(e.target.value)}
                    placeholder="Min e.g. 80"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    id="budget-max-input"
                    type="number"
                    value={budgetMax}
                    onChange={(e) => setBudgetMax(e.target.value)}
                    placeholder="Max e.g. 200"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  <Utensils size={13} className="inline mr-1" />Dietary Preferences
                  <span className="text-gray-400 font-normal ml-1">(optional, comma-separated)</span>
                </label>
                <input
                  id="dietary-input"
                  type="text"
                  value={dietary}
                  onChange={(e) => setDietary(e.target.value)}
                  placeholder="e.g. vegan, gluten-free"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="bg-blue-50 rounded-xl p-3 text-sm text-blue-700 border border-blue-100">
                🤖 Gemini AI will generate your personalized itinerary, hotels, restaurants, and car rentals — with multiple alternatives you can drag, vote on, and tag!
              </div>
            </div>
          )}

          {/* ── Step 3: Share ─────────────────────────────────────────────── */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="text-center py-2">
                <div className="text-3xl mb-2">👥</div>
                <h3 className="font-semibold text-gray-800">Invite your travel companions</h3>
                <p className="text-sm text-gray-500 mt-1">Add friends or family to help plan and vote on activities</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <Mail size={13} className="inline mr-1" />Add by email
                </label>
                <div className="flex gap-2">
                  <input
                    id="collaborator-email-input"
                    type="email"
                    value={collaboratorEmail}
                    onChange={(e) => setCollaboratorEmail(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addCollaborator()}
                    placeholder="friend@example.com"
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={addCollaborator}
                    className="px-3 py-2 bg-[#1877F2] text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition-colors"
                  >
                    <UserPlus size={16} />
                  </button>
                </div>
                {collaborators.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {collaborators.map((email) => (
                      <span key={email} className="flex items-center gap-1 bg-blue-100 text-blue-800 text-xs px-2 py-1 rounded-full">
                        {email}
                        <button onClick={() => setCollaborators(collaborators.filter((e) => e !== email))}>
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="text-center">
                <p className="text-xs text-gray-400 mb-3">Or share the link after creating the trip</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center justify-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl text-green-700 text-sm font-medium">
                    <MessageCircle size={16} />
                    WhatsApp
                    <span className="text-xs text-green-500">(after create)</span>
                  </div>
                  <div className="flex items-center justify-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-700 text-sm font-medium">
                    <Mail size={16} />
                    Email
                    <span className="text-xs text-blue-500">(after create)</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-between px-6 py-4 border-t bg-gray-50 rounded-b-2xl flex-shrink-0">
          {step > 1 ? (
            <button
              onClick={() => setStep(step - 1)}
              className="px-4 py-2 text-gray-700 font-medium hover:bg-gray-100 rounded-lg transition-colors text-sm"
            >
              ← Back
            </button>
          ) : (
            <div />
          )}
          {step < 3 ? (
            <button
              id={`modal-next-step-${step}`}
              onClick={() => setStep(step + 1)}
              disabled={step === 1 && !canStep1}
              className={`px-4 py-2 flex items-center gap-1 rounded-lg font-medium text-sm transition-colors ${
                step === 1 && !canStep1
                  ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  : 'bg-[#1877F2] text-white hover:bg-blue-600'
              }`}
            >
              Next <ChevronRight size={16} />
            </button>
          ) : (
            <button
              id="modal-create-btn"
              onClick={handleCreate}
              className="px-5 py-2 bg-[#1877F2] text-white hover:bg-blue-600 rounded-lg font-semibold text-sm transition-colors"
            >
              ✈️ Plan with AI
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
