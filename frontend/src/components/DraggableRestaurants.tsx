import React, { useState } from 'react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  sortableKeyboardCoordinates,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Star, Clock, Route, GripVertical, ChevronDown, ChevronUp, ThumbsUp, Tag, Utensils } from 'lucide-react';
import { ActivityTag } from './DraggableItinerary';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Restaurant {
  id: string;
  name: string;
  cuisine_type: string;
  dietary_options: string[];
  price_range: string;
  rating: number;
  estimated_time_min: number;
  distance_from_hotel_km: number;
  highlights: string[];
  dietary_note: string;
}

export interface RestaurantSlot {
  slot_id: string;
  meal_type: 'Breakfast' | 'Lunch' | 'Dinner' | 'All-day';
  primary: Restaurant;
  alternatives: Restaurant[];
}

export interface StructuredRestaurants {
  restaurants_by_destination: Record<string, RestaurantSlot[]>;
  general_tips: string;
}

// ── Tag button ─────────────────────────────────────────────────────────────────

const TAG_CONFIG: Record<NonNullable<ActivityTag>, { label: string; color: string }> = {
  must_do: { label: '🔥 Must Try', color: 'bg-red-100 text-red-700 border-red-300' },
  should_do: { label: '✅ Should Go', color: 'bg-green-100 text-green-700 border-green-300' },
  can_skip: { label: '⏭️ Can Skip', color: 'bg-gray-100 text-gray-500 border-gray-200' },
};

