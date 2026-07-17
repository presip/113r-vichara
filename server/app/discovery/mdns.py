"""
Advertises this server on the LAN via mDNS/Zeroconf as
`_vichara._tcp.local.` so native mobile/TV apps can auto-discover it
without the user typing an IP. Web App joins via QR/URL instead (browsers
don't do mDNS), so this only matters for the native clients.
"""
import socket

from zeroconf import ServiceInfo
from zeroconf.asyncio import AsyncZeroconf

from app.config import settings

# NOTE: must use the async variant here, not zeroconf.Zeroconf. The sync
# API assumes it's being called from a thread with no event loop of its
# own running; calling it from inside FastAPI/uvicorn's loop (as the
# lifespan hook does) raises zeroconf._exceptions.EventLoopBlocked.
_zeroconf: AsyncZeroconf | None = None
_service_info: ServiceInfo | None = None


def get_local_ip() -> str:
    # TODO: this picks *a* LAN interface heuristically; on multi-NIC hosts
    # it may need to be explicit/configurable.
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


async def start_mdns_advertisement() -> None:
    global _zeroconf, _service_info
    if not settings.mdns_enabled:
        return

    ip = get_local_ip()
    service_type = "_vichara._tcp.local."
    service_name = f"{settings.mdns_service_name}.{service_type}"

    _service_info = ServiceInfo(
        service_type,
        service_name,
        addresses=[socket.inet_aton(ip)],
        port=settings.port,
        properties={"path": "/"},
    )
    _zeroconf = AsyncZeroconf()
    await _zeroconf.async_register_service(_service_info)


async def stop_mdns_advertisement() -> None:
    if _zeroconf is not None and _service_info is not None:
        await _zeroconf.async_unregister_service(_service_info)
        await _zeroconf.async_close()
