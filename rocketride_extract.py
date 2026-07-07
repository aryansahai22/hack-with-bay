"""
rocketride_extract.py  ::  transcript chunk -> structured graph JSON via RocketRide.

This is the transcript -> rocketride -> json path. It runs a RocketRide Cloud
pipeline (chat -> prompt -> llm_openai -> response_answers) that extracts
people, features, tasks, blockers, and relationships from a meeting transcript
chunk and returns them as a dict.

    .venv\\Scripts\\python rocketride_extract.py "Aryan is blocked on the graph UI..."

The hard-won details (verified working 2026-07-07):
  - cloud endpoint is https://api.rocketride.ai (not cloud.rocketride.ai)
  - use(pipeline, source="chat", env={"OPENAI_API_KEY": ...})  -> the entry/source
    component id must be passed as `source`
  - the OpenAI key goes INSIDE the llm_openai node config, nested under the model
    profile: {"profile": "openai-4o-mini", "openai-4o-mini": {"apikey": "sk-..."}}
  - feed input with client.chat(token, Question(questions=[QuestionText(text=...)]))
    (raw send() / a top-level Question text field are ignored -> empty prompt)
"""

import asyncio
import json
import os
import sys

from dotenv import load_dotenv

load_dotenv()

from rocketride import RocketRideClient
from rocketride.schema.question import Question, QuestionText

URI = os.environ.get("ROCKETRIDE_URI", "https://api.rocketride.ai")
KEY = os.environ.get("ROCKETRIDE_APIKEY") or os.environ["ROCKETRIDE_API_KEY"]
OPENAI = os.environ["LLM_API_KEY"]
MODEL = "openai-4o-mini"

INSTRUCTIONS = [
    "Extract a knowledge graph from the meeting transcript in the user's message.",
    "Use ONLY the real people, features, tasks, and blockers named in that text. "
    "Never invent placeholder names like Alice or Bob.",
    "Respond with ONLY minified JSON with keys people, features, tasks, blockers, "
    "relationships (a list of {from, type, to}). No prose, no code fences.",
]


def _pipeline():
    return {
        "description": "transcript -> structured graph JSON",
        "version": 1,
        "components": [
            {"id": "chat", "provider": "chat", "config": {}, "input": [], "control": []},
            {"id": "prompt", "provider": "prompt", "config": {"instructions": INSTRUCTIONS},
             "input": [{"lane": "questions", "from": "chat"}], "control": []},
            {"id": "llm", "provider": "llm_openai",
             "config": {"profile": MODEL, MODEL: {"apikey": OPENAI}},
             "input": [{"lane": "questions", "from": "prompt"}], "control": []},
            {"id": "out", "provider": "response_answers", "config": {},
             "input": [{"lane": "answers", "from": "llm"}], "control": []},
        ],
    }


def _pick_graph(answers):
    """The pipeline can return a dict and/or a JSON string; return the graph dict."""
    cands = []
    for a in answers or []:
        if isinstance(a, str):
            try:
                a = json.loads(a)
            except Exception:
                continue
        if isinstance(a, dict):
            cands.append(a)
    for c in cands:
        if "people" in c or "relationships" in c:
            return c
    return cands[0] if cands else {"raw": answers}


async def extract(transcript_chunk: str) -> dict:
    """Run one transcript chunk through RocketRide and return the extracted graph dict."""
    async with RocketRideClient(uri=URI, auth=KEY) as c:
        r = await c.use(pipeline=_pipeline(), source="chat", name="hb-extract",
                        env={"OPENAI_API_KEY": OPENAI})
        token = r["token"] if isinstance(r, dict) else r
        q = Question(questions=[QuestionText(text=transcript_chunk)], expectJson=True)
        out = await c.chat(token=token, question=q)
        await c.terminate(token)
    answers = out.get("answers", []) if isinstance(out, dict) else []
    return _pick_graph(answers)


async def _main():
    text = " ".join(sys.argv[1:]) or (
        "Aryan is blocked on the graph UI because RocketRide isn't returning clean JSON. "
        "Jax shipped the Butterbase backend and the live Vercel graph. "
        "Kiro is wiring Slack, Gmail and Drive via Composio."
    )
    print(json.dumps(await extract(text), indent=2))


if __name__ == "__main__":
    asyncio.run(_main())
