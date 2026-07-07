"""
rocketride.py  ::  thin wrapper around the RocketRide Cloud client.

Status (verified 2026-07-07):
  - Cloud endpoint is https://api.rocketride.ai (NOT cloud.rocketride.ai, that is
    the web UI and rejects the websocket with HTTP 200).
  - The rr_ key authenticates (it is Aryan's team account).
  - 125 service nodes are available, including llm_openai, ner, prompt, embedding_openai,
    tool_butterbase, db_neo4j, tool_daytona, tool_python, memory_persistent.
  - CONCEPT_PIPELINE below validates structurally. The only remaining step to make it
    EXECUTE is designating the entry/source component (send() currently errors with
    "Pipeline does not have a source component defined"). That is the one wiring detail
    for Aryan (whose RocketRide account this is) to finish.

Usage:
    import asyncio
    from rocketride_client import run  # helper below
    print(asyncio.run(run("some transcript beat")))
"""

import os

from dotenv import load_dotenv

load_dotenv()

URI = os.environ.get("ROCKETRIDE_URI", "https://api.rocketride.ai")
KEY = os.environ.get("ROCKETRIDE_APIKEY") or os.environ.get("ROCKETRIDE_API_KEY")

# The production pipeline: a transcript beat -> extract concepts via an OpenAI node.
# In production this feeds Cognee (memory match) + tool_butterbase (store).
CONCEPT_PIPELINE = {
    "description": "hack-with-bay: extract concepts from a transcript beat",
    "version": 1,
    "components": [
        {"id": "q", "provider": "question", "config": {}, "input": [], "control": []},
        {"id": "prompt", "provider": "prompt",
         "config": {"instructions": [
             "Extract the key concepts from this text as a short comma-separated list of single words."]},
         "input": [{"lane": "questions", "from": "q"}], "control": []},
        {"id": "llm", "provider": "llm_openai", "config": {"profile": "openai-4o-mini"},
         "input": [{"lane": "questions", "from": "prompt"}], "control": []},
        {"id": "out", "provider": "text-output", "config": {},
         "input": [{"lane": "text", "from": "llm"}], "control": []},
    ],
}


async def client():
    """Return a connected RocketRide client (async context manager)."""
    from rocketride import RocketRideClient

    return RocketRideClient(uri=URI, auth=KEY)


async def run(text: str, pipeline=None):
    """Run text through a RocketRide pipeline and return the output.

    NOTE: blocked on the source-component wiring (see module docstring).
    """
    async with await client() as c:
        res = await c.use(pipeline=pipeline or CONCEPT_PIPELINE, name="hb-extract")
        token = res.get("token") if isinstance(res, dict) else res
        out = await c.send(token, text, mimetype="text/plain")
        await c.terminate(token)
        return out
