"""
Lets clients ask the server what its own LAN address is, so they can
build shareable URLs (join link, presenter link) that work from *other*
devices — not just whatever address the current browser happened to use
to reach the dashboard (which might be `localhost`, useless to anyone
else).
"""
from fastapi import APIRouter

from app.config import settings
from app.discovery.mdns import get_local_ip

router = APIRouter(prefix="/api/server", tags=["server"])


@router.get("/info")
async def server_info():
    return {"lan_ip": get_local_ip(), "port": settings.port}
