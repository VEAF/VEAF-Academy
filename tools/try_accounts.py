"""Serves the app and the optional accounts together, at http://localhost:5226, to try them on one PC.

    uv run --project server python tools/try_accounts.py

It builds the app first. The accounts and the password of the administrator stay in a temporary folder,
outside the repository: delete this folder to start again. `--without-accounts` serves the app alone, as
when the service is down. For the real server, see `docs/DEPLOIEMENT.md`.

`--feedback` really sends the remarks of « Suggérer / signaler » to a Discord channel. It asks for the
address of the webhook, without showing it. This address is a secret: it stays in the memory of this tool.

Each flight is written in `trial-flights/` while it is flown, one file each: `npm run flight` tells what
happened in the last one. Only this tool does it. The real service has no such address.
"""

import argparse
import getpass
import json
import mimetypes
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import warnings
from pathlib import Path

import uvicorn
from alembic import command
from alembic.config import Config
from fastapi import FastAPI, Request, Response
from starlette.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "server"
FOLDER = Path(tempfile.gettempdir()) / "veaf-academy-essai"
PORT = 5226
# Left out of the repository, and of the images: see `.gitignore` and `.dockerignore`.
FLIGHTS = ROOT / "trial-flights"
FLIGHTS_PATH = "/trial/flights"
LARGEST_FLIGHT = 1024 * 1024
ADMIN = "Admin"


def ask_webhook() -> str:
    """The address of the webhook, typed or pasted. It is never shown, nor said again."""
    sys.path.insert(0, str(SERVER))
    from accounts.config import is_webhook

    with warnings.catch_warnings():
        # A terminal that would show it.
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            address = getpass.getpass("Address of the Discord webhook (nothing is shown): ").strip()
        except (getpass.GetPassWarning, EOFError):
            sys.exit(
                "This terminal cannot hide what is typed. Run the tool in another one, such as PowerShell."
            )
    if not is_webhook(address):
        sys.exit(
            "This is not the address of a Discord webhook: it is empty, cut, or from another site. "
            "It looks like https://discord.com/api/webhooks/<number>/<token>. Nothing was started."
        )
    return address


def accounts(webhook: str | None = None) -> FastAPI:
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
    if webhook:
        os.environ["ACADEMY_FEEDBACK_WEBHOOK"] = webhook
    sys.path.insert(0, str(SERVER))
    os.chdir(SERVER)
    command.upgrade(Config("alembic.ini"), "head")
    from accounts.main import app

    if webhook:
        print("The remarks really go to the Discord channel of this webhook.", flush=True)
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


def with_flights(app: FastAPI, page: str) -> FastAPI:
    """Stands in front of the app: keeps its flights, and tells the page where to send them."""
    outer = FastAPI(openapi_url=None, lifespan=lambda _: app.router.lifespan_context(app))
    told = page.replace("<head>", f'<head><meta name="trial-flights" content="{FLIGHTS_PATH}">', 1)

    @outer.get("/")
    def home() -> Response:
        return Response(told, media_type="text/html", headers={"Cache-Control": "no-cache"})

    @outer.put(FLIGHTS_PATH + "/{name}", status_code=204)
    async def keep(name: str, request: Request) -> Response:
        # Another site open in the same browser must not write here.
        ours = request.headers.get("origin") == f"http://localhost:{PORT}"
        if not ours or not re.fullmatch(r"[\w-]{1,80}", name, re.ASCII):
            return Response(status_code=403)
        body = b""
        async for part in request.stream():
            body += part
            if len(body) > LARGEST_FLIGHT:
                return Response(status_code=413)
        try:
            flight = json.loads(body)
        except ValueError:
            return Response(status_code=422)
        FLIGHTS.mkdir(exist_ok=True)
        # Written apart, then put in place: whoever reads the file never finds half of it.
        written = FLIGHTS / f"{name}.part"
        written.write_text(json.dumps(flight, ensure_ascii=False), encoding="utf-8")
        written.replace(FLIGHTS / f"{name}.json")
        return Response(status_code=204)

    outer.mount("/", app)
    return outer


def main() -> None:
    parser = argparse.ArgumentParser(description="Serves the app and the optional accounts on this PC.")
    parser.add_argument("--without-accounts", action="store_true", help="as when the service is down")
    parser.add_argument(
        "--feedback", action="store_true", help="asks for a Discord webhook, and really sends the remarks"
    )
    asked = parser.parse_args()
    alone = asked.without_accounts
    if alone and asked.feedback:
        parser.error("--feedback needs the accounts: leave out --without-accounts")
    # Before the build, which takes a while. The build does not get it.
    webhook = ask_webhook() if asked.feedback else None

    npm = shutil.which("npm") or sys.exit("Node.js is missing.")
    subprocess.run([npm, "run", "build"], cwd=ROOT, check=True)

    app = no_accounts() if alone else accounts(webhook)
    # On Windows, the registry may give another type to these files, and the browser then refuses them.
    mimetypes.add_type("text/javascript", ".js")
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True))
    app = with_flights(app, (ROOT / "dist" / "index.html").read_text(encoding="utf-8"))
    print(f"The flights are kept in {FLIGHTS}", flush=True)
    print(f"Open http://localhost:{PORT} (Ctrl+C to stop)", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
