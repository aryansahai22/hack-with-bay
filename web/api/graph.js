// web/api/graph.js
// Vercel serverless function: builds the live graph JSON from Butterbase.
// Keeps the service key server-side (never shipped to the browser).

export default async function handler(req, res) {
  // strip any BOM / zero-width chars a shell may have injected into the env var
  const clean = (s) => (s || "").replace(/[﻿​]/g, "").trim();
  const BASE = clean(process.env.BUTTERBASE_API_URL);
  const KEY = clean(process.env.BUTTERBASE_KEY);
  if (!BASE || !KEY) {
    res.status(500).json({ error: "BUTTERBASE_API_URL / BUTTERBASE_KEY not set" });
    return;
  }
  const H = { Authorization: `Bearer ${KEY}` };
  const q = async (path) => {
    const r = await fetch(`${BASE}/${path}`, { headers: H });
    return r.json();
  };

  try {
    const meetings = await q("meetings?order=created_at.desc&limit=5");
    const meeting =
      meetings.find((m) => (m.title || "").startsWith("verify run")) || meetings[0];
    const mid = meeting.id;

    const beats = await q(`beats?meeting_id=eq.${mid}&order=idx.asc&limit=500`);
    const hits = await q(`concept_hits?meeting_id=eq.${mid}&limit=5000`);

    const nodes = [];
    const links = [];
    const beatById = {};
    for (const b of beats) {
      const nid = `beat:${b.idx}`;
      beatById[b.id] = nid;
      nodes.push({ id: nid, label: `B${b.idx + 1}`, type: "beat", status: "beat" });
      if (b.idx > 0) links.push({ source: `beat:${b.idx - 1}`, target: nid, kind: "seq" });
    }

    const cstat = {};
    const cbeats = {};
    for (const h of hits) {
      const c = h.concept;
      cstat[c] = cstat[c] === "grounded" || h.status === "grounded" ? "grounded" : "new";
      (cbeats[c] = cbeats[c] || new Set()).add(beatById[h.beat_id]);
    }
    for (const c of Object.keys(cstat)) {
      const cid = `concept:${c}`;
      nodes.push({ id: cid, label: c, type: "concept", status: cstat[c] });
      for (const bn of cbeats[c]) if (bn) links.push({ source: cid, target: bn, kind: "hit" });
    }

    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ title: meeting.title, nodes, links });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
}