function TagButton({ id, current, onChange }: { id: string; current: ActivityTag; onChange: (id: string, tag: ActivityTag) => void }) {
  const order: NonNullable<ActivityTag>[] = ['must_do', 'should_do', 'can_skip'];
  const cycle = () => {
    if (!current) onChange(id, 'must_do');
    else {
      const idx = order.indexOf(current);
      onChange(id, idx < order.length - 1 ? order[idx + 1] : null);
    }
  };
  const cfg = current ? TAG_CONFIG[current] : null;
  return (
    <button
      onClick={cycle}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-all ${
        cfg ? cfg.color : 'bg-gray-50 text-gray-400 border-dashed border-gray-300 hover:border-gray-400'
      }`}
    >
      <Tag size={10} />
      {cfg ? cfg.label : 'Tag'}
    </button>
  );
}

// ── Restaurant Card ───────────────────────────────────────────────────────────

function RestaurantCard({
  restaurant,
  isSelected,
  isPrimary,
  tag,
  upvotes,
  onSelect,
  onTagChange,
  onUpvote,
}: {
  restaurant: Restaurant;
  isSelected: boolean;
  isPrimary: boolean;
  tag: ActivityTag;
  upvotes: number;
  onSelect: () => void;
  onTagChange: (id: string, tag: ActivityTag) => void;
  onUpvote: (id: string) => void;
}) {
  return (
    <div
      className={`rounded-xl border p-3 transition-all cursor-pointer ${
        isSelected
          ? 'border-orange-400 bg-orange-50 shadow-sm'
          : 'border-gray-200 bg-white hover:border-orange-200 hover:shadow-sm'
      }`}
      onClick={onSelect}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {isPrimary && isSelected && (
              <span className="text-xs bg-orange-500 text-white px-1.5 py-0.5 rounded font-medium">AI Pick</span>
            )}
            <span className="text-sm font-semibold text-gray-800">{restaurant.name}</span>
            <span className="text-xs text-orange-500 font-medium">{restaurant.price_range}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">{restaurant.cuisine_type}</p>

          <div className="flex flex-wrap items-center gap-3 mt-2">
            {restaurant.rating > 0 && (
              <span className="flex items-center gap-1 text-xs text-amber-600">
                <Star size={11} fill="currentColor" />
                {restaurant.rating.toFixed(1)}
              </span>
            )}
            {restaurant.estimated_time_min > 0 && (
              <span className="flex items-center gap-1 text-xs text-gray-500">
                <Clock size={11} />
                ~{restaurant.estimated_time_min} min
              </span>
            )}
            {restaurant.distance_from_hotel_km > 0 && (
              <span className="flex items-center gap-1 text-xs text-gray-500">
                <Route size={11} />
                {restaurant.distance_from_hotel_km} km
              </span>
            )}
          </div>

          {restaurant.dietary_options?.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {restaurant.dietary_options.map((d) => (
                <span key={d} className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">{d}</span>
              ))}
            </div>
          )}

          {restaurant.highlights?.length > 0 && (
            <p className="text-xs text-gray-500 mt-1.5">⭐ {restaurant.highlights[0]}</p>
          )}

          {restaurant.dietary_note && (
            <p className="text-xs text-blue-600 mt-1 italic">🥗 {restaurant.dietary_note}</p>
          )}
        </div>

        <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); onUpvote(restaurant.id); }}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors border ${
              upvotes > 0 ? 'bg-orange-50 text-orange-600 border-orange-200' : 'bg-white text-gray-400 border-gray-200 hover:border-orange-200 hover:text-orange-500'
            }`}
          >
            <ThumbsUp size={11} />
            {upvotes > 0 && upvotes}
          </button>
          <div onClick={(e) => e.stopPropagation()}>
            <TagButton id={restaurant.id} current={tag} onChange={onTagChange} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Sortable Meal Slot ────────────────────────────────────────────────────────

const MEAL_EMOJI: Record<string, string> = { Breakfast: '🌅', Lunch: '☀️', Dinner: '🌙', 'All-day': '🍽️' };

function SortableRestaurantSlot({
  slot,
  tags,
  upvotes,
  selected,
  onTagChange,
  onUpvote,
  onSelect,
}: {
  slot: RestaurantSlot;
  tags: Record<string, ActivityTag>;
  upvotes: Record<string, number>;
  selected: string;
  onTagChange: (id: string, tag: ActivityTag) => void;
  onUpvote: (id: string) => void;
  onSelect: (slotId: string, restId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.slot_id });
  const [showAlts, setShowAlts] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const selectedId = selected || slot.primary.id;

  return (
    <div ref={setNodeRef} style={style} className="bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 bg-white border-b border-gray-100">
        <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-gray-100 touch-none">
          <GripVertical size={16} className="text-gray-400" />
        </div>
        <span className="text-sm">{MEAL_EMOJI[slot.meal_type] || '🍽️'}</span>
        <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">{slot.meal_type}</span>
        <div className="flex-1" />
        <button
          onClick={() => setShowAlts(!showAlts)}
          className="flex items-center gap-1 text-xs text-orange-500 hover:text-orange-700 font-medium px-2 py-1 rounded hover:bg-orange-50 transition-colors"
        >
          {showAlts ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {showAlts ? 'Hide' : `${slot.alternatives.length} alternatives`}
        </button>
      </div>
      <div className="p-3 space-y-2">
        <RestaurantCard
          restaurant={slot.primary}
          isSelected={selectedId === slot.primary.id}
          isPrimary={true}
          tag={tags[slot.primary.id] || null}
          upvotes={upvotes[slot.primary.id] || 0}
          onSelect={() => onSelect(slot.slot_id, slot.primary.id)}
          onTagChange={onTagChange}
          onUpvote={onUpvote}
        />
        {showAlts && slot.alternatives.map((alt) => (
          <RestaurantCard
            key={alt.id}
            restaurant={alt}
            isSelected={selectedId === alt.id}
            isPrimary={false}
            tag={tags[alt.id] || null}
            upvotes={upvotes[alt.id] || 0}
            onSelect={() => onSelect(slot.slot_id, alt.id)}
            onTagChange={onTagChange}
            onUpvote={onUpvote}
          />
        ))}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

interface DraggableRestaurantsProps {
  restaurants: StructuredRestaurants;
  tags: Record<string, ActivityTag>;
  upvotes: Record<string, number>;
  selectedRestaurants: Record<string, string>;
  slotOrder: Record<string, string[]>;
  onTagChange: (id: string, tag: ActivityTag) => void;
  onUpvote: (id: string) => void;
  onSelectRestaurant: (slotId: string, restId: string) => void;
  onReorderSlots: (destination: string, newOrder: string[]) => void;
}

export function DraggableRestaurants({
  restaurants,
  tags,
  upvotes,
  selectedRestaurants,
  slotOrder,
  onTagChange,
  onUpvote,
  onSelectRestaurant,
  onReorderSlots,
}: DraggableRestaurantsProps) {
  const destinations = Object.keys(restaurants.restaurants_by_destination);
  const [activeDestIdx, setActiveDestIdx] = useState(0);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  if (destinations.length === 0) return <p className="text-sm text-gray-400">No restaurant data available.</p>;

  const activeDest = destinations[activeDestIdx];
  const allSlots = restaurants.restaurants_by_destination[activeDest] || [];
  const destSlotOrder = slotOrder[`dest-${activeDest}`] || allSlots.map((s) => s.slot_id);
  const orderedSlots = destSlotOrder
    .map((id) => allSlots.find((s) => s.slot_id === id))
    .filter(Boolean) as RestaurantSlot[];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = destSlotOrder.indexOf(active.id as string);
    const newIdx = destSlotOrder.indexOf(over.id as string);
    onReorderSlots(activeDest, arrayMove(destSlotOrder, oldIdx, newIdx));
  };

  return (
    <div>
      {/* Destination tabs */}
      {destinations.length > 1 && (
        <div className="flex gap-1 overflow-x-auto pb-1 mb-4">
          {destinations.map((dest, i) => (
            <button
              key={dest}
              onClick={() => setActiveDestIdx(i)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                activeDestIdx === i
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-orange-300'
              }`}
            >
              {dest}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 mb-3">
        <Utensils size={16} className="text-orange-500" />
        <h3 className="text-sm font-bold text-gray-700">{activeDest}</h3>
      </div>

      <p className="text-xs text-gray-400 mb-3 flex items-center gap-1">
        <GripVertical size={12} />
        Drag meal slots to reorder · Click to select a restaurant · Tag & upvote to vote with your group
      </p>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={destSlotOrder} strategy={verticalListSortingStrategy}>
          <div className="space-y-3">
            {orderedSlots.map((slot) => (
              <SortableRestaurantSlot
                key={slot.slot_id}
                slot={slot}
                tags={tags}
                upvotes={upvotes}
                selected={selectedRestaurants[slot.slot_id] || slot.primary.id}
                onTagChange={onTagChange}
                onUpvote={onUpvote}
                onSelect={onSelectRestaurant}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {restaurants.general_tips && (
        <div className="mt-4 p-3 bg-orange-50 border border-orange-100 rounded-xl text-xs text-orange-800">
          💡 <strong>Dining Tips:</strong> {restaurants.general_tips}
        </div>
      )}
    </div>
  );
}
