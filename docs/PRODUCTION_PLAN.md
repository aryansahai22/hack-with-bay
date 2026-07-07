# hack-with-bay: Production Plan

From the local PoC to a deployed, multi-user, real-time app. Written for the
team (Jax, Kiro, Aryan).

---

## 0. What "production" means (vs the PoC)

The PoC deliberately runs on one laptop: Cognee keeps its graph in local files
(Kuzu + LanceDB + SQLite), the transcript is a saved `.txt`, and results print
to a terminal. Production changes five things:

1. **Shared state**: the memory graph lives in **Neo4j Aura** + **Butterbase
   Postgres/pgvector**, not local files, so everyone sees the same brain.
2. **Live feed**: beats come from the **running meeting** (Granola `granola.db`),
   not a saved file.
3. **Real pipeline**: chunk -> verify -> insight runs as a **RocketRide** pipeline,
   observable and deployable, not an inline loop.
4. **Deployed UI**: a **Next.js app on Vercel** with a live graph, not terminal text.
5. **Multi-user**: each person has their own subgraph; the app finds the
   **intersections** between them and drives team convergence.

---

## 1. Architecture

```
  Granola (live meeting)                     Browser  (Next.js on Vercel)
        | granola.db (SQLite)                    ^  live graph: nodes glow / pop green
        v                                        |  Butterbase realtime (websocket)
  Transcript Bridge  --- beat (POST/WS) --->  BUTTERBASE
  (small local script)                        Postgres + Auth + Realtime + Storage
                                                   |                     ^
                                                   | new beat            | grounded/new + insights
                                                   v                     |
                                            ROCKETRIDE pipeline (cloud)
                                            chunk -> embed -> verify -> insight
                                                   |
                                                   v
                                            COGNEE service (Python / Docker)
                                            add / cognify / search
                                                |                    |
                                                v                    v
                                          NEO4J AURA            pgvector
                                          (graph nodes+edges)   (embeddings, in Butterbase PG)
```

Data of record is Butterbase. The graph of record is Neo4j. Cognee is the engine
that reads/writes both. RocketRide is the compute that runs Cognee per beat.

---

## 2. Component roles

| Component | Role in production | Runs where |
|-----------|--------------------|------------|
| **Butterbase** | App backend: Postgres tables, auth (per user), realtime push to the UI, file storage for slides/screens | `api.butterbase.ai` (managed) |
| **Cognee** | Memory engine: builds + queries the knowledge graph, now backed by Neo4j + pgvector, multi-user access control ON | Python service (Docker) |
| **Neo4j Aura** | Shared graph store (company graph + per-person subgraphs); also feeds the live visual | `neo4j+s://bf5ef557...` (managed) |
| **RocketRide** | The pipeline that runs each beat: chunk -> embed -> Cognee search -> classify grounded/new -> LLM insight. Observable, deployable | RocketRide Cloud |
| **Next.js / Vercel** | The UI: live graph, GROUNDED/NEW highlights, insight cards, per-user filter | Vercel (free plan) |
| **Transcript Bridge** | Tiny local script: tails `granola.db`, emits new speech beats to Butterbase | Laptop (per speaker) |

---

## 3. PoC -> Production upgrades

| Piece | PoC (today) | Production |
|-------|-------------|------------|
| Graph store | local Kuzu | **Neo4j Aura** (`GRAPH_DATABASE_PROVIDER=neo4j`) |
| Vector store | local LanceDB | **pgvector** on Butterbase Postgres (`VECTOR_DB_PROVIDER=pgvector`) |
| Relational | local SQLite | **Butterbase Postgres** (`DB_PROVIDER=postgres`) |
| Users | one, access-control off | **multi-user**, access-control ON (per-person brains) |
| Transcript | saved `.txt` | **live `granola.db`** tail |
| Grounded/new | keyword overlap | **graph-entity match** (chunk entities vs graph nodes) + LLM |
| Pipeline | inline Python loop | **RocketRide** pipeline (5s trigger) |
| Output | terminal print | **Next.js live graph** + insight cards |
| Insights | none | **LLM** intersection / difference / actionable, per 5s |

---

## 4. Data model (Butterbase Postgres)

```
users            (id, name, email)                       -- one row per teammate
meetings         (id, title, started_at, ended_at)
participants     (meeting_id, user_id)
beats            (id, meeting_id, user_id, ts, text)      -- one speech chunk
concepts         (id, name, owner_user_id, first_seen_beat) -- a graph node
beat_concepts    (beat_id, concept_id, status)            -- status: grounded | new
edges            (id, src_concept, dst_concept, kind)     -- relationships / intersections
insights         (id, meeting_id, ts, kind, body, refs)   -- kind: intersection | diff | action
```

