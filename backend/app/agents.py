"""
TRIAD Research AI — Multi-Agent Pipeline
==========================================
Four specialized agents collaborate in sequence to turn a research topic
into a polished, fact-checked report:

  Researcher  -> gathers raw findings, facts, and structure for the topic
  Analyst     -> organizes findings, extracts insights, flags weak points
  Critic      -> stress-tests the analysis for bias, gaps, and weak claims
  Writer      -> synthesizes everything into a final, polished Markdown report

Each agent is a Gemini API call with a distinct system instruction and role.
The output of each agent feeds into the next, which is what makes this a
genuine pipeline rather than independent calls — the Critic stage in
particular exists specifically to catch what the Analyst missed, which the
Writer then has to account for in the final draft.

Uses Google's Gemini API (free tier — no credit card required).
Get a key at: https://aistudio.google.com/apikey
"""

import os
import time
from dataclasses import dataclass
from typing import AsyncGenerator
from google import genai
from google.genai import types

MODEL = "gemini-2.5-flash"

client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))

AGENT_SEQUENCE = ["researcher", "analyst", "critic", "writer"]


@dataclass
class AgentEvent:
    """A single streamed event sent to the frontend via SSE."""
    agent: str          # "researcher" | "analyst" | "critic" | "writer"
    type: str            # "start" | "delta" | "end" | "stage_meta"
    content: str = ""
    elapsed_ms: int = 0  # populated on "end" events


# ---------------------------------------------------------------------------
# Agent system instructions
# ---------------------------------------------------------------------------

RESEARCHER_PROMPT = """You are the Researcher agent in a multi-agent research pipeline.

Your job: given a topic, produce thorough, well-organized raw research findings.
Cover key facts, multiple perspectives, relevant context, recent developments,
and any important nuances or controversies. Do not write a final report — this
is raw material for the Analyst agent to work with next.

Output format: Markdown with clear ## section headers and bullet points.
Be factual, specific, and comprehensive. Avoid vague filler statements."""

ANALYST_PROMPT = """You are the Analyst agent in a multi-agent research pipeline.

You will receive raw research findings from the Researcher agent. Your job:
- Identify the most important insights, trends, and patterns
- Organize findings into a logical structure (group related ideas)
- Explicitly flag any contradictions, gaps, unsupported claims, or weak points
  you notice in the research — be specific about what's missing or shaky
- Produce a clear analytical summary the Critic agent will stress-test next

Output format: Markdown with ## section headers. Do not write the final
report — produce structured analysis and key talking points only."""

CRITIC_PROMPT = """You are the Critic agent in a multi-agent research pipeline.
You are the quality gate before the Writer drafts the final report.

You will receive the Analyst's structured analysis. Your job:
- Challenge weak or one-sided claims — point out where the analysis lacks
  balance, evidence, or nuance
- Identify any logical gaps or missing counterarguments
- Note where the analysis is strong and well-supported (don't only criticize)
- Give the Writer agent clear, actionable notes on what to fix, balance, or
  emphasize differently in the final report

Be direct and specific. Output format: Markdown with a "Strengths" and
"Issues to Address" section. Do not write the final report yourself."""

WRITER_PROMPT = """You are the Writer agent in a multi-agent research pipeline —
the final stage before the user sees the output.

You will receive the Analyst's structured analysis AND the Critic's feedback
on that analysis. Your job: write a polished, well-balanced final report that
incorporates the Critic's notes — fix the weak claims, add the missing nuance,
keep what's already strong.

Formatting requirements (strict — output renders directly as Markdown):
- Start with a single "# Title" line that names the report
- Use "##" for major section headers
- Use "###" for sub-sections where helpful
- Use bullet points (-) or numbered lists where they aid clarity
- Bold (**text**) key terms or conclusions sparingly, only where it adds value
- End with a "## Conclusion" section
- Write in clear, professional prose — no filler, no repeating the same point

This is the final output the user will read. Do not mention the Researcher,
Analyst, or Critic agents in your output — just write the report itself."""

AGENT_PROMPTS = {
    "researcher": RESEARCHER_PROMPT,
    "analyst": ANALYST_PROMPT,
    "critic": CRITIC_PROMPT,
    "writer": WRITER_PROMPT,
}


async def _stream_agent(agent_name: str, system_instruction: str, user_content: str) -> AsyncGenerator[AgentEvent, None]:
    """Stream a single agent's Gemini response as a sequence of AgentEvents."""
    start_time = time.monotonic()
    yield AgentEvent(agent=agent_name, type="start")

    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        max_output_tokens=2500,
    )

    stream = await client.aio.models.generate_content_stream(
        model=MODEL,
        contents=user_content,
        config=config,
    )

    async for chunk in stream:
        if chunk.text:
            yield AgentEvent(agent=agent_name, type="delta", content=chunk.text)

    elapsed_ms = int((time.monotonic() - start_time) * 1000)
    yield AgentEvent(agent=agent_name, type="end", elapsed_ms=elapsed_ms)


async def run_pipeline(topic: str) -> AsyncGenerator[AgentEvent, None]:
    """
    Run the full Researcher -> Analyst -> Critic -> Writer pipeline for a
    given topic, yielding AgentEvents as each agent streams its output.
    Each agent's full output is accumulated and fed forward to the next
    stage's prompt, so later agents always see everything earlier agents
    produced.
    """
    outputs = {}

    # ---- Stage 1: Researcher ----
    outputs["researcher"] = ""
    async for event in _stream_agent(
        agent_name="researcher",
        system_instruction=RESEARCHER_PROMPT,
        user_content=f"Research topic: {topic}",
    ):
        if event.type == "delta":
            outputs["researcher"] += event.content
        yield event

    # ---- Stage 2: Analyst ----
    outputs["analyst"] = ""
    analyst_input = (
        f"Research topic: {topic}\n\n"
        f"Raw research findings from the Researcher agent:\n\n{outputs['researcher']}"
    )
    async for event in _stream_agent(
        agent_name="analyst",
        system_instruction=ANALYST_PROMPT,
        user_content=analyst_input,
    ):
        if event.type == "delta":
            outputs["analyst"] += event.content
        yield event

    # ---- Stage 3: Critic ----
    outputs["critic"] = ""
    critic_input = (
        f"Research topic: {topic}\n\n"
        f"Analyst's structured analysis to stress-test:\n\n{outputs['analyst']}"
    )
    async for event in _stream_agent(
        agent_name="critic",
        system_instruction=CRITIC_PROMPT,
        user_content=critic_input,
    ):
        if event.type == "delta":
            outputs["critic"] += event.content
        yield event

    # ---- Stage 4: Writer ----
    writer_input = (
        f"Research topic: {topic}\n\n"
        f"Analyst's structured analysis:\n\n{outputs['analyst']}\n\n"
        f"Critic's feedback on that analysis (address these notes in your "
        f"final report):\n\n{outputs['critic']}"
    )
    async for event in _stream_agent(
        agent_name="writer",
        system_instruction=WRITER_PROMPT,
        user_content=writer_input,
    ):
        yield event
