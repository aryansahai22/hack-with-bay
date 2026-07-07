"""
verify_stream.py  ::  stream a transcript through the Cognee memory graph.

This is the heart of the product. As speech comes in (here, a saved Granola
transcript standing in for the live feed), each chunk is checked against what
you already know, which lives in the Cognee memory graph built by seed_memory.py.

For every chunk it prints:
    GROUNDED  -> words you said that already exist in your memory
    NEW       -> words you said that are NOT in memory yet
                 (these are the green nodes we would add live)
    lit up    -> the closest matching memory snippet (what "lit up")

How "grounded vs new" is decided: we ask Cognee for the most similar chunks in
memory (SearchType.CHUNKS, a fast vector search, no LLM answer). Whatever words
overlap between your speech and that retrieved memory = grounded. The rest = new.

Usage:
    .venv\\Scripts\\python verify_stream.py data\\transcript_ycpitch.txt
"""

import asyncio
import re
import sys
import time

from dotenv import load_dotenv

load_dotenv()

import cognee
from cognee import SearchType

# --- knobs -------------------------------------------------------------------
DELAY_SECONDS = 1.0       # pause between chunks, to feel like live speech
MAX_CHUNKS = 12           # keep the demo short and cheap
SENTENCES_PER_CHUNK = 3
TOP_K = 5                 # how many memory chunks to retrieve per beat

STOP = set(
    """the a an and or but if then else of to in on at for with by from as is are was
    were be been being this that these those it its i you he she they we me my your our
    their his her them us so just like really about have has had do does did not no yes
    what which who whom when where why how can could would should will shall may might
    one two also very much more most some any all cant dont im youre thing things stuff
    okay yeah know think going want need get got said say says were we're it's that's
    because before during between already actually better something whether while still
    there their these those which about would could should maybe usually probably
    definitely basically almost always never every either neither also into onto upon
    here real true both give given look come comes came done each after point call
    kind case even more less first next last part like likes liked make makes making
    thing person people talk talking talked speak speaking mean means going able""".split()
)


def chunk_transcript(text: str, n: int = SENTENCES_PER_CHUNK):
    """Split raw transcript text into small multi-sentence 'speech beats'."""
    sentences = re.split(r"(?<=[.?!])\s+", text)
    sentences = [s.strip() for s in sentences if len(s.strip()) > 15]
    for i in range(0, len(sentences), n):
        yield " ".join(sentences[i : i + n])


def keywords(text: str) -> set[str]:
    # length >= 5 keeps meaningful concept words (graph, granola, memory) and drops filler
    words = re.findall(r"[A-Za-z][A-Za-z0-9'\-]{4,}", text.lower())
    return {w for w in words if w not in STOP}


def extract_texts(results) -> list[str]:
    """Pull plain text out of Cognee's List[SearchResult] for a CHUNKS search."""
    texts: list[str] = []
    for r in results:
        payload = getattr(r, "search_result", r)
        items = payload if isinstance(payload, list) else [payload]
        for it in items:
            if isinstance(it, str):
                texts.append(it)
            elif isinstance(it, dict):
                for k in ("text", "chunk", "content", "document_text", "name"):
                    if it.get(k):
                        texts.append(str(it[k]))
                        break
                else:
                    texts.append(str(it))
            else:
                for k in ("text", "chunk", "content"):
                    v = getattr(it, k, None)
                    if v:
                        texts.append(str(v))
                        break
                else:
                    texts.append(str(it))
    return texts


async def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "data/transcript_ycpitch.txt"
    text = open(path, encoding="utf-8").read()

    for i, chunk in enumerate(chunk_transcript(text)):
        if i >= MAX_CHUNKS:
            break

        results = await cognee.search(
            query_text=chunk, query_type=SearchType.CHUNKS, top_k=TOP_K
        )
        mem_texts = extract_texts(results)
        mem_terms: set[str] = set()
        for t in mem_texts:
            mem_terms |= keywords(t)

        c_terms = keywords(chunk)
        grounded = sorted(c_terms & mem_terms)
        new = sorted(c_terms - mem_terms)

        print("\n" + "=" * 72)
        print(f"SPEECH {i + 1}:  {chunk[:190]}")
        print("  GROUNDED :", ", ".join(grounded[:10]) if grounded else "(none)")
        print("  NEW      :", ", ".join(new[:10]) if new else "(none)")
        if mem_texts:
            snippet = " ".join(mem_texts[0].split())[:160]
            print("  lit up   :", snippet)

        time.sleep(DELAY_SECONDS)


if __name__ == "__main__":
    asyncio.run(main())