Neo4j holds the same `concepts` and `edges` as real graph nodes/relationships for
traversal + visualization; Butterbase holds the app rows + realtime + auth. Cognee
writes concepts/edges into Neo4j; a thin sync (or Cognee's Postgres adapter) mirrors
the app-facing rows into Butterbase.

---

## 5. Real-time flow (one beat)

1. Transcript Bridge reads a new line from `granola.db`, groups into a ~3-sentence beat.
2. POSTs the beat to Butterbase (`beats` insert). Butterbase realtime notifies the UI ("someone is speaking").
3. Butterbase triggers the RocketRide pipeline (webhook / poll every 5s).
4. RocketRide: embed the beat -> `cognee.search(CHUNKS/entities)` against that user's brain ->
   classify each concept **grounded** (node exists) or **new** (add green node) ->
   write `beat_concepts` + any new `concepts`/`edges` back to Butterbase + Neo4j.
5. Every 5s, an insight step compares the live lit-up concepts across users ->
   writes `insights` (intersections, differences, actionable items).
6. Butterbase realtime pushes all of the above to the Next.js UI; the graph glows
   known nodes, pops new ones green, draws intersection edges, shows insight cards.

---

## 6. Cognee production configuration

Set these (in the Cognee service env) to move Cognee off local files:

```
# graph -> Neo4j Aura
GRAPH_DATABASE_PROVIDER=neo4j
GRAPH_DATABASE_URL=neo4j+s://bf5ef557.databases.neo4j.io
GRAPH_DATABASE_USERNAME=neo4j
GRAPH_DATABASE_PASSWORD=<the recovered password>

# vector + relational -> Butterbase Postgres
DB_PROVIDER=postgres
VECTOR_DB_PROVIDER=pgvector
DB_HOST=<butterbase pg host>
DB_PORT=5432
DB_NAME=<db>
DB_USERNAME=<user>
DB_PASSWORD=<pw>

# multi-user brains
ENABLE_BACKEND_ACCESS_CONTROL=true
```

The seed/verify code from the PoC does not change; only the env changes. That is
the whole point of routing through Cognee: same `add` / `cognify` / `search`, new
backends.

---

## 7. Deployment topology

- **Vercel**: the Next.js frontend + light API routes (auth callback, bridge intake).
- **Butterbase**: managed backend (already provisioned: `app-backend`).
- **Neo4j Aura**: managed graph (already provisioned: `bf5ef557`).
- **RocketRide Cloud**: the pipeline (deploy the JSON pipeline; it calls Cognee).
- **Cognee service**: a small FastAPI (`cognee.serve`) in Docker. Host on RocketRide
  (Docker deploy) if it can run our container, else Railway/RunPod. This is the one
  piece that needs a Python host; everything else is managed.

---

## 8. Build phases (ordered, so we can execute)

- **Phase A (done)**: local PoC, Granola transcript -> Cognee -> grounded/new.
- **Phase B**: point Cognee at Neo4j + Butterbase Postgres (env swap), re-seed, confirm
  the same output now reads/writes managed stores. **Needs the Neo4j password.**
- **Phase C**: Butterbase schema (section 4) + Transcript Bridge streaming live
  `granola.db` beats into `beats`.
- **Phase D**: wrap the verify step as a RocketRide pipeline triggered per beat;
  write grounded/new + concepts back to Butterbase + Neo4j.
- **Phase E**: Next.js UI on Vercel: live graph (nodes glow / pop green), per-user
  filter, insight cards. Ship the Vercel URL.
- **Phase F**: multi-user intersections + 5s LLM insights + Slack convergence nudges.

---

## 9. Keys checklist

- [x] OpenAI (Cognee LLM + embeddings) - in `.env`
- [x] RocketRide `rr_...` - in `.env`
- [x] Butterbase URL + `bb_sk_...` - in `.env`
- [x] Neo4j URI + username - in `.env`
- [ ] **Neo4j password** - recover (see below), then Phase B unblocks
- [ ] Butterbase Postgres connection string (for Cognee's pgvector/relational) - pull from Butterbase console

---

## 10. Open decisions

1. **Cognee host**: RocketRide Docker vs Railway vs RunPod. Recommend trying
   RocketRide first (keeps it sponsor-aligned), Railway as the safe fallback.
2. **Node granularity**: concepts/topics as nodes (recommended, matches the PoC) vs
   finer entities. Keep concepts to stay parseable.
3. **Grounded/new v2**: match chunk entities against actual Neo4j graph nodes
   (truer "node lights up") instead of chunk-text keyword overlap.
