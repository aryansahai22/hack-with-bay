"""
export_graph.py  ::  build the graph view from the latest meeting in Butterbase.

Writes a self-contained web/graph.html (+ index.html) that renders a
force-directed graph of the meeting:
  - amber squares  = speech beats (in order)
  - cyan circles   = GROUNDED concepts (already in your memory)
  - green circles  = NEW concepts (would become new nodes)

When deployed to Vercel the page also polls /api/graph and live-updates as new
runs land in Butterbase. Opened as a local file it falls back to inlined data.

    .venv\\Scripts\\python export_graph.py
"""

import json
import pathlib

import butterbase as bb


def latest_meeting_graph():
    _, meetings = bb.select("meetings", {"order": "created_at.desc", "limit": 5})
    meeting = next((m for m in meetings if m["title"].startswith("verify run")), meetings[0])
    mid = meeting["id"]

    _, beats = bb.select("beats", {"meeting_id": f"eq.{mid}", "order": "idx.asc", "limit": 500})
    _, hits = bb.select("concept_hits", {"meeting_id": f"eq.{mid}", "limit": 5000})

    nodes, links = [], []
    beat_by_id = {}
    for b in beats:
        nid = f"beat:{b['idx']}"
        beat_by_id[b["id"]] = nid
        nodes.append({"id": nid, "label": f"B{b['idx'] + 1}", "type": "beat", "status": "beat"})
        if b["idx"] > 0:
            links.append({"source": f"beat:{b['idx'] - 1}", "target": nid, "kind": "seq"})

    concept_status, concept_beats = {}, {}
    for h in hits:
        c = h["concept"]
        concept_status[c] = "grounded" if (concept_status.get(c) == "grounded" or h["status"] == "grounded") else "new"
        concept_beats.setdefault(c, set()).add(beat_by_id.get(h["beat_id"]))

    for c, status in concept_status.items():
        cid = f"concept:{c}"
        nodes.append({"id": cid, "label": c, "type": "concept", "status": status})
        for bnode in concept_beats[c]:
            if bnode:
                links.append({"source": cid, "target": bnode, "kind": "hit"})

    return meeting["title"], nodes, links


