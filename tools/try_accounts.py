"""Serves the app and the optional accounts together, at http://localhost:5226, to try them on one PC.

    uv run --project server python tools/try_accounts.py

It builds the app first. The accounts and the password of the administrator stay in a temporary folder,
outside the repository: delete this folder to start again. `--without-accounts` serves the app alone, as
when the service is down. For the real server, see `docs/DEPLOIEMENT.md`.
"""

import argparse
import mimetypes
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import uvicorn
from alembic import command
from alembic.config import Config
from fastapi import FastAPI, Response
from starlette.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "server"
FOLDER = Path(tempfile.gettempdir()) / "veaf-academy-essai"
PORT = 5226
ADMIN = "Admin"


def accounts() -> FastAPI:
    FOLDER.mkdir(exist_ok=True)
    database, password = FOLDER / "accounts.db", FOLDER / "mot-de-passe-admin.txt"
    if not password.exists():
        if database.exists():
            sys.exit(f"{password} is missing: delete the folder {FOLDER} to start again.")
        password.write_text(secrets.token_urlsafe(15), encoding="utf-8")

    # Nothing from the environment of this PC: neither another database, nor Discord.
    for name in [x for x in os.environ if x.upper().startswith("ACADEMY_")]:
        del os.environ[name]
    os.environ |= {
        "ACADEMY_PUBLIC_URL": f"http://localhost:{PORT}",
        "ACADEMY_DATABASE": str(database),
        "ACADEMY_ADMIN_NAME": ADMIN,
        "ACADEMY_ADMIN_PASSWORD": password.read_text(encoding="utf-8").strip(),
    }
    sys.path.insert(0, str(SERVER))
    os.chdir(SERVER)
    command.upgrade(Config("alembic.ini"), "head")
    from accounts.main import app

    print(f"Administrator: {ADMIN}. The password is in {password}", flush=True)
    return app


def no_accounts() -> FastAPI:
    """Answers like `nginx.conf` when the service is down."""
    app = FastAPI(openapi_url=None)
    app.get("/api/session", status_code=204)(lambda: Response(status_code=204))
    app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])(
        lambda path: Response(status_code=502)
    )
    return app


def main() -> None:
    parser = argparse.ArgumentParser(description="Serves the app and the optional accounts on this PC.")
    parser.add_argument("--without-accounts", action="store_true", help="as when the service is down")
    alone = parser.parse_args().without_accounts

    npm = shutil.which("npm") or sys.exit("Node.js is missing.")
    subprocess.run([npm, "run", "build"], cwd=ROOT, check=True)

    app = no_accounts() if alone else accounts()
    # On Windows, the registry may give another type to these files, and the browser then refuses them.
    mimetypes.add_type("text/javascript", ".js")
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True))
    print(f"Open http://localhost:{PORT} (Ctrl+C to stop)", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
