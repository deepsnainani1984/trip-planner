import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Map, Users, Loader2, CheckCircle2, Share2, AlertTriangle } from 'lucide-react';
import { Trip } from '../App';
import { DraggableItinerary, StructuredItinerary, ActivityTag } from './DraggableItinerary';
import { DraggableRestaurants, StructuredRestaurants } from './DraggableRestaurants';
import { ShareTripPanel } from './ShareTripPanel';
import { PresenceBar } from './PresenceBar';
import { useCollaboration, CollabMessage } from '../hooks/useCollaboration';

interface TripDashboardProps {
  trip: Trip;
  onTripUpdated: (trip: Trip) => void;
}

type Section = 'itinerary' | 'hotels' | 'car_rental' | 'restaurants';
type SectionStatus = 'pending' | 'loading' | 'done' | 'error';

const SECTIONS: { id: Section; label: string; emoji: string }[] = [
  { id: 'itinerary', label: 'Itinerary', emoji: '🗺️' },
  { id: 'hotels', label: 'Hotels', emoji: '🏨' },
  { id: 'car_rental', label: 'Car Rental', emoji: '🚗' },
  { id: 'restaurants', label: 'Restaurants', emoji: '🍽️' },
];

// Stable client ID: persisted in sessionStorage so that the same browser tab
// always uses the same ID for the lifetime of the session.
function getClientId(): string {
  const key = 'tripplanner_client_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = `user-${Math.random().toString(36).slice(2, 9)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

function renderMarkdown(text: string): string {
  return text
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`)
    .replace(/\n\n/g, '</p><p>')
    .replace(/^(?!<[hul])(.+)$/gm, '<p>$1</p>');
}

function SectionPlaceholder({ error, waiting }: { error?: string; waiting: string }) {
  if (!error) return <p className="text-gray-400 text-sm animate-pulse">{waiting}</p>;
  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-amber-700">
      <AlertTriangle size={16} className="flex-shrink-0" />
      {error}
    </p>
  );
}

export function TripDashboard({ trip, onTripUpdated }: TripDashboardProps) {
  const clientId = getClientId();
  const [activeTab, setActiveTab] = useState<Section>('itinerary');
  const [content, setContent] = useState<Record<Section, string>>({
    itinerary: trip.itinerary || '',
    hotels: trip.hotels || '',
    car_rental: trip.car_rental || '',
    restaurants: trip.restaurants || '',
  });
  const [statuses, setStatuses] = useState<Record<Section, SectionStatus>>({
    itinerary: trip.itinerary ? 'done' : trip.sectionErrors?.itinerary ? 'error' : 'pending',
    hotels: trip.hotels ? 'done' : trip.sectionErrors?.hotels ? 'error' : 'pending',
    car_rental: trip.car_rental ? 'done' : trip.sectionErrors?.car_rental ? 'error' : 'pending',
    restaurants: trip.restaurants ? 'done' : trip.sectionErrors?.restaurants ? 'error' : 'pending',
  });
  const [sectionErrors, setSectionErrors] = useState<Record<string, string>>(trip.sectionErrors || {});
  const [statusMsg, setStatusMsg] = useState('');
  const [agentsDone, setAgentsDone] = useState(!trip.generating);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const hasStarted = useRef(false);

  // ── Interactive collaborative state ───────────────────────────────────────
  const [activityTags, setActivityTags] = useState<Record<string, ActivityTag>>(trip.activityTags || {});
  const [activityUpvotes, setActivityUpvotes] = useState<Record<string, number>>(trip.activityUpvotes || {});
  const [selectedActivities, setSelectedActivities] = useState<Record<string, string>>(trip.selectedActivities || {});
  const [selectedRestaurants, setSelectedRestaurants] = useState<Record<string, string>>(trip.selectedRestaurants || {});
  const [restaurantTags, setRestaurantTags] = useState<Record<string, ActivityTag>>(trip.restaurantTags || {});
  const [restaurantUpvotes, setRestaurantUpvotes] = useState<Record<string, number>>(trip.restaurantUpvotes || {});
  const [activitySlotOrder, setActivitySlotOrder] = useState<Record<string, string[]>>(trip.activitySlotOrder || {});
  const [restaurantSlotOrder, setRestaurantSlotOrder] = useState<Record<string, string[]>>(trip.restaurantSlotOrder || {});

  // Ref snapshots for use in the collaboration callback (avoids stale closures)
  const activityTagsRef = useRef(activityTags);
  activityTagsRef.current = activityTags;
  const activityUpvotesRef = useRef(activityUpvotes);
  activityUpvotesRef.current = activityUpvotes;
  const restaurantTagsRef = useRef(restaurantTags);
  restaurantTagsRef.current = restaurantTags;
  const restaurantUpvotesRef = useRef(restaurantUpvotes);
  restaurantUpvotesRef.current = restaurantUpvotes;

  // ── Handle messages from OTHER collaborators ──────────────────────────────
  const handleCollabMessage = useCallback((msg: CollabMessage) => {
    switch (msg.type) {
      case 'tag_change': {
        const updated = { ...activityTagsRef.current, [msg.activity_id]: msg.tag as ActivityTag };
        setActivityTags(updated);
        onTripUpdated({ ...trip, activityTags: updated });
        break;
      }
      case 'upvote': {
        const updated = { ...activityUpvotesRef.current, [msg.activity_id]: (activityUpvotesRef.current[msg.activity_id] || 0) + 1 };
        setActivityUpvotes(updated);
        onTripUpdated({ ...trip, activityUpvotes: updated });
        break;
      }
      case 'select_activity': {
        setSelectedActivities((prev) => ({ ...prev, [msg.slot_id]: msg.activity_id }));
        break;
      }
      case 'select_rest': {
        setSelectedRestaurants((prev) => ({ ...prev, [msg.slot_id]: msg.restaurant_id }));
        break;
      }
      case 'reorder_slots': {
        setActivitySlotOrder((prev) => ({ ...prev, [`day-${msg.day}`]: msg.new_order }));
        break;
      }
      case 'reorder_rests': {
        setRestaurantSlotOrder((prev) => ({ ...prev, [`dest-${msg.destination}`]: msg.new_order }));
        break;
      }
      case 'restaurant_tag': {
        const updated = { ...restaurantTagsRef.current, [msg.restaurant_id]: msg.tag as ActivityTag };
        setRestaurantTags(updated);
        onTripUpdated({ ...trip, restaurantTags: updated });
        break;
      }
      case 'restaurant_upvote': {
        const updated = { ...restaurantUpvotesRef.current, [msg.restaurant_id]: (restaurantUpvotesRef.current[msg.restaurant_id] || 0) + 1 };
        setRestaurantUpvotes(updated);
        onTripUpdated({ ...trip, restaurantUpvotes: updated });
        break;
      }
    }
  }, [trip, onTripUpdated]);

  // ── Real-time collaboration WebSocket ─────────────────────────────────────
  const { sendUpdate, onlineCount, connectionStatus } = useCollaboration({
    tripId: trip.id,
    clientId,
    onMessage: handleCollabMessage,
  });

  // ── Persist to localStorage & broadcast ───────────────────────────────────
  const persistInteractiveState = (patch: Partial<Trip>) => {
    onTripUpdated({ ...trip, ...patch });
  };

  const handleTagChange = (id: string, tag: ActivityTag) => {
    const updated = { ...activityTags, [id]: tag };
    setActivityTags(updated);
    persistInteractiveState({ activityTags: updated });
    sendUpdate({ type: 'tag_change', activity_id: id, tag });
  };

  const handleUpvote = (id: string) => {
    const updated = { ...activityUpvotes, [id]: (activityUpvotes[id] || 0) + 1 };
    setActivityUpvotes(updated);
    persistInteractiveState({ activityUpvotes: updated });
    sendUpdate({ type: 'upvote', activity_id: id });
  };

  const handleSelectActivity = (slotId: string, actId: string) => {
    const updated = { ...selectedActivities, [slotId]: actId };
    setSelectedActivities(updated);
    persistInteractiveState({ selectedActivities: updated });
    sendUpdate({ type: 'select_activity', slot_id: slotId, activity_id: actId });
  };

  const handleReorderSlots = (day: number, newOrder: string[]) => {
    const updated = { ...activitySlotOrder, [`day-${day}`]: newOrder };
    setActivitySlotOrder(updated);
    persistInteractiveState({ activitySlotOrder: updated });
    sendUpdate({ type: 'reorder_slots', day, new_order: newOrder });
  };

  const handleRestaurantTagChange = (id: string, tag: ActivityTag) => {
    const updated = { ...restaurantTags, [id]: tag };
    setRestaurantTags(updated);
    persistInteractiveState({ restaurantTags: updated });
    sendUpdate({ type: 'restaurant_tag', restaurant_id: id, tag });
  };

  const handleRestaurantUpvote = (id: string) => {
    const updated = { ...restaurantUpvotes, [id]: (restaurantUpvotes[id] || 0) + 1 };
    setRestaurantUpvotes(updated);
    persistInteractiveState({ restaurantUpvotes: updated });
    sendUpdate({ type: 'restaurant_upvote', restaurant_id: id });
  };

  const handleSelectRestaurant = (slotId: string, restId: string) => {
    const updated = { ...selectedRestaurants, [slotId]: restId };
    setSelectedRestaurants(updated);
    persistInteractiveState({ selectedRestaurants: updated });
    sendUpdate({ type: 'select_rest', slot_id: slotId, restaurant_id: restId });
  };

  const handleReorderRestaurantSlots = (destination: string, newOrder: string[]) => {
    const updated = { ...restaurantSlotOrder, [`dest-${destination}`]: newOrder };
    setRestaurantSlotOrder(updated);
    persistInteractiveState({ restaurantSlotOrder: updated });
    sendUpdate({ type: 'reorder_rests', destination, new_order: newOrder });
  };

  // ── SSE streaming on mount (when generating) ──────────────────────────────
  useEffect(() => {
    if (!trip.generating || hasStarted.current) return;
    hasStarted.current = true;
    startStreaming();
  }, [trip.id]);

  const startStreaming = async () => {
    // Place names contain commas ("Paris, France"), so never split the label.
    const destinations = trip.destinations?.length ? trip.destinations : [trip.destination];
    const startingPoint = trip.startingPoint || destinations[0];

    const body = {
      starting_point: startingPoint,
      destinations,
      start_date: trip.startDate || new Date().toISOString().split('T')[0],
      end_date: trip.endDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      num_travelers: trip.numTravelers || 1,
      traveler_type: trip.travelerType || 'solo',
      budget_min_per_night: trip.budgetMin ?? null,
      budget_max_per_night: trip.budgetMax ?? null,
      dietary_preferences: trip.dietary || [],
      destination_days: trip.destinationDays ?? null,
      return_to_start: trip.returnToStart ?? true,
    };

    try {
      const response = await fetch('/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) throw new Error(`The server returned an error (${response.status}).`);

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const updatedContent: Record<Section, string> = { ...content };
      const errors: Record<string, string> = {};
      let finished = false;
      let structuredItinerary: StructuredItinerary | undefined;
      let structuredRestaurants: StructuredRestaurants | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop()!;

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          let event: any;
          try { event = JSON.parse(line.slice(6)); } catch { continue; }

          if (event.type === 'progress') {
            setStatusMsg(event.message);
          } else if (event.type === 'agents_done') {
            setAgentsDone(true);
            setStatusMsg(event.message || 'Agents done!');
          } else if (event.type === 'structured_data') {
            structuredItinerary = (event.itinerary ?? undefined) as StructuredItinerary | undefined;
            structuredRestaurants = (event.restaurants ?? undefined) as StructuredRestaurants | undefined;
          } else if (event.type === 'section_start') {
            const sec = event.section as Section;
            setStatuses((s) => ({ ...s, [sec]: 'loading' }));
            setActiveTab(sec);
          } else if (event.type === 'chunk') {
            const sec = event.section as Section;
            updatedContent[sec] = (updatedContent[sec] || '') + event.text;
            setContent((c) => ({ ...c, [sec]: updatedContent[sec] }));
          } else if (event.type === 'section_done') {
            const sec = event.section as Section;
            setStatuses((s) => ({ ...s, [sec]: 'done' }));
          } else if (event.type === 'section_error') {
            const sec = event.section as Section;
            // The interactive view only needs the structured data, so a failed write-up is harmless there.
            const hasStructured =
              (sec === 'itinerary' && structuredItinerary) || (sec === 'restaurants' && structuredRestaurants);
            if (hasStructured) {
              setStatuses((s) => ({ ...s, [sec]: 'done' }));
            } else {
              errors[sec] = event.message;
              setSectionErrors((e) => ({ ...e, [sec]: event.message }));
              setStatuses((s) => ({ ...s, [sec]: 'error' }));
              // Drop half-written text so it isn't mistaken for a complete section.
              updatedContent[sec] = '';
              setContent((c) => ({ ...c, [sec]: '' }));
            }
          } else if (event.type === 'done') {
            finished = true;
          } else if (event.type === 'error') {
            throw new Error(event.message);
          }
        }
      }

      if (!finished) throw new Error('The connection closed before the plan was finished.');

      const completedTrip: Trip = {
        ...trip,
        generating: false,
        itinerary: updatedContent.itinerary,
        hotels: updatedContent.hotels,
        car_rental: updatedContent.car_rental,
        restaurants: updatedContent.restaurants,
        structuredItinerary,
        structuredRestaurants,
        sectionErrors: errors,
      };
      onTripUpdated(completedTrip);
    } catch (err: any) {
      // The trip stays marked as generating, so reopening it tries again.
      const message = `${err.message} Go back and reopen this trip to retry.`;
      setAgentsDone(true);
      setSectionErrors(Object.fromEntries(SECTIONS.map(({ id }) => [id, message])));
      setStatuses({ itinerary: 'error', hotels: 'error', car_rental: 'error', restaurants: 'error' });
      setContent({ itinerary: '', hotels: '', car_rental: '', restaurants: '' });
      setStatusMsg('');
    }
  };

  const structuredItinerary = trip.structuredItinerary;
  const structuredRestaurants = trip.structuredRestaurants;

  return (
    <div className="flex-1 container max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-4 gap-6">
      {showSharePanel && (
        <ShareTripPanel
          trip={trip}
          onClose={() => setShowSharePanel(false)}
          onTripUpdated={onTripUpdated}
        />
      )}

      {/* Main content */}
      <div className="lg:col-span-3 flex flex-col gap-4">
        {/* Trip header */}
        <div className="bg-white rounded-xl shadow-sm p-6">
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                <Map size={24} className="text-[#1877F2]" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-800">{trip.name}</h1>
                <div className="flex items-center text-gray-500 text-sm gap-2 flex-wrap mt-0.5">
                  <span>{trip.destination}</span>
                  {trip.startDate && trip.endDate && (
                    <>
                      <span>•</span>
                      <span>{new Date(trip.startDate).toLocaleDateString()} – {new Date(trip.endDate).toLocaleDateString()}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {/* Live presence indicator */}
              <PresenceBar
                onlineCount={onlineCount}
                connectionStatus={connectionStatus}
                clientId={clientId}
                collaborators={trip.collaborators}
              />
              <button
                id="share-trip-btn"
                onClick={() => setShowSharePanel(true)}
                className="flex items-center gap-2 px-3 py-2 bg-[#1877F2] text-white text-sm font-medium rounded-lg hover:bg-blue-600 transition-colors ml-2"
              >
                <Share2 size={15} />
                Share
              </button>
            </div>
          </div>

          {/* Tab bar */}
          <div className="flex items-center space-x-1 border-b overflow-x-auto">
            {SECTIONS.map(({ id, label, emoji }) => {
              const status = statuses[id];
              return (
                <button
                  key={id}
                  id={`tab-${id}`}
                  onClick={() => setActiveTab(id)}
                  className={`px-4 py-2 font-medium text-sm whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                    activeTab === id
                      ? 'text-[#1877F2] border-b-2 border-[#1877F2]'
                      : 'text-gray-600 hover:bg-gray-50 rounded-t-md'
                  }`}
                >
                  <span>{emoji} {label}</span>
                  {status === 'loading' && <Loader2 size={13} className="animate-spin text-blue-400" />}
                  {status === 'done' && <CheckCircle2 size={13} className="text-green-500" />}
                  {status === 'error' && <AlertTriangle size={13} className="text-amber-500" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* AI progress card */}
        {!agentsDone && (
          <div className="bg-white rounded-xl shadow-sm p-6">
            <h2 className="text-base font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <Loader2 size={18} className="animate-spin text-blue-500" />
              AI agents are planning your trip…
            </h2>
            <div className="space-y-3 text-sm text-gray-600">
              {[
                { key: 'itinerary', label: 'Itinerary Planner — Google Maps + Gemini' },
                { key: 'hotels', label: 'Hotel Agent — Google Places + Gemini' },
                { key: 'car_rental', label: 'Car Rental Agent — Google Places + Gemini' },
                { key: 'restaurants', label: 'Restaurant Agent — Google Places + Gemini' },
              ].map(({ key, label }) => {
                const s = statuses[key as Section];
                return (
                  <div key={key} className="flex items-center gap-2">
                    {s === 'done' ? <CheckCircle2 size={16} className="text-green-500 flex-shrink-0" />
                      : s === 'loading' ? <Loader2 size={16} className="animate-spin text-blue-500 flex-shrink-0" />
                      : <div className="w-4 h-4 rounded-full border-2 border-gray-300 flex-shrink-0" />}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
            {statusMsg && <p className="mt-3 text-xs text-gray-400">{statusMsg}</p>}
          </div>
        )}

        {/* Active Tab Content */}
        <div className="bg-white rounded-xl shadow-sm p-6 flex-1">
          {activeTab === 'itinerary' && (
            structuredItinerary ? (
              <DraggableItinerary
                itinerary={structuredItinerary}
                tags={activityTags}
                upvotes={activityUpvotes}
                selectedActivities={selectedActivities}
                slotOrder={activitySlotOrder}
                onTagChange={handleTagChange}
                onUpvote={handleUpvote}
                onSelectActivity={handleSelectActivity}
                onReorderSlots={handleReorderSlots}
              />
            ) : content.itinerary ? (
              <div className="prose text-gray-800 text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(content.itinerary) }} />
            ) : (
              <SectionPlaceholder error={sectionErrors.itinerary} waiting="Waiting for itinerary agent…" />
            )
          )}

          {activeTab === 'hotels' && (
            content.hotels ? (
              <div className="prose text-gray-800 text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(content.hotels) }} />
            ) : (
              <SectionPlaceholder error={sectionErrors.hotels} waiting="Waiting for hotel agent…" />
            )
          )}

          {activeTab === 'car_rental' && (
            content.car_rental ? (
              <div className="prose text-gray-800 text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(content.car_rental) }} />
            ) : (
              <SectionPlaceholder error={sectionErrors.car_rental} waiting="Waiting for car rental agent…" />
            )
          )}

          {activeTab === 'restaurants' && (
            structuredRestaurants ? (
              <DraggableRestaurants
                restaurants={structuredRestaurants}
                tags={restaurantTags}
                upvotes={restaurantUpvotes}
                selectedRestaurants={selectedRestaurants}
                slotOrder={restaurantSlotOrder}
                onTagChange={handleRestaurantTagChange}
                onUpvote={handleRestaurantUpvote}
                onSelectRestaurant={handleSelectRestaurant}
                onReorderSlots={handleReorderRestaurantSlots}
              />
            ) : content.restaurants ? (
              <div className="prose text-gray-800 text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(content.restaurants) }} />
            ) : (
              <SectionPlaceholder error={sectionErrors.restaurants} waiting="Waiting for restaurant agent…" />
            )
          )}
        </div>
      </div>

      {/* Sidebar */}
      <div className="lg:col-span-1 space-y-4">
        {/* Trip details */}
        <div className="bg-white rounded-xl shadow-sm p-4">
          <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <Users size={16} className="text-gray-500" />
            Trip Details
          </h3>
          <div className="space-y-2 text-sm text-gray-600">
            {trip.startingPoint && (
              <div className="flex justify-between">
                <span className="text-gray-500">From</span>
                <span className="font-medium text-right max-w-[120px] truncate">{trip.startingPoint}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-500">Travelers</span>
              <span className="font-medium">{trip.numTravelers || 1}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Type</span>
              <span className="font-medium capitalize">{trip.travelerType || 'Solo'}</span>
            </div>
            {trip.budgetMin && (
              <div className="flex justify-between">
                <span className="text-gray-500">Budget/night</span>
                <span className="font-medium">${trip.budgetMin}–${trip.budgetMax}</span>
              </div>
            )}
            {trip.dietary && trip.dietary.length > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">Dietary</span>
                <span className="font-medium">{trip.dietary.join(', ')}</span>
              </div>
            )}
          </div>
        </div>

        {/* Collaborators */}
        {(trip.collaborators || []).length > 0 && (
          <div className="bg-white rounded-xl shadow-sm p-4">
            <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2 text-sm">
              <Users size={15} className="text-blue-500" />
              Collaborators
            </h3>
            <div className="space-y-2">
              {(trip.collaborators || []).map((email) => (
                <div key={email} className="flex items-center gap-2 text-sm">
                  <div className="w-7 h-7 bg-blue-100 rounded-full flex items-center justify-center text-xs font-bold text-blue-600">
                    {email[0].toUpperCase()}
                  </div>
                  <span className="text-gray-600 truncate">{email}</span>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowSharePanel(true)}
              className="mt-3 w-full text-sm text-center text-[#1877F2] hover:underline font-medium"
            >
              + Invite more
            </button>
          </div>
        )}

        {/* AI + collab status */}
        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-4 border border-blue-100">
          <h3 className="font-semibold text-gray-800 mb-2 text-sm">🤖 AI + Live Collaboration</h3>
          <p className="text-xs text-gray-600 leading-relaxed">
            {Object.values(statuses).every((s) => s === 'error')
              ? 'This plan could not be generated.'
              : agentsDone
              ? 'Your trip plan is ready! Drag activities, select alternatives, and tag Must Do / Should Do / Can Skip. Changes sync live to all collaborators.'
              : 'Gemini AI is building your plan. Once ready, you and your collaborators can vote and reorder in real time.'}
          </p>
          {connectionStatus === 'connected' && onlineCount > 1 && (
            <div className="mt-2 bg-green-50 border border-green-200 rounded-lg px-2 py-1.5 text-xs text-green-700 font-medium">
              🟢 {onlineCount} people viewing — changes sync instantly
            </div>
          )}
          {connectionStatus === 'disconnected' && (
            <div className="mt-2 bg-red-50 border border-red-200 rounded-lg px-2 py-1.5 text-xs text-red-600">
              ⚠️ Offline — reconnecting…
            </div>
          )}
          {statusMsg && agentsDone && (
            <p className="text-xs text-green-600 mt-2 font-medium">{statusMsg}</p>
          )}
        </div>
      </div>
    </div>
  );
}
