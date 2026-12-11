"""
TRIAD Research AI — FastAPI Backend
=====================================
Exposes a single SSE streaming endpoint that runs the multi-agent
(Researcher -> Analyst -> Critic -> Writer) pipeline and streams progress +
output to the frontend in real time.
"""

import os
import json
import logging
from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.agents import run_pipeline

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("triad")

app = FastAPI(title="TRIAD Research AI", version="2.0.0")

FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5173")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ResearchRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=500, description="Research topic to investigate")


@app.get("/")
def health_check():
    return {"status": "ok", "service": "TRIAD Research AI"}


@app.post("/api/research/stream")
async def stream_research(request: ResearchRequest):
    """
    Runs the Researcher -> Analyst -> Critic -> Writer pipeline for the
    given topic and streams Server-Sent Events back to the client as each
    agent produces output.

    Event format sent to client (JSON-encoded in SSE 'data' field):
        { "agent": "researcher" | "analyst" | "critic" | "writer",
          "type": "start" | "delta" | "end",
          "content": "...",
          "elapsed_ms": 1234 }
    """

    async def event_generator():
        try:
            async for event in run_pipeline(request.topic):
                yield {
                    "event": "agent_event",
                    "data": json.dumps({
                        "agent": event.agent,
                        "type": event.type,
                        "content": event.content,
                        "elapsed_ms": event.elapsed_ms,
                    }),
                }
            yield {"event": "pipeline_complete", "data": json.dumps({"status": "done"})}
        except Exception as exc:
            logger.exception("Pipeline error")
            yield {
                "event": "pipeline_error",
                "data": json.dumps({"error": str(exc)}),
            }

    return EventSourceResponse(
        event_generator(),
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)

