import React, { useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  GripVertical,
  Star,
  Clock,
  Route,
  ChevronDown,
  ChevronUp,
  ThumbsUp,
  Tag,
  Car,
  MapPin,
} from 'lucide-react';

// ── Types ────────────────────────────────────────────────────────────────────

export type ActivityTag = 'must_do' | 'should_do' | 'can_skip' | null;

export interface Activity {
  id: string;
  name: string;
  description: string;
  rating: number | null;
  review_count?: number | null;
  duration_hours: number;
  distance_from_previous_km?: number; // only on trips saved by older versions
  category: string;
  tips?: string;
}

export interface DaySlot {
  slot_id: string;
  time_of_day: string;
  primary: Activity;
  alternatives: Activity[];
}

export interface ItineraryDay {
  day: number;
  date: string;
  location: string;
  drive_from: string | null;
  drive_to?: string | null;
  drive_distance: string | null;
  drive_time: string | null;
  drive_warning?: string | null;
  slots: DaySlot[];
}

export interface StructuredItinerary {
  route_summary: string;
  total_distance: string;
  days: ItineraryDay[];
}

interface DraggableItineraryProps {
  itinerary: StructuredItinerary;
  tags: Record<string, ActivityTag>;
  upvotes: Record<string, number>;
  selectedActivities: Record<string, string>; // slot_id → chosen activity id
  slotOrder: Record<string, string[]>; // day → slot id array
  onTagChange: (activityId: string, tag: ActivityTag) => void;
  onUpvote: (activityId: string) => void;
  onSelectActivity: (slotId: string, activityId: string) => void;
  onReorderSlots: (day: number, newOrder: string[]) => void;
}

// ── Tag button ───────────────────────────────────────────────────────────────

const TAG_CONFIG: Record<NonNullable<ActivityTag>, { label: string; color: string }> = {
  must_do: { label: '🔥 Must Do', color: 'bg-red-100 text-red-700 border-red-300' },
  should_do: { label: '✅ Should Do', color: 'bg-green-100 text-green-700 border-green-300' },
  can_skip: { label: '⏭️ Can Skip', color: 'bg-gray-100 text-gray-500 border-gray-200' },
};

