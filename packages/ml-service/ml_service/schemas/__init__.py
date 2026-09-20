"""Pydantic v2 response schemas for the ML service API."""

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    service: str = "ml-service"
