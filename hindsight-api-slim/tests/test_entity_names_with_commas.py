"""An entity name containing ", " must reach list and graph rows as one name."""

import uuid

import pytest

from hindsight_api import RequestContext
from hindsight_api.engine.memory_engine import MemoryEngine


@pytest.mark.asyncio
@pytest.mark.memory_backend_incompatible
async def test_name_with_comma_stays_one_name(memory: MemoryEngine, request_context: RequestContext):
    bank_id = f"test-entity-comma-{uuid.uuid4().hex[:8]}"
    await memory.ensure_bank_profile(bank_id=bank_id, request_context=request_context)
    try:
        await memory.retain_batch_async(
            bank_id=bank_id,
            contents=[{"content": "The contract was signed on Friday.", "entities": [{"text": "Acme, Inc."}]}],
            request_context=request_context,
        )

        listed = await memory.list_memory_units(bank_id, limit=100, request_context=request_context)
        graph = await memory.get_graph_data(bank_id, request_context=request_context)

        for rows in (listed["items"], graph["table_rows"]):
            names = [name for row in rows for name in row["entity_names"]]
            assert "Acme, Inc." in names
            assert "Acme" not in names and "Inc." not in names
    finally:
        await memory.delete_bank(bank_id, request_context=request_context)
