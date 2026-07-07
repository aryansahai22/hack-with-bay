"""
butterbase.py  ::  minimal Butterbase client for hack-with-bay.

Two planes:
  - CONTROL plane (MCP over HTTP): create app, manage schema, RLS. Uses the
    Model Context Protocol JSON-RPC endpoint. See BB.mcp_call().
  - DATA plane (REST auto-api): insert / select / update rows once tables exist.
    PostgREST-style: POST/GET /v1/<app_id>/<table>.

Auth for both is the service key (bb_sk_...) as a Bearer token.
"""

import json
import os

import requests
from dotenv import load_dotenv

load_dotenv()

KEY = os.environ["BUTTERBASE_KEY"]
MCP_URL = os.environ.get("BUTTERBASE_MCP_URL", "https://api.butterbase.ai/mcp")
APP_ID = os.environ.get("BUTTERBASE_APP_ID")
API_BASE = os.environ.get("BUTTERBASE_API_URL")  # https://api.butterbase.ai/v1/<app_id>

_AUTH = {"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}


# --------------------------------------------------------------------------- #
#  Control plane: MCP over HTTP                                                #
# --------------------------------------------------------------------------- #
class MCP:
    def __init__(self):
        self.sid = None
        self._rpc("initialize", {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "hack-with-bay", "version": "0.1"},
        })
        self._rpc("notifications/initialized", notif=True)

    def _rpc(self, method, params=None, notif=False):
        h = dict(_AUTH)
        h["Accept"] = "application/json, text/event-stream"
        if self.sid:
            h["Mcp-Session-Id"] = self.sid
        body = {"jsonrpc": "2.0", "method": method}
        if not notif:
            body["id"] = 1
        if params is not None:
            body["params"] = params
        r = requests.post(MCP_URL, headers=h, json=body, timeout=120)
        if not self.sid and r.headers.get("Mcp-Session-Id"):
            self.sid = r.headers["Mcp-Session-Id"]
        ct = r.headers.get("content-type", "")
        if "event-stream" in ct:
            txt = "\n".join(l[5:].strip() for l in r.text.splitlines() if l.startswith("data:"))
        else:
            txt = r.text
        try:
            return json.loads(txt)
        except Exception:
            return txt

    def call(self, tool, arguments):
        """Call a Butterbase MCP tool; return the parsed JSON result."""
        res = self._rpc("tools/call", {"name": tool, "arguments": arguments})
        try:
            text = res["result"]["content"][0]["text"]
            try:
                return json.loads(text)
            except Exception:
                return text
        except Exception:
            return res


# --------------------------------------------------------------------------- #
#  Data plane: REST auto-api                                                   #
# --------------------------------------------------------------------------- #
def insert(table, row):
    r = requests.post(f"{API_BASE}/{table}", headers=_AUTH, json=row, timeout=30)
    return r.status_code, (r.json() if r.text else None)


def select(table, params=None):
    r = requests.get(f"{API_BASE}/{table}", headers=_AUTH, params=params or {}, timeout=30)
    return r.status_code, (r.json() if r.text else None)
