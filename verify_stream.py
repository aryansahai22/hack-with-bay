"""
verify_stream.py  ::  stream a transcript through the Cognee memory graph (prints).

For each speech beat, prints GROUNDED (already in memory) vs NEW (green nodes)
and the closest matching memory snippet. Verification logic lives in verify_core.

    .venv\\Scripts\\python verify_stream.py data\\transcript_ycpitch.txt
"""

import asyncio
import sys
import time

from dotenv import load_dotenv

load_dotenv()

from verify_core import chunk_transcript, verify_chunk

DELAY_SECONDS = 1.0
MAX_CHUNKS = 12


async def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "data/transcript_ycpitch.txt"
    text = open(path, encoding="utf-8").read()

    for i, chunk in enumerate(chunk_transcript(text)):
        if i >= MAX_CHUNKS:
            break
        grounded, new, snippet = await verify_chunk(chunk)

        print("\n" + "=" * 72)
        print(f"SPEECH {i + 1}:  {chunk[:190]}")
        print("  GROUNDED :", ", ".join(grounded[:10]) if grounded else "(none)")
        print("  NEW      :", ", ".join(new[:10]) if new else "(none)")
        if snippet:
            print("  lit up   :", snippet)
        time.sleep(DELAY_SECONDS)


if __name__ == "__main__":
    asyncio.run(main())
