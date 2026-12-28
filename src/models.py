from pydantic import BaseModel, Field
from typing import Optional, Literal


class TripRequest(BaseModel):
    starting_point: str = Field(..., description="Starting city/location")
    destinations: list[str] = Field(..., description="List of destination cities/regions to visit")
    start_date: str = Field(..., description="Trip start date in YYYY-MM-DD format")
    end_date: str = Field(..., description="Trip end date in YYYY-MM-DD format")
    num_travelers: int = Field(default=1, ge=1)
    traveler_type: Literal["solo", "family"] = "solo"
    budget_min_per_night: Optional[int] = Field(default=None, description="Minimum hotel budget per night in USD")
    budget_max_per_night: Optional[int] = Field(default=None, description="Maximum hotel budget per night in USD")
    dietary_preferences: list[str] = Field(default_factory=list, description="e.g. ['vegan', 'gluten-free']")
    return_to_start: bool = Field(default=True, description="Whether to drive back to the starting point at the end")
    destination_days: Optional[list[Optional[int]]] = Field(
        default=None, description="Days to spend at each destination, in the same order; None means decide for me"
    )
