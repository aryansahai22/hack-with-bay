"""
ask_memory.py  ::  ask the seeded Cognee memory graph a question.

Proof that the memory layer is real and queryable. Uses GRAPH_COMPLETION, which
answers ONLY from what was seeded (your notes), so a correct answer proves the
graph is populated with your data.

    .venv\\Scripts\\python ask_memory.py "What is gbrain?"
"""

import asyncio
import sys

from dotenv import load_dotenv

load_dotenv()

import cognee
from cognee import SearchType

DEFAULT_QS = [
    "What is gbrain and where does it run?",
    "What is the 24/7 DigitalOcean droplet used for?",
    "What is RunPod used for in this setup?",
]


async def ask(q: str):
    ans = await cognee.search(query_text=q, query_type=SearchType.GRAPH_COMPLETION)
    text = ans[0] if isinstance(ans, list) and ans else ans
    return str(text)


async def main():
    questions = [" ".join(sys.argv[1:])] if len(sys.argv) > 1 else DEFAULT_QS
    for q in questions:
        print("\nQ:", q)
        print("A:", (await ask(q))[:500])
        print("-" * 72)


if __name__ == "__main__":
    asyncio.run(main())
