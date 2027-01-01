"""The accounts of VEAF-Academy. The app works without this service: it only offers to keep the settings."""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import admin, api, exams, feedback, library
from .config import config
from .security import limiters
from .service import Refused, create_first_admin
from .web import Guard

# It writes the address of each request, and that of the webhook is a secret.
logging.getLogger("httpx").setLevel(logging.WARNING)


async def _forget_addresses() -> None:
    while True:
        await asyncio.sleep(5 * 60)
        for limiter in limiters:
            limiter.purge()


@asynccontextmanager
async def _start(_app: FastAPI) -> AsyncIterator[None]:
    config()
    create_first_admin()
    purge = asyncio.create_task(_forget_addresses())
    yield
    purge.cancel()


app = FastAPI(title="VEAF-Academy accounts", lifespan=_start, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(Guard)
app.include_router(api.router)
app.include_router(admin.router)
app.include_router(feedback.router)
app.include_router(library.router)
app.include_router(exams.router)


@app.exception_handler(Refused)
def _refused(_request: Request, error: Refused) -> JSONResponse:
    headers = {"Retry-After": str(error.wait)} if error.wait else None
    return JSONResponse({"code": error.code}, error.status, headers)


@app.exception_handler(RequestValidationError)
def _invalid(_request: Request, _error: RequestValidationError) -> JSONResponse:
    # The usual answer repeats what was sent, passwords included.
    return JSONResponse({"code": "invalid"}, 422)
