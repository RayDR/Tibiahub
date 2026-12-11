from typing import List, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.exc import SQLAlchemyError
from datetime import UTC, date, datetime, time, timedelta
from sqlalchemy import func, or_

from app.db.database import get_db
from app.models.guild import Announcement, GuildEvent, EventAttendance, Recruitment, AnnouncementType, EventType
from app.models.guild_member_snapshot import GuildMemberSnapshot
from app.models.settings import SystemSettings
from app.models.user import User
from app.models.guild_management import GuildRosterCharacter
from app.models.workspace_audit import WorkspaceAudit
from app.schemas.guild import (
    AnnouncementCreate, AnnouncementResponse,
    EventCreate, EventResponse,
    RecruitmentCreate, RecruitmentResponse, RecruitmentUpdate,
    AttendanceCreate, AttendanceResponse,
    GuildMemberSnapshotPayload,
    GuildMemberSnapshotResponse,
)
from app.api.v1.endpoints.auth import get_current_user, get_current_active_user, get_current_admin_user, get_current_manager_user
from app.core.permissions import (
    can_manage_announcements, can_manage_events, can_manage_guild_members, is_global_admin,
    require_guild_management,
)
from app.services.tibia_api import get_active_guild_members, get_guild_info
from app.services.guild_authorization_service import GuildAuthorizationService

router = APIRouter()


class SoftDeletePayload(BaseModel):
    reason: Optional[str] = None


def _require_capability(allowed: bool) -> None:
    if not allowed:
        raise HTTPException(status_code=403, detail="Insufficient guild workspace permissions")


def _audit_admin_change(db: Session, actor: User, guild_name: str, action: str, target_type: str, target_id: int) -> None:
    """Record assisted admin mutations as system/audited workspace actions."""
    if is_global_admin(actor):
        db.add(WorkspaceAudit(actor_id=actor.id, workspace_type="admin_guild_assist", guild_name=guild_name,
                               action=action, target_type=target_type, target_id=str(target_id), assisted=True,
                               safe_metadata={"actor_context": "system", "source": "admin_assistance"}))


