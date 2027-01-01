"""The routes for the administrator."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select, update

from . import service
from .config import config
from .db import Invite, Quota, User
from .service import Refused
from .web import Db, admin

router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin)])


class Places(BaseModel):
    places: Annotated[int, Field(ge=0, le=100_000)]


class NewInvite(BaseModel):
    label: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] = ""
    days: Annotated[int, Field(ge=1, le=365)]
    uses: Annotated[int, Field(ge=1, le=1000)]


@router.get("")
def overview(db: Db) -> dict[str, Any]:
    users = db.scalars(select(User).order_by(User.created_at.desc(), User.id.desc()))
    invites = db.scalars(select(Invite).order_by(Invite.created_at.desc(), Invite.id.desc()))
    return {
        "places": service.places(db),
        "taken": service.places_taken(db),
        "users": [
            {
                "id": x.id,
                "name": x.name,
                "origin": x.origin,
                "admin": x.admin,
                "instructor": x.instructor,
                "password": x.password_hash is not None,
                "created": x.created_at,
                "lastLogin": x.last_login_at,
            }
            for x in users
        ],
        "invites": [
            {
                "id": x.id,
                "label": x.label,
                "uses": x.uses,
                "maxUses": x.max_uses,
                "expires": x.expires_at,
            }
            for x in invites
        ],
    }


@router.put("/places", status_code=204)
def set_places(body: Places, db: Db) -> None:
    db.execute(update(Quota).values(places=body.places))
    db.commit()


@router.post("/invites", status_code=201)
def add_invite(body: NewInvite, db: Db) -> dict[str, str]:
    """The link is readable only here: the database keeps a hash. After « # », no server logs it."""
    token = service.new_invite(db, body.label, body.days, body.uses)
    db.commit()
    return {"url": f"{config().public_url}/#invitation={token}"}


@router.delete("/invites/{invite_id}", status_code=204)
def cancel_invite(invite_id: int, db: Db) -> None:
    invite = db.get(Invite, invite_id)
    if invite:
        db.delete(invite)
        db.commit()


class Right(BaseModel):
    instructor: bool


def _user(db: Db, user_id: int) -> User:
    user = db.get(User, user_id)
    if not user:
        raise Refused("not-found", 404)
    return user


@router.put("/users/{user_id}/instructor", status_code=204)
def set_instructor(user_id: int, body: Right, db: Db) -> None:
    """It counts at once, on every device: the right is read at each request."""
    _user(db, user_id).instructor = body.instructor
    db.commit()


@router.delete("/users/{user_id}", status_code=204)
def delete_user(user_id: int, db: Db) -> None:
    user = _user(db, user_id)
    if user.admin:
        raise Refused("admin-stays")
    db.delete(user)
    db.commit()


@router.post("/users/{user_id}/password", status_code=201)
def password_link(user_id: int, db: Db) -> dict[str, str]:
    user = _user(db, user_id)
    if user.password_hash is None:
        raise Refused("no-password")
    token = service.new_password_link(db, user)
    db.commit()
    return {"url": f"{config().public_url}/#mot-de-passe={token}"}
