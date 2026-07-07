# hack-with-bay

**Granola voice, verified live against your Cognee memory.**

## The one idea
As you talk in a meeting, the tool checks each thing you say against what you
already know. "What you already know" is a **memory graph** (Cognee) built from
your notes. For every chunk of speech it tells you, live:

- **GROUNDED**: this is already in your memory (a known node lights up)
- **NEW**: this is not in your memory yet (it would become a new node)

That "check speech against memory" loop is the heart of the product. Everything
else (pretty graph, Slack nudges, team convergence) is built on top of it.

## The pieces
| Piece | Job | Status in this PoC |
|-------|-----|--------------------|
| **Granola** | live meeting transcript | a saved real transcript stands in for the live feed |
| **Cognee** | the memory brain (knowledge graph + vector search), runs locally | ✅ core of the PoC |
| Butterbase | app backend + storage | later |
| RocketRide | production pipeline | later |
| Neo4j | pretty live graph visual | later |

## Run it (2 steps)
```powershell
# 1. put your OpenAI key in .env  (copy from .env.example)
copy .env.example .env   # then edit LLM_API_KEY

# 2. seed your memory, then stream a transcript through it
.venv\Scripts\python seed_memory.py
.venv\Scripts\python verify_stream.py data\transcript_ycpitch.txt
```

## Files
- `seed_memory.py` - loads a folder of notes into Cognee, builds the graph (run once)
- `verify_stream.py` - streams a transcript chunk by chunk, checks each chunk against the graph
- `data/` - the transcript fixture used as a stand-in for the live Granola feed