function TagButton({ activityId, current, onChange }: { activityId: string; current: ActivityTag; onChange: (id: string, tag: ActivityTag) => void }) {
  const order: NonNullable<ActivityTag>[] = ['must_do', 'should_do', 'can_skip'];
  const cycle = () => {
    if (!current) onChange(activityId, 'must_do');
    else {
      const idx = order.indexOf(current);
      onChange(activityId, idx < order.length - 1 ? order[idx + 1] : null);
    }
  };
  const cfg = current ? TAG_CONFIG[current] : null;
  return (
    <button
      onClick={cycle}
      title="Cycle: Must Do → Should Do → Can Skip → None"
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-all ${
        cfg ? cfg.color : 'bg-gray-50 text-gray-400 border-dashed border-gray-300 hover:border-gray-400'
      }`}
    >
      <Tag size={10} />
      {cfg ? cfg.label : 'Tag'}
    </button>
  );
}

// ── Activity Card ─────────────────────────────────────────────────────────────

function ActivityCard({
  activity,
  isSelected,
  isPrimary,
  tag,
  upvotes,
  onSelect,
  onTagChange,
  onUpvote,
}: {
  activity: Activity;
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
          ? 'border-blue-400 bg-blue-50 shadow-sm'
          : 'border-gray-200 bg-white hover:border-blue-200 hover:shadow-sm'
      }`}
      onClick={onSelect}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {isPrimary && isSelected && (
              <span className="text-xs bg-blue-500 text-white px-1.5 py-0.5 rounded font-medium">AI Pick</span>
            )}
            <span className="text-sm font-semibold text-gray-800 leading-tight">{activity.name}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5 leading-relaxed line-clamp-2">{activity.description}</p>

          <div className="flex flex-wrap items-center gap-3 mt-2">
            {activity.rating != null && activity.rating > 0 && (
              <span className="flex items-center gap-1 text-xs text-amber-600">
                <Star size={11} fill="currentColor" />
                {activity.rating.toFixed(1)}
                {!!activity.review_count && (
                  <span className="text-gray-400">({activity.review_count.toLocaleString()})</span>
                )}
              </span>
            )}
            {activity.duration_hours > 0 && (
              <span className="flex items-center gap-1 text-xs text-gray-500">
                <Clock size={11} />
                {activity.duration_hours}h
              </span>
            )}
            {(activity.distance_from_previous_km ?? 0) > 0 && (
              <span className="flex items-center gap-1 text-xs text-gray-500">
                <Route size={11} />
                {activity.distance_from_previous_km} km away
              </span>
            )}
            <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">{activity.category}</span>
          </div>

          {activity.tips && (
            <p className="text-xs text-blue-600 mt-1.5 italic">💡 {activity.tips}</p>
          )}
        </div>

        <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); onUpvote(activity.id); }}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors border ${
              upvotes > 0 ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-white text-gray-400 border-gray-200 hover:border-blue-200 hover:text-blue-500'
            }`}
          >
            <ThumbsUp size={11} />
            {upvotes > 0 && upvotes}
          </button>
          <div onClick={(e) => e.stopPropagation()}>
            <TagButton activityId={activity.id} current={tag} onChange={onTagChange} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Sortable Slot ─────────────────────────────────────────────────────────────

function SortableSlot({
  slot,
  tags,
  upvotes,
  selected,
  onTagChange,
  onUpvote,
  onSelectActivity,
}: {
  slot: DaySlot;
  tags: Record<string, ActivityTag>;
  upvotes: Record<string, number>;
  selected: string;
  onTagChange: (id: string, tag: ActivityTag) => void;
  onUpvote: (id: string) => void;
  onSelectActivity: (slotId: string, actId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.slot_id });
  const [showAlts, setShowAlts] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const allActivities = [slot.primary, ...slot.alternatives];
  const selectedId = selected || slot.primary.id;

  return (
    <div ref={setNodeRef} style={style} className="bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
      {/* Slot header */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white border-b border-gray-100">
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-gray-100 touch-none"
          title="Drag to reorder"
        >
          <GripVertical size={16} className="text-gray-400" />
        </div>
        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{slot.time_of_day}</span>
        <div className="flex-1" />
        <button
          onClick={() => setShowAlts(!showAlts)}
          className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-700 font-medium px-2 py-1 rounded hover:bg-blue-50 transition-colors"
        >
          {showAlts ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {showAlts ? 'Hide' : `${slot.alternatives.length} alternatives`}
        </button>
      </div>

      {/* Activities */}
      <div className="p-3 space-y-2">
        {/* Primary always visible */}
        <ActivityCard
          activity={slot.primary}
          isSelected={selectedId === slot.primary.id}
          isPrimary={true}
          tag={tags[slot.primary.id] || null}
          upvotes={upvotes[slot.primary.id] || 0}
          onSelect={() => onSelectActivity(slot.slot_id, slot.primary.id)}
          onTagChange={onTagChange}
          onUpvote={onUpvote}
        />

        {/* Alternatives collapsible */}
        {showAlts && slot.alternatives.map((alt) => (
          <ActivityCard
            key={alt.id}
            activity={alt}
            isSelected={selectedId === alt.id}
            isPrimary={false}
            tag={tags[alt.id] || null}
            upvotes={upvotes[alt.id] || 0}
            onSelect={() => onSelectActivity(slot.slot_id, alt.id)}
            onTagChange={onTagChange}
            onUpvote={onUpvote}
          />
        ))}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export function DraggableItinerary({
  itinerary,
  tags,
  upvotes,
  selectedActivities,
  slotOrder,
  onTagChange,
  onUpvote,
  onSelectActivity,
  onReorderSlots,
}: DraggableItineraryProps) {
  const [activeDay, setActiveDay] = useState(0);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const day = itinerary.days[activeDay];
  if (!day) return null;

  const daySlotOrder = slotOrder[`day-${day.day}`] || day.slots.map((s) => s.slot_id);
  const orderedSlots = daySlotOrder
    .map((id) => day.slots.find((s) => s.slot_id === id))
    .filter(Boolean) as DaySlot[];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = daySlotOrder.indexOf(active.id as string);
    const newIdx = daySlotOrder.indexOf(over.id as string);
    onReorderSlots(day.day, arrayMove(daySlotOrder, oldIdx, newIdx));
  };

  return (
    <div>
      {/* Route summary banner */}
      <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-4 flex items-center gap-2 text-sm">
        <Route size={16} className="text-blue-500 flex-shrink-0" />
        <span className="text-blue-800">{itinerary.route_summary}</span>
        <span className="ml-auto text-xs text-blue-500 whitespace-nowrap">{itinerary.total_distance}</span>
      </div>

      {/* Day tabs */}
      <div className="flex gap-1 overflow-x-auto pb-1 mb-4">
        {itinerary.days.map((d, i) => (
          <button
            key={d.day}
            id={`itinerary-day-${d.day}`}
            onClick={() => setActiveDay(i)}
            className={`flex-shrink-0 px-3 py-2 rounded-lg text-xs font-semibold transition-colors border ${
              activeDay === i
                ? 'bg-[#1877F2] text-white border-blue-500 shadow-sm'
                : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300 hover:text-blue-600'
            }`}
          >
            <div>Day {d.day}</div>
            <div className={`font-normal ${activeDay === i ? 'text-blue-100' : 'text-gray-400'}`}>{d.location}</div>
          </button>
        ))}
      </div>

      {/* Day header */}
      <div className="mb-4">
        <h3 className="text-base font-bold text-gray-800">{day.location}</h3>
        <p className="text-xs text-gray-500">{day.date}</p>
        {day.drive_from && (
          <div className="flex items-center gap-2 mt-2 text-xs text-gray-500 bg-amber-50 border border-amber-100 px-3 py-1.5 rounded-lg">
            <Car size={12} className="text-amber-500" />
            <span>
              Drive from {day.drive_from}{day.drive_to && ` to ${day.drive_to}`}
              {day.drive_time && `: ${day.drive_distance} · ${day.drive_time}`}
              {day.drive_warning && <span className="block font-medium text-amber-700">{day.drive_warning}</span>}
            </span>
          </div>
        )}
      </div>

      {orderedSlots.length === 0 && (
        <p className="text-sm text-gray-500 mb-3">Today is for driving, so no activities are planned.</p>
      )}

      {/* Drag hint */}
      <p className="text-xs text-gray-400 mb-3 flex items-center gap-1">
        <GripVertical size={12} />
        Drag time slots to reorder · Click an activity to select it · Tag & upvote to vote with your group
      </p>

      {/* Sortable slots */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={daySlotOrder} strategy={verticalListSortingStrategy}>
          <div className="space-y-3">
            {orderedSlots.map((slot) => (
              <SortableSlot
                key={slot.slot_id}
                slot={slot}
                tags={tags}
                upvotes={upvotes}
                selected={selectedActivities[slot.slot_id] || slot.primary.id}
                onTagChange={onTagChange}
                onUpvote={onUpvote}
                onSelectActivity={onSelectActivity}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
