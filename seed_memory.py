"""
seed_memory.py  ::  build your Cognee memory graph from a folder of notes.

Run this ONCE (or again whenever your notes change):

    .venv\\Scripts\\python seed_memory.py

What happens, in plain terms:
  1. wipe any old memory so re-runs don't pile up duplicates
  2. read every .md note under SEED_DIR
  3. cognee.add()      -> hand the text to Cognee
  4. cognee.cognify()  -> Cognee reads it and builds a knowledge graph
                          (entities + how they connect). This is the slow,
                          LLM-powered step.

After this, run verify_stream.py to check live speech against the graph.
"""

import asyncio
import glob
import os
import pathlib

from dotenv import load_dotenv

load_dotenv()  # loads LLM_API_KEY (+ model settings) from .env

import cognee

# --- what to seed ------------------------------------------------------------
VAULT = r"C:\Users\jxkoh\Downloads\obsidian_notes\obsidian_notes"
SEED_DIR = os.path.join(VAULT, "Individual AI Setup")
DATASET = "vault"


def load_notes(folder: str) -> list[str]:
    """Read every markdown note in `folder` into a list of strings."""
    notes = []
    for path in glob.glob(os.path.join(folder, "**", "*.md"), recursive=True):
        if path.endswith(".excalidraw.md"):
            continue  # skip Excalidraw diagram JSON, it is noise
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="ignore").strip()
        if len(text) < 100:
            continue  # skip near-empty stubs
        rel = os.path.relpath(path, folder)
        # prepend the filename so the source is captured in the graph
        notes.append(f"# Source note: {rel}\n\n{text}")
    return notes


async def main():
    notes = load_notes(SEED_DIR)
    print(f"Seeding {len(notes)} notes from: {SEED_DIR}")

    # fresh start
    await cognee.prune.prune_data()
    await cognee.prune.prune_system(metadata=True)

    for note in notes:
        await cognee.add(note, dataset_name=DATASET)
    print("Notes staged. Building the knowledge graph (cognify)...")
    print("This calls the LLM and takes a minute or two. Grab water.")

    await cognee.cognify(datasets=[DATASET])

    print("\nDone. Memory graph built.")
    print("Next:  .venv\\Scripts\\python verify_stream.py data\\transcript_ycpitch.txt")


if __name__ == "__main__":
    asyncio.run(main())
