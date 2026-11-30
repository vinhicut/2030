# -*- coding: utf-8 -*-
"""
Dịch vụ Nhật ký Kiểm toán Quản trị (Admin Audit Logs) & Giám sát Sức khỏe 10 CSDL SQLite.
"""

import datetime
import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

from core.config import (
    DATABASES_DIR,
    DB_AI_READINGS_PATH,
    DB_ARTICLES_PATH,
    DB_AUTH_STAFF_PATH,
    DB_BILLING_PATH,
    DB_BUDDHISM_PATH,
    DB_CHARTS_PATH,
    DB_COMMUNITY_PATH,
    DB_COURSES_PATH,
    DB_CSKH_CHAT_PATH,
    DB_CUSTOMERS_PII_PATH,
    PROJECT_ROOT,
)
from core.db_manager import DatabaseManager

_db_manager = DatabaseManager()


def _now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def log_admin_action(
    actor: Optional[Dict[str, Any]],
    action: str,
    target_type: str,
    target_id: Any = None,
    summary: str = "",
    before_data: Any = None,
    after_data: Any = None,
    ip_address: str = "",
) -> None:
    """Ghi nhận vết thao tác của quản trị viên vào auth_staff.db -> admin_audit_logs."""
    actor = actor or {}
    actor_id = actor.get("id")
    actor_email = str(actor.get("email") or "system").strip().lower()[:180]
    actor_name = str(actor.get("name") or actor_email).strip()[:120]
    now = _now_iso()

    def _safe_json(val: Any) -> Optional[str]:
        if val is None:
            return None
        try:
            raw = json.dumps(val, ensure_ascii=False, default=str)
            return raw[:8000]
        except Exception:
            return None

    conn = _db_manager.get_auth_staff_connection()
    try:
        with conn:
            conn.execute(
                """
                INSERT INTO admin_audit_logs
                    (actor_id, actor_email, actor_name, action, target_type, target_id,
                     summary, before_json, after_json, ip_address, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    int(actor_id) if isinstance(actor_id, int) or (isinstance(actor_id, str) and actor_id.isdigit()) else None,
                    actor_email,
                    actor_name,
                    str(action)[:80],
                    str(target_type)[:64],
                    str(target_id)[:80] if target_id is not None else None,
                    str(summary)[:500],
                    _safe_json(before_data),
                    _safe_json(after_data),
                    str(ip_address or "")[:64],
                    now,
                ),
            )
    except Exception:
        pass
    finally:
        conn.close()


def list_admin_audit_logs(
    limit: int = 50,
    offset: int = 0,
    action: str = "",
    target_type: str = "",
) -> Dict[str, Any]:
    """Trả về danh sách nhật ký kiểm toán có phân trang."""
    safe_limit = min(max(int(limit), 1), 200)
    safe_offset = max(int(offset), 0)
    where = ["1=1"]
    params: List[Any] = []
    if action:
        where.append("action = ?")
        params.append(action.strip())
    if target_type:
        where.append("target_type = ?")
        params.append(target_type.strip())
    where_sql = " AND ".join(where)

    conn = _db_manager.get_auth_staff_connection()
    try:
        total = int(conn.execute(f"SELECT COUNT(*) FROM admin_audit_logs WHERE {where_sql}", tuple(params)).fetchone()[0])
        rows = conn.execute(
            f"""
            SELECT id, actor_id, actor_email, actor_name, action, target_type, target_id,
                   summary, ip_address, created_at
            FROM admin_audit_logs
            WHERE {where_sql}
            ORDER BY id DESC
            LIMIT ? OFFSET ?
            """,
            (*params, safe_limit, safe_offset),
        ).fetchall()
        return {"items": [dict(r) for r in rows], "total": total}
    finally:
        conn.close()


def get_system_health_audit() -> Dict[str, Any]:
    """Kiểm tra trực tiếp tình trạng 10 CSDL SQLite, kích thước WAL, kho ảnh storage/ và bản sao lưu gần nhất."""
    db_specs = [
        ("auth_staff", "Quản trị & Audit", DB_AUTH_STAFF_PATH),
        ("customers_pii", "Khách hàng & PII", DB_CUSTOMERS_PII_PATH),
        ("cskh_chat", "Hội thoại CSKH", DB_CSKH_CHAT_PATH),
        ("billing", "Đơn hàng & SePay", DB_BILLING_PATH),
        ("charts", "Lá số & Nhật ký", DB_CHARTS_PATH),
        ("ai_readings", "Bài luận giải AI", DB_AI_READINGS_PATH),
        ("articles_academic", "Học thuật & Kỳ Môn", DB_ARTICLES_PATH),
        ("buddhism", "Phật Pháp Ứng Dụng", DB_BUDDHISM_PATH),
        ("courses", "Khóa học", DB_COURSES_PATH),
        ("community_forum", "Diễn đàn & Vật phẩm", DB_COMMUNITY_PATH),
    ]

    databases: List[Dict[str, Any]] = []
    total_db_bytes = 0
    all_healthy = True

    for key, label, path in db_specs:
        exists = os.path.isfile(path)
        size_bytes = os.path.getsize(path) if exists else 0
        wal_path = f"{path}-wal"
        wal_bytes = os.path.getsize(wal_path) if os.path.isfile(wal_path) else 0
        total_db_bytes += size_bytes + wal_bytes
        integrity = "missing"
        if exists:
            conn = None
            try:
                conn = sqlite3.connect(path, timeout=5.0)
                row = conn.execute("PRAGMA quick_check;").fetchone()
                integrity = str(row[0]) if row else "unknown"
            except Exception as err:
                integrity = f"error: {err}"
            finally:
                if conn:
                    conn.close()
        if integrity.lower() != "ok":
            all_healthy = False
        databases.append({
            "key": key,
            "label": label,
            "filename": os.path.basename(path),
            "exists": exists,
            "size_kb": round(size_bytes / 1024.0, 1),
            "wal_kb": round(wal_bytes / 1024.0, 1),
            "integrity": integrity,
        })

    # Kiểm tra thư mục storage/
    storage_dir = Path(DATABASES_DIR).parent / "storage"
    media_files = 0
    media_bytes = 0
    if storage_dir.exists():
        for p in storage_dir.rglob("*"):
            if p.is_file():
                media_files += 1
                media_bytes += p.stat().st_size

    # Kiểm tra bản sao lưu gần nhất
    backup_dir = Path(PROJECT_ROOT) / "backend" / "backups"
    latest_backup = None
    if backup_dir.exists():
        archives = sorted(backup_dir.glob("tuvi_sqlite_backup_*.tar.gz"), key=lambda x: x.stat().st_mtime, reverse=True)
        if archives:
            latest = archives[0]
            latest_backup = {
                "filename": latest.name,
                "size_kb": round(latest.stat().st_size / 1024.0, 1),
                "created_at": datetime.datetime.fromtimestamp(latest.stat().st_mtime, tz=datetime.timezone.utc).isoformat(),
                "total_archives": len(archives),
            }

    return {
        "healthy": all_healthy,
        "checked_at": _now_iso(),
        "total_db_mb": round(total_db_bytes / (1024.0 * 1024.0), 2),
        "databases": databases,
        "storage": {
            "file_count": media_files,
            "total_mb": round(media_bytes / (1024.0 * 1024.0), 2),
        },
        "latest_backup": latest_backup,
    }
