"""
store_run.py  ::  stream a transcript, verify each beat against Cognee, and
PERSIST the results into Butterbase (managed Postgres).

Writes one `meetings` row, one `beats` row per speech beat, and one
`concept_hits` row per concept (grounded or new). This is the production
write-path: the same verification, now landing in a real backend the UI reads.

    .venv\\Scripts\\python store_run.py data\\transcript_ycpitch.txt
"""

import asyncio
import sys

from dotenv import load_dotenv

load_dotenv()

from verify_core import chunk_transcript, verify_chunk
import butterbase as bb

MAX_CHUNKS = 12
MAX_NEW_PER_BEAT = 8
SPEAKER = "Jax"


async def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "data/transcript_ycpitch.txt"
    text = open(path, encoding="utf-8").read()

    sc, meeting = bb.insert("meetings", {"title": f"verify run: {path}"})
    if sc >= 300:
        print("failed to create meeting:", sc, meeting)
        return
    mid = meeting["id"]
    print("meeting_id:", mid)

    total_g = total_n = 0
    for i, chunk in enumerate(chunk_transcript(text)):
        if i >= MAX_CHUNKS:
            break
        grounded, new, _ = await verify_chunk(chunk)
        new = new[:MAX_NEW_PER_BEAT]

        sc, beat = bb.insert(
            "beats",
            {"meeting_id": mid, "speaker": SPEAKER, "idx": i, "text": chunk[:500]},
        )
        bid = beat["id"]

        rows = [
            {"meeting_id": mid, "beat_id": bid, "concept": c, "status": "grounded"}
            for c in grounded
        ] + [
            {"meeting_id": mid, "beat_id": bid, "concept": c, "status": "new"}
            for c in new
        ]
        if rows:
            sc, _ = bb.insert("concept_hits", rows)
            if sc >= 300:
                # fall back to per-row if bulk insert is rejected
                for r in rows:
                    bb.insert("concept_hits", r)

        total_g += len(grounded)
        total_n += len(new)
        print(f"beat {i + 1:2d}: stored {len(grounded):2d} grounded, {len(new):2d} new")

    print(
        f"\nDONE. meeting {mid}: {total_g} grounded + {total_n} new "
        f"concept_hits persisted to Butterbase."
    )


if __name__ == "__main__":
    asyncio.run(main())
