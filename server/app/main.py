"""
FastAPI entrypoint: wires together REST routes, the WebSocket game
endpoint, DB init, and LAN discovery. Run with:

    uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import admin, auth, games, quizzes, server_info
from app.bootstrap import ensure_admin_account
from app.database import init_db
from app.discovery.mdns import start_mdns_advertisement, stop_mdns_advertisement
from app.ws.router import router as ws_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()  # TODO: replace with Alembic migrations before real data is at stake
    await ensure_admin_account()
    await start_mdns_advertisement()
    yield
    await stop_mdns_advertisement()


app = FastAPI(title="Vichara Host Server", lifespan=lifespan)

# LAN-only: any device on the subnet may hit this from a browser (Web App),
# so CORS is wide open rather than locked to a known origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(quizzes.router)
app.include_router(games.router)
app.include_router(server_info.router)
app.include_router(ws_router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}
