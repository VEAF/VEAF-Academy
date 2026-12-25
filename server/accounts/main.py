"""The accounts of VEAF-Academy. The app works without this service: it only offers to keep the settings."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import admin, api
from .config import config
from .service import Refused, create_first_admin
from .web import Guard


@asynccontextmanager
async def _start(_app: FastAPI) -> AsyncIterator[None]:
    config()
    create_first_admin()
    yield


app = FastAPI(title="VEAF-Academy accounts", lifespan=_start, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(Guard)
app.include_router(api.router)
app.include_router(admin.router)


@app.exception_handler(Refused)
def _refused(_request: Request, error: Refused) -> JSONResponse:
    headers = {"Retry-After": str(error.wait)} if error.wait else None
    return JSONResponse({"code": error.code}, error.status, headers)


@app.exception_handler(RequestValidationError)
def _invalid(_request: Request, _error: RequestValidationError) -> JSONResponse:
    # The usual answer repeats what was sent, passwords included.
    return JSONResponse({"code": "invalid"}, 422)