@router.get("/me")
def get_own_guild_workspace(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    contexts = GuildAuthorizationService.guild_contexts(db, current_user)
    selected = contexts[0] if contexts else None
    guild_name = selected["guild_name"] if selected else ""
    return {
        "workspace_type": "guild" if guild_name else "personal",
        "status": "ready" if guild_name else "no_guild",
        "guild_name": guild_name or None,
        "world_name": selected.get("world_name") if selected else None,
        "role": selected.get("role") if selected else "guild_member",
        "capabilities": {
            "manage_members": bool(guild_name and can_manage_guild_members(current_user, guild_name, db)),
            "manage_announcements": bool(guild_name and can_manage_announcements(current_user, guild_name, db)),
            "manage_events": bool(guild_name and can_manage_events(current_user, guild_name, db)),
            "guilds": {
                capability: GuildAuthorizationService.manageable_guilds(db, current_user, capability)
                for capability in ("raffles.manage", "events.manage", "hunts.manage", "announcements.manage")
            },
            "change_guild_scope": len(contexts) > 1,
        },
        "guilds": contexts,
    }


@router.get("/me/dashboard")
def get_own_guild_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    contexts = GuildAuthorizationService.guild_contexts(db, current_user)
    if not contexts:
        raise HTTPException(status_code=409, detail="No guild membership is linked to this account")
    selected = contexts[0]
    guild_name = selected["guild_name"]
    announcements = db.query(Announcement).filter(
        Announcement.guild_name.ilike(guild_name), Announcement.is_deleted.is_(False),
    ).options(selectinload(Announcement.author)).order_by(Announcement.created_at.desc()).limit(3).all()
    events = db.query(GuildEvent).filter(
        GuildEvent.guild_name.ilike(guild_name), GuildEvent.is_deleted.is_(False),
    ).options(selectinload(GuildEvent.author)).order_by(GuildEvent.start_time.asc()).limit(3).all()
    return {
        "guild_name": guild_name,
        "world_name": selected.get("world_name"),
        "role": selected["role"],
        "member_count": db.query(GuildRosterCharacter.id).filter(
            GuildRosterCharacter.normalized_guild_name == " ".join(guild_name.split()).casefold(),
            GuildRosterCharacter.is_current.is_(True),
        ).count(),
        "announcements": announcements,
        "events": events,
    }


def _resolve_guild_scope(current_user: User, requested_guild: str | None, db: Session | None = None) -> str:
    if db is None:
        raise HTTPException(status_code=503, detail="Canonical guild authorization is unavailable")
    contexts = GuildAuthorizationService.guild_contexts(db, current_user)
    guild_name = (requested_guild or (contexts[0]["guild_name"] if contexts else "")).strip()
    if not guild_name:
        raise HTTPException(status_code=400, detail="A guild name is required")
    if not is_global_admin(current_user):
        verified_member = GuildAuthorizationService.is_verified_member(db, current_user, guild_name)
        granted = any(
            GuildAuthorizationService.has_grant(db, current_user, guild_name, capability)
            for capability in ("raffles.manage", "events.manage", "hunts.manage", "announcements.manage")
        )
        if not verified_member and not granted:
            raise HTTPException(status_code=403, detail="Verified character ownership or an active guild grant is required")
    return guild_name


def _latest_snapshot_page(
    db: Session,
    guild_name: str,
    *,
    skip: int = 0,
    limit: int = 400,
    search: str | None = None,
    sort: str = "level",
) -> tuple[list[GuildMemberSnapshot], int]:
    normalized_name = func.lower(func.trim(GuildMemberSnapshot.character_name))
    latest_rows = db.query(
        GuildMemberSnapshot.id.label("snapshot_id"),
        func.row_number().over(
            partition_by=normalized_name,
            order_by=(GuildMemberSnapshot.snapshot_at.desc(), GuildMemberSnapshot.id.desc()),
        ).label("row_number"),
    ).filter(GuildMemberSnapshot.guild_name.ilike(guild_name)).subquery()
    query = db.query(GuildMemberSnapshot).join(
        latest_rows, GuildMemberSnapshot.id == latest_rows.c.snapshot_id
    ).filter(latest_rows.c.row_number == 1)
    term = (search or "").strip()
    if term:
        pattern = f"%{term}%"
        query = query.filter(or_(
            GuildMemberSnapshot.character_name.ilike(pattern),
            GuildMemberSnapshot.vocation.ilike(pattern),
            GuildMemberSnapshot.rank.ilike(pattern),
            GuildMemberSnapshot.role.ilike(pattern),
        ))
    total = query.count()
    if sort == "name":
        ordering = (func.lower(GuildMemberSnapshot.character_name).asc(), GuildMemberSnapshot.id.asc())
    else:
        ordering = (
            GuildMemberSnapshot.level.desc(),
            func.lower(GuildMemberSnapshot.character_name).asc(),
            GuildMemberSnapshot.id.asc(),
        )
    return query.order_by(*ordering).offset(skip).limit(limit).all(), total


def _member_identity_map(db: Session, guild_name: str) -> dict[str, GuildRosterCharacter]:
    rows = db.query(GuildRosterCharacter).filter(
        GuildRosterCharacter.normalized_guild_name == " ".join(guild_name.split()).casefold(),
        GuildRosterCharacter.is_current.is_(True),
    ).options(selectinload(GuildRosterCharacter.linked_user)).all()
    return {row.normalized_character_name: row for row in rows}


def _snapshot_response(row: GuildMemberSnapshot, identities: dict[str, GuildRosterCharacter], *, current_user: User | None = None, can_view_private_identity: bool = False) -> GuildMemberSnapshotResponse:
    identity = identities.get(" ".join(row.character_name.split()).casefold())
    linked = identity.linked_user if identity and identity.linked_user and identity.linked_user.is_active else None
    return GuildMemberSnapshotResponse(
        character_name=row.character_name, level=row.level, vocation=row.vocation,
        rank=row.rank, role=row.role, last_login=row.last_login, world=row.world,
        snapshot_at=row.snapshot_at,
        linked_user_id=linked.id if linked else None,
        linked_username=linked.username if linked else None,
        linked_email=linked.email if linked and current_user and (linked.id == current_user.id or can_view_private_identity) else None,
        public_profile_url=f"/members/{linked.username}" if linked else None,
        account_identity_known=linked is not None,
    )


async def _sync_guild_snapshot(db: Session, guild_name: str) -> list[GuildMemberSnapshot]:
    guild_info = await get_guild_info(guild_name)
    if not guild_info:
        raise ValueError("Guild data unavailable")

    members = guild_info.get("members") or []
    snapshot_time = datetime.now(UTC)
    created_rows: list[GuildMemberSnapshot] = []
    for member in members:
        row = GuildMemberSnapshot(
            guild_name=guild_name,
            character_name=member.get("name") or "Unknown",
            level=member.get("level"),
            vocation=member.get("vocation"),
            rank=member.get("rank") or member.get("title") or member.get("position"),
            role=member.get("role"),
            last_login=member.get("last_login") or member.get("lastlogin"),
            world=guild_info.get("world"),
            snapshot_at=snapshot_time,
        )
        db.add(row)
        created_rows.append(row)

    db.commit()
    return created_rows

# --- Announcements ---

@router.post("/announcements", response_model=AnnouncementResponse)
def create_announcement(
    *,
    db: Session = Depends(get_db),
    announcement_in: AnnouncementCreate,
    guild_name: Optional[str] = None,
    current_user: User = Depends(get_current_active_user),
) -> Any:
    scoped_guild = _resolve_guild_scope(current_user, guild_name, db)
    _require_capability(can_manage_announcements(current_user, scoped_guild, db))
    announcement = Announcement(
        title=announcement_in.title,
        content=announcement_in.content,
        type=announcement_in.type,
        author_id=current_user.id,
        guild_name=scoped_guild,
    )
    db.add(announcement)
    db.flush()
    _audit_admin_change(db, current_user, scoped_guild, "announcement_created", "announcement", announcement.id)
    db.commit()
    db.refresh(announcement)
    return announcement

@router.get("/announcements", response_model=List[AnnouncementResponse])
def read_announcements(
    skip: int = 0,
    limit: int = 100,
    include_deleted: bool = False,
    guild_name: Optional[str] = None,
    announcement_type: Optional[AnnouncementType] = Query(None, alias="type"),
    author_name: Optional[str] = Query(None, max_length=100),
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
) -> Any:
    scoped_guild = _resolve_guild_scope(current_user, guild_name, db)
    query = db.query(Announcement).filter(Announcement.guild_name.ilike(scoped_guild))
    if not include_deleted:
        query = query.filter(Announcement.is_deleted == False)
    if announcement_type is not None:
        query = query.filter(Announcement.type == announcement_type)
    if author_name:
        query = query.filter(Announcement.author.has(User.username.ilike(f"%{author_name}%")))
    if date_from is not None:
        query = query.filter(
            Announcement.created_at
            >= datetime.combine(date_from, time.min, tzinfo=UTC)
        )
    if date_to is not None:
        query = query.filter(
            Announcement.created_at
            < datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=UTC)
        )
    announcements = (
        query.options(selectinload(Announcement.author))
        .order_by(Announcement.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return announcements


@router.delete("/announcements/{announcement_id}", response_model=AnnouncementResponse)
def soft_delete_announcement(
    announcement_id: int,
    payload: Optional[SoftDeletePayload] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
) -> Any:
    announcement = db.query(Announcement).filter(Announcement.id == announcement_id).first()
    if not announcement:
        raise HTTPException(status_code=404, detail="Announcement not found")
    _require_capability(can_manage_announcements(current_user, announcement.guild_name, db))
    announcement.is_deleted = True
    announcement.deleted_at = datetime.now(UTC)
    announcement.deleted_by_user_id = current_user.id
    announcement.delete_reason = payload.reason if payload else None
    _audit_admin_change(db, current_user, announcement.guild_name, "announcement_deleted", "announcement", announcement.id)
    db.commit()
    db.refresh(announcement)
    return announcement


@router.post("/announcements/{announcement_id}/restore", response_model=AnnouncementResponse)
def restore_announcement(
    announcement_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
) -> Any:
    announcement = db.query(Announcement).filter(Announcement.id == announcement_id).first()
    if not announcement:
        raise HTTPException(status_code=404, detail="Announcement not found")
    _require_capability(can_manage_announcements(current_user, announcement.guild_name, db))
    announcement.is_deleted = False
    announcement.deleted_at = None
    announcement.deleted_by_user_id = None
    announcement.delete_reason = None
    _audit_admin_change(db, current_user, announcement.guild_name, "announcement_restored", "announcement", announcement.id)
    db.commit()
    db.refresh(announcement)
    return announcement

# --- Events ---

@router.post("/events", response_model=EventResponse)
def create_event(
    *,
    db: Session = Depends(get_db),
    event_in: EventCreate,
    guild_name: Optional[str] = None,
    current_user: User = Depends(get_current_active_user)
) -> Any:
    scoped_guild = _resolve_guild_scope(current_user, guild_name, db)
    _require_capability(can_manage_events(current_user, scoped_guild, db))
    event = GuildEvent(
        title=event_in.title,
        description=event_in.description,
        start_time=event_in.start_time,
        end_time=event_in.end_time,
        type=event_in.type,
        author_id=current_user.id,
        guild_name=scoped_guild,
    )
    db.add(event)
    db.flush()
    _audit_admin_change(db, current_user, scoped_guild, "event_created", "event", event.id)
    db.commit()
    db.refresh(event)
    return event

@router.get("/events", response_model=List[EventResponse])
def read_events(
    skip: int = 0,
    limit: int = 100,
    include_deleted: bool = False,
    guild_name: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
) -> Any:
    scoped_guild = _resolve_guild_scope(current_user, guild_name, db)
    query = db.query(GuildEvent).filter(GuildEvent.guild_name.ilike(scoped_guild))
    if not include_deleted:
        query = query.filter(GuildEvent.is_deleted == False)
    events = (
        query.options(selectinload(GuildEvent.author))
        .order_by(GuildEvent.start_time.asc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return events


@router.delete("/events/{event_id}", response_model=EventResponse)
def soft_delete_guild_event(
    event_id: int,
    payload: Optional[SoftDeletePayload] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
) -> Any:
    event = db.query(GuildEvent).filter(GuildEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    _require_capability(can_manage_events(current_user, event.guild_name, db))
    event.is_deleted = True
    event.deleted_at = datetime.now(UTC)
    event.deleted_by_user_id = current_user.id
    event.delete_reason = payload.reason if payload else None
    _audit_admin_change(db, current_user, event.guild_name, "event_deleted", "event", event.id)
    db.commit()
    db.refresh(event)
    return event


@router.post("/events/{event_id}/restore", response_model=EventResponse)
def restore_guild_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
) -> Any:
    event = db.query(GuildEvent).filter(GuildEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    _require_capability(can_manage_events(current_user, event.guild_name, db))
    event.is_deleted = False
    event.deleted_at = None
    event.deleted_by_user_id = None
    event.delete_reason = None
    _audit_admin_change(db, current_user, event.guild_name, "event_restored", "event", event.id)
    db.commit()
    db.refresh(event)
    return event

@router.post("/events/{event_id}/attend", response_model=AttendanceResponse)
def attend_event(
    event_id: int,
    status_in: AttendanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user)
) -> Any:
    event = db.query(GuildEvent).filter(GuildEvent.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    _resolve_guild_scope(current_user, event.guild_name, db)
    
    attendance = db.query(EventAttendance).filter(
        EventAttendance.event_id == event_id,
        EventAttendance.user_id == current_user.id
    ).first()

    if attendance:
        attendance.status = status_in.status
    else:
        attendance = EventAttendance(
            event_id=event_id,
            user_id=current_user.id,
            status=status_in.status
        )
        db.add(attendance)
    
    db.commit()
    db.refresh(attendance)
    return attendance

# --- Recruitment ---

@router.post("/recruitments", response_model=RecruitmentResponse)
def report_recruitment(
    *,
    db: Session = Depends(get_db),
    recruitment_in: RecruitmentCreate,
    current_user: User = Depends(get_current_active_user)
) -> Any:
    recruitment = Recruitment(
        recruiter_id=current_user.id,
        recruit_name=recruitment_in.recruit_name,
        notes=recruitment_in.notes
    )
    db.add(recruitment)
    db.commit()
    db.refresh(recruitment)
    return recruitment

@router.get("/recruitments", response_model=List[RecruitmentResponse])
def read_recruitments(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin_user)
) -> Any:
    recruitments = db.query(Recruitment).order_by(Recruitment.created_at.desc()).offset(skip).limit(limit).all()
    return recruitments

@router.get("/raffle/participants")
async def get_raffle_participants(
    guild_name: str,
    days: int = 10,
    current_user: User = Depends(get_current_active_user)
) -> Any:
    """
    Get active guild members for raffle
    """
    scoped_guild = _resolve_guild_scope(current_user, guild_name, db)
    members = await get_active_guild_members(scoped_guild, days)
    return members


@router.get("/features")
async def get_guild_feature_flags(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
) -> Any:
    _ = current_user

    def _flag(key: str, default: bool = True) -> bool:
        try:
            record = db.query(SystemSettings).filter(SystemSettings.key == key).first()
            if not record or record.value is None:
                return default
            return str(record.value).strip().lower() in {"1", "true", "yes", "on"}
        except SQLAlchemyError:
            db.rollback()
            return default

    try:
        return {
            "guild_raffles_enabled": _flag("guild_raffles_enabled", True),
            "guild_contests_enabled": _flag("guild_contests_enabled", True),
        }
    except Exception:
        return {
            "guild_raffles_enabled": True,
            "guild_contests_enabled": True,
        }


@router.get("/{guild_name}/members", response_model=GuildMemberSnapshotPayload)
async def get_guild_members_snapshot(
    guild_name: str,
    refresh: bool = False,
    skip: int = Query(0, ge=0),
    limit: int = Query(400, ge=1, le=400),
    search: str | None = Query(None, max_length=100),
    sort: str = Query("level", pattern="^(level|name)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
) -> Any:
    guild_name = _resolve_guild_scope(current_user, guild_name, db)
    source = "snapshot"
    if refresh:
        if not can_manage_guild_members(current_user, guild_name, db):
            raise HTTPException(status_code=403, detail="Only guild leaders can force sync")

        latest = (
            db.query(GuildMemberSnapshot)
            .filter(GuildMemberSnapshot.guild_name.ilike(guild_name))
            .order_by(GuildMemberSnapshot.snapshot_at.desc())
            .first()
        )
        if latest and latest.snapshot_at and datetime.now(UTC) - latest.snapshot_at < timedelta(hours=1):
            retry_at = latest.snapshot_at + timedelta(hours=1)
            raise HTTPException(status_code=429, detail=f"Manual sync allowed once per hour. Retry after {retry_at.isoformat()} UTC")

        try:
            await _sync_guild_snapshot(db, guild_name)
            source = "live"
        except Exception:
            source = "snapshot"

    rows, total = _latest_snapshot_page(db, guild_name, skip=skip, limit=limit, search=search, sort=sort)
    has_snapshot = db.query(GuildMemberSnapshot.id).filter(
        GuildMemberSnapshot.guild_name.ilike(guild_name)
    ).first() is not None
    if not has_snapshot:
        try:
            await _sync_guild_snapshot(db, guild_name)
            source = "live"
            rows, total = _latest_snapshot_page(db, guild_name, skip=skip, limit=limit, search=search, sort=sort)
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f"Guild members unavailable: {str(exc)}") from exc

    identities = _member_identity_map(db, guild_name)
    can_view_private_identity = is_global_admin(current_user) or can_manage_guild_members(current_user, guild_name, db)
    members = [_snapshot_response(row, identities, current_user=current_user, can_view_private_identity=can_view_private_identity) for row in rows]
    return GuildMemberSnapshotPayload(guild_name=guild_name, source=source, members=members, total=total, skip=skip, limit=limit)


@router.post("/{guild_name}/members/sync", response_model=GuildMemberSnapshotPayload)
async def sync_guild_members_snapshot(
    guild_name: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(400, ge=1, le=400),
    search: str | None = Query(None, max_length=100),
    sort: str = Query("level", pattern="^(level|name)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_manager_user),
) -> Any:
    require_guild_management(current_user, guild_name, db=db, capability="announcements.manage")
    latest = (
        db.query(GuildMemberSnapshot)
        .filter(GuildMemberSnapshot.guild_name.ilike(guild_name))
        .order_by(GuildMemberSnapshot.snapshot_at.desc())
        .first()
    )
    if latest and latest.snapshot_at and datetime.now(UTC) - latest.snapshot_at < timedelta(hours=1):
        retry_at = latest.snapshot_at + timedelta(hours=1)
        raise HTTPException(status_code=429, detail=f"Manual sync allowed once per hour. Retry after {retry_at.isoformat()} UTC")

    try:
        await _sync_guild_snapshot(db, guild_name)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Guild sync failed: {str(exc)}") from exc

    rows, total = _latest_snapshot_page(db, guild_name, skip=skip, limit=limit, search=search, sort=sort)
    identities = _member_identity_map(db, guild_name)
    can_view_private_identity = is_global_admin(current_user) or can_manage_guild_members(current_user, guild_name, db)
    members = [_snapshot_response(row, identities, current_user=current_user, can_view_private_identity=can_view_private_identity) for row in rows]
    return GuildMemberSnapshotPayload(guild_name=guild_name, source="live", members=members, total=total, skip=skip, limit=limit)