HTML = r"""<!doctype html>
<html><head><meta charset="utf-8"><title>hack-with-bay graph</title>
<style>
  html,body{margin:0;height:100%;background:#0b0e14;color:#e6edf3;font:14px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;overflow:hidden}
  #hud{position:fixed;top:16px;left:18px;z-index:2;pointer-events:none}
  #hud h1{font-size:15px;margin:0 0 2px;font-weight:600;letter-spacing:.2px}
  #hud .sub{color:#8b98a9;font-size:12px}
  #live{color:#34d399;font-size:11px;margin-top:3px}
  #legend{position:fixed;bottom:16px;left:18px;z-index:2;font-size:12px;color:#c2ccd6}
  #legend span{display:inline-flex;align-items:center;margin-right:16px}
  #legend i{width:10px;height:10px;border-radius:50%;display:inline-block;margin-right:6px}
  canvas{display:block}
</style></head>
<body>
<div id="hud"><h1>hack-with-bay &middot; live verification graph</h1><div class="sub" id="sub">__TITLE__</div><div id="live"></div></div>
<div id="legend">
  <span><i style="background:#38bdf8;box-shadow:0 0 8px #38bdf8"></i>grounded (in memory)</span>
  <span><i style="background:#34d399;box-shadow:0 0 8px #34d399"></i>new (green node)</span>
  <span><i style="background:#f59e0b;border-radius:2px"></i>speech beat</span>
</div>
<canvas id="c"></canvas>
<script>
const INLINE = __DATA__;
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W,H; function resize(){W=cv.width=innerWidth;H=cv.height=innerHeight;} resize(); addEventListener('resize',resize);
const COL = {grounded:'#38bdf8', new:'#34d399', beat:'#f59e0b'};

let N=[], L=[], byId={}, deg={};
function init(data){
  N = data.nodes; L = data.links; byId = {}; deg = {};
  N.forEach(n=>{byId[n.id]=n; if(n.x===undefined){n.x=W/2+(Math.random()-.5)*W*0.6; n.y=H/2+(Math.random()-.5)*H*0.6; n.vx=0; n.vy=0;}});
  L.forEach(l=>{l.s=byId[l.source]; l.t=byId[l.target];});
  L.forEach(l=>{deg[l.source]=(deg[l.source]||0)+1;deg[l.target]=(deg[l.target]||0)+1;});
}
init(INLINE);

async function refresh(){
  try{
    const r = await fetch('/api/graph', {cache:'no-store'});
    if(!r.ok) return;
    const d = await r.json();
    if(!d.nodes) return;
    if(d.nodes.length !== N.length){ init(d); }
    document.getElementById('sub').textContent = d.title || '';
    const t = new Date();
    document.getElementById('live').textContent = 'live from Butterbase - ' + d.nodes.length + ' nodes - updated ' + t.toLocaleTimeString();
  }catch(e){ /* local file: keep inlined data */ }
}
refresh(); setInterval(refresh, 5000);

function tick(){
  for(let i=0;i<N.length;i++){const a=N[i];
    for(let j=i+1;j<N.length;j++){const b=N[j];
      let dx=a.x-b.x, dy=a.y-b.y, d2=dx*dx+dy*dy+0.01, d=Math.sqrt(d2);
      let f=2200/d2; let fx=f*dx/d, fy=f*dy/d;
      a.vx+=fx; a.vy+=fy; b.vx-=fx; b.vy-=fy;
    }
    a.vx += (W/2-a.x)*0.002; a.vy += (H/2-a.y)*0.002;
  }
  L.forEach(l=>{const a=l.s,b=l.t; if(!a||!b)return;
    let dx=b.x-a.x, dy=b.y-a.y, d=Math.sqrt(dx*dx+dy*dy)+0.01;
    let rest = l.kind==='seq'?70:110; let f=(d-rest)*0.02;
    let fx=f*dx/d, fy=f*dy/d; a.vx+=fx; a.vy+=fy; b.vx-=fx; b.vy-=fy;
  });
  N.forEach(n=>{n.vx*=0.85; n.vy*=0.85; n.x+=n.vx; n.y+=n.vy;
    n.x=Math.max(20,Math.min(W-20,n.x)); n.y=Math.max(40,Math.min(H-20,n.y));});
}
function draw(){
  ctx.clearRect(0,0,W,H);
  ctx.lineWidth=1;
  L.forEach(l=>{if(!l.s||!l.t)return; ctx.strokeStyle=l.kind==='seq'?'rgba(245,158,11,.35)':'rgba(120,140,160,.14)';
    ctx.beginPath(); ctx.moveTo(l.s.x,l.s.y); ctx.lineTo(l.t.x,l.t.y); ctx.stroke();});
  N.forEach(n=>{const c=COL[n.status];
    if(n.type==='beat'){ctx.fillStyle=c; ctx.fillRect(n.x-8,n.y-8,16,16);
      ctx.fillStyle='#0b0e14'; ctx.font='bold 10px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(n.label,n.x,n.y);
    } else {
      const r=4+Math.min(6,(deg[n.id]||1)); ctx.shadowColor=c; ctx.shadowBlur=10;
      ctx.fillStyle=c; ctx.beginPath(); ctx.arc(n.x,n.y,r,0,7); ctx.fill(); ctx.shadowBlur=0;
      if((deg[n.id]||0)>=2){ctx.fillStyle='rgba(230,237,243,.85)'; ctx.font='10px sans-serif'; ctx.textAlign='left'; ctx.textBaseline='middle'; ctx.fillText(n.label,n.x+r+3,n.y);}
    }
  });
}
function loop(){for(let k=0;k<2;k++)tick(); draw(); requestAnimationFrame(loop);} loop();
</script></body></html>"""


def main():
    title, nodes, links = latest_meeting_graph()
    out_dir = pathlib.Path(r"C:\Users\jxkoh\hack-with-bay\web")
    out_dir.mkdir(exist_ok=True)
    (out_dir / "graph_data.json").write_text(
        json.dumps({"title": title, "nodes": nodes, "links": links}), encoding="utf-8"
    )
    html = HTML.replace("__TITLE__", title).replace(
        "__DATA__", json.dumps({"nodes": nodes, "links": links})
    )
    (out_dir / "graph.html").write_text(html, encoding="utf-8")
    (out_dir / "index.html").write_text(html, encoding="utf-8")
    print(f"meeting: {title}")
    print(f"nodes: {len(nodes)}  links: {len(links)}")
    print(f"wrote {out_dir / 'index.html'}  (+ graph.html, graph_data.json)")


if __name__ == "__main__":
    main()
