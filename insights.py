"""
insights.py  ::  turn a meeting's grounded/new concepts into AI insights.

Reads the latest meeting's concept_hits from Butterbase, asks the LLM for a few
concrete insights (summary, the notable NEW concepts worth capturing, and
suggested actions), and writes each into the `insights` table.

    .venv\\Scripts\\python insights.py
"""

import json
import os

from dotenv import load_dotenv

load_dotenv()

from openai import OpenAI
import butterbase as bb

MODEL = os.environ.get("LLM_MODEL", "gpt-4o-mini").split("/")[-1]
client = OpenAI(api_key=os.environ["LLM_API_KEY"])


def latest_meeting():
    _, ms = bb.select("meetings", {"order": "created_at.desc", "limit": 5})
    return next((m for m in ms if m["title"].startswith("verify run")), ms[0])


def main():
    m = latest_meeting()
    mid = m["id"]
    _, hits = bb.select("concept_hits", {"meeting_id": f"eq.{mid}", "limit": 5000})
    grounded = sorted({h["concept"] for h in hits if h["status"] == "grounded"})
    new = sorted({h["concept"] for h in hits if h["status"] == "new"})

    prompt = (
        "You are analysing a meeting captured as a knowledge graph.\n"
        f"Concepts ALREADY in the speaker's memory (grounded): {grounded}\n"
        f"NEW concepts raised that are NOT yet in memory: {new}\n\n"
        "Return JSON: {\"insights\": [{\"kind\": ..., \"body\": ...}]} with 3-5 items. "
        "kind is one of: summary, new_concepts, action. Each body is ONE concrete "
        "sentence, no fluff. 'action' items should be things to capture in memory or "
        "raise with the team."
    )
    resp = client.chat.completions.create(
        model=MODEL,
        messages=[{"role": "user", "content": prompt}],
        response_format={"type": "json_object"},
        temperature=0.2,
    )
    items = json.loads(resp.choices[0].message.content).get("insights", [])

    print(f"meeting {mid[:8]}  ({len(grounded)} grounded, {len(new)} new)\n")
    for i, it in enumerate(items):
        kind, body = it.get("kind", "insight"), it.get("body", "")
        bb.insert("insights", {"meeting_id": mid, "idx": i, "kind": kind, "body": body})
        print(f"  [{kind}] {body}")
    print(f"\nWrote {len(items)} insights to Butterbase.")


if __name__ == "__main__":
    main()
