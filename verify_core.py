"""
verify_core.py  ::  shared logic for verifying transcript beats against Cognee.

Used by both verify_stream.py (prints) and store_run.py (writes to Butterbase),
so the verification behaviour is defined in exactly one place.
"""

import re

import cognee
from cognee import SearchType

SENTENCES_PER_CHUNK = 3
TOP_K = 5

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
    # length >= 5 keeps meaningful concept words and drops filler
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


async def verify_chunk(chunk: str, top_k: int = TOP_K):
    """
    Check one beat against the Cognee memory graph.
    Returns (grounded_terms, new_terms, top_memory_snippet).
    """
    results = await cognee.search(query_text=chunk, query_type=SearchType.CHUNKS, top_k=top_k)
    mem_texts = extract_texts(results)
    mem_terms: set[str] = set()
    for t in mem_texts:
        mem_terms |= keywords(t)

    c_terms = keywords(chunk)
    grounded = sorted(c_terms & mem_terms)
    new = sorted(c_terms - mem_terms)
    snippet = " ".join(mem_texts[0].split())[:160] if mem_texts else ""
    return grounded, new, snippet
