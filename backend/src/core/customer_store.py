# -*- coding: utf-8 -*-
"""
Unified SQLite & file storage layer for customer accounts, chart logs, and chat messages
(consolidated from legacy backend-node service into Flask backend).
Supports Dual-Mode: Modular databases (customers_pii.db, charts.db, cskh_chat.db) or Monolithic (tuvi.db).
"""

import base64
import datetime
import io
import json
import os
import uuid
from typing import Any, Dict, List, Optional
from PIL import Image

from core.config import CHART_IMAGE_DIR, DATABASE_MODE
from core.db import get_connection
from core.db_manager import DatabaseManager

MAX_IMAGE_BYTES = 5 * 1024 * 1024

_db_manager = DatabaseManager()


def _is_modular() -> bool:
    return DATABASE_MODE == "modular"


def _get_customers_conn():
    return _db_manager.get_customers_pii_connection() if _is_modular() else get_connection()


def _get_charts_conn():
    return _db_manager.get_charts_connection() if _is_modular() else get_connection()


def _get_chat_conn():
    return _db_manager.get_cskh_chat_connection() if _is_modular() else get_connection()


def _now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def _parse_json_column(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    try:
        return json.loads(value)
    except Exception:
        return value


# ----------------- Customer Accounts -----------------


def upsert_customer_account(user: Dict[str, Any], login_increment: int = 0) -> int:
    """Insert or update a Google-authenticated account in customer_accounts and return its ID."""
    email = str(user.get("email") or "").strip().lower()
    raw_uid = user.get("id")
    linked_user_id = int(raw_uid) if isinstance(raw_uid, int) or (isinstance(raw_uid, str) and raw_uid.isdigit()) else None
    google_sub = str(user.get("google_id") or user.get("google_sub") or email or f"user:{user.get('id', '0')}")
    display_name = str(user.get("name") or user.get("display_name") or email or "Người dùng").strip()[:120]
    avatar_url = user.get("avatar") or user.get("avatar_url")
    raw_role = str(user.get("role") or "user")
    normalized_role = "manager" if (raw_role in ("manager", "admin") or user.get("account_type") == "admin") else "user"
    now = _now_iso()

    conn = _get_customers_conn()
    try:
        with conn:
            cur = conn.cursor()
            if linked_user_id is None and email:
                u_row = cur.execute("SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1", (email,)).fetchone()
                if u_row:
                    linked_user_id = int(u_row["id"])
            cur.execute(
                "SELECT id, role, user_id FROM customer_accounts WHERE google_sub = ? OR lower(email) = lower(?) LIMIT 1",
                (google_sub, email),
            )
            existing = cur.fetchone()
            if existing:
                final_role = "manager" if existing["role"] == "manager" else normalized_role
                final_uid = linked_user_id or existing["user_id"]
                if login_increment > 0:
                    cur.execute(
                        """
                        UPDATE customer_accounts
                        SET google_sub = ?, email = ?, display_name = ?, avatar_url = ?, role = ?, user_id = ?,
                            login_count = login_count + ?, last_login_at = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (google_sub, email, display_name, avatar_url, final_role, final_uid, login_increment, now, now, existing["id"]),
                    )
                else:
                    cur.execute(
                        """
                        UPDATE customer_accounts
                        SET google_sub = ?, email = ?, display_name = ?, avatar_url = ?, role = ?, user_id = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (google_sub, email, display_name, avatar_url, final_role, final_uid, now, existing["id"]),
                    )
                return int(existing["id"])

            cur.execute(
                """
                INSERT INTO customer_accounts
                    (google_sub, email, display_name, avatar_url, role, user_id, login_count, first_login_at, last_login_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
                """,
                (google_sub, email, display_name, avatar_url, normalized_role, linked_user_id, now, now, now, now),
            )
            return int(cur.lastrowid)
    finally:
        conn.close()


def list_customer_accounts(limit: int = 100) -> List[Dict[str, Any]]:
    """Return Google-authenticated customer accounts (excluding managers)."""
    safe_limit = min(max(int(limit), 1), 200)
    conn = _get_customers_conn()
    try:
        rows = conn.execute(
            """
            SELECT id, email, display_name, avatar_url, role, login_count, first_login_at, last_login_at
            FROM customer_accounts
            WHERE role = 'user'
            ORDER BY last_login_at DESC, id DESC
            LIMIT ?
            """,
            (safe_limit,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def delete_customer_account(account_id: int) -> bool:
    """Delete a customer account (role='user'), cascade chat messages, and detach chart logs."""
    if _is_modular():
        charts_conn = _db_manager.get_charts_connection()
        chat_conn = _db_manager.get_cskh_chat_connection()
        cust_conn = _db_manager.get_customers_pii_connection()
        try:
            with charts_conn:
                charts_conn.execute("UPDATE customer_chart_logs SET customer_id = NULL WHERE customer_id = ?", (account_id,))
        finally:
            charts_conn.close()

        try:
            with chat_conn:
                chat_conn.execute("DELETE FROM customer_chat_messages WHERE customer_id = ?", (account_id,))
        finally:
            chat_conn.close()

        try:
            with cust_conn:
                cur = cust_conn.cursor()
                cur.execute("DELETE FROM customer_accounts WHERE id = ? AND role = 'user'", (account_id,))
                return cur.rowcount > 0
        finally:
            cust_conn.close()

    conn = get_connection()
    try:
        with conn:
            cur = conn.cursor()
            cur.execute("UPDATE customer_chart_logs SET customer_id = NULL WHERE customer_id = ?", (account_id,))
            cur.execute("DELETE FROM customer_chat_messages WHERE customer_id = ?", (account_id,))
            cur.execute("DELETE FROM customer_accounts WHERE id = ? AND role = 'user'", (account_id,))
            return cur.rowcount > 0
    finally:
        conn.close()


# ----------------- Customer Chart Logs -----------------


def save_customer_chart_log(
    input_data: Dict[str, Any],
    chart_code: Optional[str],
    encoded_image: str,
    user: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Validate base64 JPEG image, write to disk, and insert into customer_chart_logs."""
    if not isinstance(encoded_image, str) or not encoded_image.startswith("data:image/jpeg;base64,"):
        raise ValueError("Chưa chụp được ảnh lá số. Vui lòng bấm lập lá số lại.")

    try:
        image_bytes = base64.b64decode(encoded_image[len("data:image/jpeg;base64,"):], validate=True)
    except Exception:
        raise ValueError("Ảnh lá số không hợp lệ.")

    if not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
        raise OverflowError("Ảnh lá số không hợp lệ hoặc vượt quá 5 MB.")

    # Kiểm tra Magic Bytes JPEG (\xFF\xD8\xFF) và cấu trúc ảnh thực tế qua Pillow
    if not image_bytes.startswith(b"\xff\xd8\xff"):
        raise ValueError("Chữ ký tệp ảnh JPEG không hợp lệ.")
    try:
        img = Image.open(io.BytesIO(image_bytes))
        img.verify()
        if (img.format or "").upper() != "JPEG":
            raise ValueError("Định dạng ảnh thực tế không phải JPEG.")
    except ValueError:
        raise
    except Exception:
        raise ValueError("Tệp ảnh lá số bị hỏng hoặc giả mạo định dạng.")

    safe_code = str(chart_code or f"TV-{uuid.uuid4().hex[:8]}").strip()[:40]
    customer_id = upsert_customer_account(user, login_increment=0) if user else None
    raw_uid = user.get("id") if user else None
    linked_user_id = int(raw_uid) if isinstance(raw_uid, int) or (isinstance(raw_uid, str) and raw_uid.isdigit()) else None
    verified_name = str((user.get("name") if user else None) or input_data.get("name") or "Khách vãng lai").strip()[:120]
    verified_email = str((user.get("email") if user else None) or "").strip()

    filename = f"{uuid.uuid4()}.jpg"
    file_path = os.path.join(CHART_IMAGE_DIR, filename)
    with open(file_path, "wb") as f:
        f.write(image_bytes)

    now = _now_iso()
    conn = _get_charts_conn()
    try:
        with conn:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO customer_chart_logs
                    (customer_id, user_id, customer_name, customer_email, chart_code, birth_input, image_path, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (customer_id, linked_user_id, verified_name, verified_email, safe_code, json.dumps(input_data, ensure_ascii=False), filename, now),
            )
            return {"id": int(cur.lastrowid), "chart_code": safe_code}
    except Exception:
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass
        raise
    finally:
        conn.close()


def list_customer_chart_logs(limit: int = 50, offset: int = 0, search: str = "") -> List[Dict[str, Any]]:
    """Return paginated customer chart logs with parsed input_data for admin view."""
    safe_limit = min(max(int(limit), 1), 200)
    safe_offset = max(int(offset), 0)
    clean_search = str(search or "").strip()
    conn = _get_charts_conn()
    try:
        if clean_search:
            q = f"%{clean_search}%"
            rows = conn.execute(
                """
                SELECT id, customer_id, user_id, customer_name, customer_email, chart_code, birth_input, image_path, created_at
                FROM customer_chart_logs
                WHERE deleted_at IS NULL
                  AND (customer_name LIKE ? OR customer_email LIKE ? OR chart_code LIKE ?)
                ORDER BY created_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (q, q, q, safe_limit, safe_offset),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, customer_id, user_id, customer_name, customer_email, chart_code, birth_input, image_path, created_at
                FROM customer_chart_logs
                WHERE deleted_at IS NULL
                ORDER BY created_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (safe_limit, safe_offset),
            ).fetchall()
        results = []
        for row in rows:
            item = dict(row)
            item["input_data"] = _parse_json_column(item.get("birth_input"))
            item["has_image"] = bool(item.get("image_path"))
            results.append(item)
        return results
    finally:
        conn.close()


def count_customer_chart_logs(search: str = "") -> int:
    """Count total active customer chart logs."""
    clean_search = str(search or "").strip()
    conn = _get_charts_conn()
    try:
        if clean_search:
            q = f"%{clean_search}%"
            row = conn.execute(
                """
                SELECT COUNT(*) FROM customer_chart_logs
                WHERE deleted_at IS NULL
                  AND (customer_name LIKE ? OR customer_email LIKE ? OR chart_code LIKE ?)
                """,
                (q, q, q),
            ).fetchone()
        else:
            row = conn.execute("SELECT COUNT(*) FROM customer_chart_logs WHERE deleted_at IS NULL").fetchone()
        return int(row[0]) if row else 0
    finally:
        conn.close()


def list_my_chart_logs(email: str) -> List[Dict[str, Any]]:
    """Return chart log summaries for a given user email."""
    clean_email = str(email or "").strip().lower()
    if not clean_email:
        return []
    conn = _get_charts_conn()
    try:
        rows = conn.execute(
            """
            SELECT id, customer_name AS ho_ten, chart_code, created_at
            FROM customer_chart_logs
            WHERE lower(customer_email) = lower(?)
            ORDER BY created_at DESC, id DESC
            LIMIT 200
            """,
            (clean_email,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def list_chart_logs_by_emails(emails: List[str]) -> List[Dict[str, Any]]:
    """Return chart log summaries matching a list of referred customer emails."""
    clean_emails = list(dict.fromkeys(
        str(e).strip().lower() for e in emails if str(e).strip() and len(str(e).strip()) <= 254
    ))[:500]
    if not clean_emails:
        return []
    placeholders = ", ".join("lower(?)" for _ in clean_emails)
    conn = _get_charts_conn()
    try:
        rows = conn.execute(
            f"""
            SELECT id, customer_name AS ho_ten, customer_email, chart_code, created_at
            FROM customer_chart_logs
            WHERE lower(customer_email) IN ({placeholders})
            ORDER BY created_at DESC, id DESC
            """,
            tuple(clean_emails),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_customer_chart_image_filename(chart_id: int) -> Optional[str]:
    """Return stored JPEG filename for a chart log ID, or None."""
    conn = _get_charts_conn()
    try:
        row = conn.execute(
            "SELECT image_path FROM customer_chart_logs WHERE id = ? LIMIT 1",
            (chart_id,),
        ).fetchone()
        if not row or not row["image_path"]:
            return None
        return os.path.basename(row["image_path"])
    finally:
        conn.close()


def delete_customer_chart_log(chart_id: int) -> bool:
    """Delete a customer chart log record and unlink its stored image file."""
    conn = _get_charts_conn()
    image_filename = None
    try:
        with conn:
            row = conn.execute(
                "SELECT image_path FROM customer_chart_logs WHERE id = ? LIMIT 1",
                (chart_id,),
            ).fetchone()
            if not row:
                return False
            image_filename = row["image_path"]
            conn.execute("DELETE FROM customer_chart_logs WHERE id = ?", (chart_id,))
    finally:
        conn.close()

    if image_filename:
        img_path = os.path.join(CHART_IMAGE_DIR, os.path.basename(image_filename))
        if os.path.exists(img_path):
            try:
                os.remove(img_path)
            except OSError:
                pass
    return True


# ----------------- Customer Chat -----------------


def get_customer_chat_messages(user: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Mark manager messages read and return up to 500 messages for current user."""
    customer_id = upsert_customer_account(user, login_increment=0)
    conn = _get_chat_conn()
    try:
        with conn:
            conn.execute(
                "UPDATE customer_chat_messages SET read_by_customer = 1 WHERE customer_id = ? AND sender_role = 'manager'",
                (customer_id,),
            )
            rows = conn.execute(
                """
                SELECT id, sender_role, sender_name, message, created_at
                FROM customer_chat_messages
                WHERE customer_id = ?
                ORDER BY id ASC
                LIMIT 500
                """,
                (customer_id,),
            ).fetchall()
            return [dict(r) for r in rows]
    finally:
        conn.close()


def post_customer_chat_message(user: Dict[str, Any], message: str) -> Dict[str, Any]:
    """Save a new message from customer and return the created record."""
    customer_id = upsert_customer_account(user, login_increment=0)
    sender_name = str(user.get("name") or user.get("email") or "Khách hàng").strip()[:120]
    now = _now_iso()
    conn = _get_chat_conn()
    try:
        with conn:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO customer_chat_messages
                    (customer_id, sender_role, sender_name, message, read_by_customer, read_by_manager, created_at)
                VALUES (?, 'customer', ?, ?, 0, 0, ?)
                """,
                (customer_id, sender_name, message, now),
            )
            row = conn.execute(
                "SELECT id, sender_role, sender_name, message, created_at FROM customer_chat_messages WHERE id = ?",
                (cur.lastrowid,),
            ).fetchone()
            return dict(row)
    finally:
        conn.close()


def list_admin_chat_conversations(limit: int = 100, offset: int = 0) -> List[Dict[str, Any]]:
    """List customer chat threads with latest message and unread counter for admin panel (paginated)."""
    safe_limit = min(max(int(limit), 1), 200)
    safe_offset = max(int(offset), 0)
    if _is_modular():
        # customers_pii.db là cơ sở, ATTACH cskh_chat.db AS chat
        conn = _db_manager.get_unified_connection(["chat"])
        try:
            rows = conn.execute(
                """
                SELECT a.id AS customer_id,
                       a.display_name,
                       a.email,
                       a.avatar_url,
                       latest.message AS last_message,
                       latest.created_at AS last_message_at,
                       SUM(CASE WHEN m.sender_role = 'customer' AND m.read_by_manager = 0 THEN 1 ELSE 0 END) AS unread_count
                FROM chat.customer_chat_messages m
                JOIN customer_accounts a ON a.id = m.customer_id
                JOIN chat.customer_chat_messages latest ON latest.id = (
                    SELECT MAX(last.id) FROM chat.customer_chat_messages last WHERE last.customer_id = a.id
                )
                GROUP BY a.id, a.display_name, a.email, a.avatar_url, latest.message, latest.created_at
                ORDER BY latest.created_at DESC
                LIMIT ? OFFSET ?
                """,
                (safe_limit, safe_offset),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()

    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT a.id AS customer_id,
                   a.display_name,
                   a.email,
                   a.avatar_url,
                   latest.message AS last_message,
                   latest.created_at AS last_message_at,
                   SUM(CASE WHEN m.sender_role = 'customer' AND m.read_by_manager = 0 THEN 1 ELSE 0 END) AS unread_count
            FROM customer_chat_messages m
            JOIN customer_accounts a ON a.id = m.customer_id
            JOIN customer_chat_messages latest ON latest.id = (
                SELECT MAX(last.id) FROM customer_chat_messages last WHERE last.customer_id = a.id
            )
            GROUP BY a.id, a.display_name, a.email, a.avatar_url, latest.message, latest.created_at
            ORDER BY latest.created_at DESC
            LIMIT ? OFFSET ?
            """,
            (safe_limit, safe_offset),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_admin_chat_messages(customer_id: int) -> List[Dict[str, Any]]:
    """Mark customer messages read by manager and return conversation history."""
    conn = _get_chat_conn()
    try:
        with conn:
            conn.execute(
                "UPDATE customer_chat_messages SET read_by_manager = 1 WHERE customer_id = ? AND sender_role = 'customer'",
                (customer_id,),
            )
            rows = conn.execute(
                """
                SELECT id, sender_role, sender_name, message, created_at
                FROM customer_chat_messages
                WHERE customer_id = ?
                ORDER BY id ASC
                LIMIT 500
                """,
                (customer_id,),
            ).fetchall()
            return [dict(r) for r in rows]
    finally:
        conn.close()


def post_admin_chat_message(customer_id: int, manager_name: str, message: str) -> Dict[str, Any]:
    """Save a manager reply to a customer's chat thread."""
    sender_name = str(manager_name or "Quản trị viên").strip()[:120]
    now = _now_iso()
    conn = _get_chat_conn()
    try:
        with conn:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO customer_chat_messages
                    (customer_id, sender_role, sender_name, message, read_by_customer, read_by_manager, created_at)
                VALUES (?, 'manager', ?, ?, 0, 1, ?)
                """,
                (customer_id, sender_name, message, now),
            )
            row = conn.execute(
                "SELECT id, sender_role, sender_name, message, created_at FROM customer_chat_messages WHERE id = ?",
                (cur.lastrowid,),
            ).fetchone()
            return dict(row)
    finally:
        conn.close()


def get_admin_chat_customer_context(customer_id: int) -> Optional[Dict[str, Any]]:
    """Trả về hồ sơ tóm tắt, lá số gần nhất, trạng thái bài luận và đơn hàng cho cột ngữ cảnh Inbox 3 cột."""
    cust_conn = _get_customers_conn()
    try:
        ca = cust_conn.execute(
            "SELECT id, user_id, email, display_name, avatar_url, login_count, first_login_at, last_login_at FROM customer_accounts WHERE id = ? LIMIT 1",
            (customer_id,),
        ).fetchone()
        if not ca:
            return None
        ca_dict = dict(ca)
        email = str(ca_dict.get("email") or "").strip().lower()
        user_row = None
        if ca_dict.get("user_id"):
            user_row = cust_conn.execute(
                "SELECT id, name, email, phone, account_type, customer_segment, tags_json, admin_notes, ai_credits, created_at, last_login_at FROM users WHERE id = ? LIMIT 1",
                (ca_dict["user_id"],),
            ).fetchone()
        if not user_row and email:
            user_row = cust_conn.execute(
                "SELECT id, name, email, phone, account_type, customer_segment, tags_json, admin_notes, ai_credits, created_at, last_login_at FROM users WHERE lower(email) = lower(?) LIMIT 1",
                (email,),
            ).fetchone()
        user_dict = dict(user_row) if user_row else None
        if user_dict:
            user_dict["tags"] = _parse_json_column(user_dict.get("tags_json") or "[]")
            if not isinstance(user_dict["tags"], list):
                user_dict["tags"] = []
    finally:
        cust_conn.close()

    uid = user_dict["id"] if user_dict else ca_dict.get("user_id")
    charts: List[Dict[str, Any]] = []
    chart_logs: List[Dict[str, Any]] = []
    readings_map: Dict[str, Dict[str, Any]] = {}
    orders: List[Dict[str, Any]] = []

    charts_conn = _get_charts_conn()
    try:
        if uid:
            c_rows = charts_conn.execute(
                """
                SELECT id, chart_code, ho_ten, gioi_tinh, ngay_sinh, thang_sinh, nam_sinh,
                       gio_sinh, phut_sinh, loai_lich, nam_xem_han, updated_at
                FROM user_charts
                WHERE user_id = ? AND deleted_at IS NULL
                ORDER BY updated_at DESC LIMIT 8
                """,
                (uid,),
            ).fetchall()
            charts = [dict(r) for r in c_rows]

        log_rows = charts_conn.execute(
            """
            SELECT id, chart_code, customer_name, birth_input, image_path, created_at
            FROM customer_chart_logs
            WHERE deleted_at IS NULL AND (customer_id = ? OR (? != '' AND lower(customer_email) = lower(?)))
            ORDER BY created_at DESC LIMIT 8
            """,
            (customer_id, email, email),
        ).fetchall()
        for r in log_rows:
            d = dict(r)
            d["input_data"] = _parse_json_column(d.get("birth_input"))
            d["has_image"] = bool(d.get("image_path"))
            chart_logs.append(d)
    finally:
        charts_conn.close()

    if uid and charts:
        ai_conn = _db_manager.get_ai_readings_connection() if _is_modular() else get_connection()
        try:
            codes = [c["chart_code"] for c in charts if c.get("chart_code")]
            if codes:
                placeholders = ",".join("?" for _ in codes)
                r_rows = ai_conn.execute(
                    f"""
                    SELECT id, chart_id, chart_code, LENGTH(reading_markdown) AS content_length, updated_at, version
                    FROM chart_readings
                    WHERE user_id = ? AND deleted_at IS NULL AND chart_code IN ({placeholders})
                    """,
                    [int(uid), *codes],
                ).fetchall()
                for rr in r_rows:
                    readings_map[rr["chart_code"]] = dict(rr)
        finally:
            ai_conn.close()

        for c in charts:
            c["reading"] = readings_map.get(c["chart_code"])

    if uid and _is_modular():
        bill_conn = _db_manager.get_billing_connection()
        try:
            b_rows = bill_conn.execute(
                """
                SELECT order_code, amount, service_type, status, created_at, paid_at
                FROM billing_orders
                WHERE user_id = ? AND COALESCE(is_sandbox, 0) = 0
                ORDER BY created_at DESC LIMIT 6
                """,
                (str(uid),),
            ).fetchall()
            orders = [dict(r) for r in b_rows]
        except Exception:
            pass
        finally:
            bill_conn.close()

    return {
        "customer_account": ca_dict,
        "user": user_dict,
        "recent_charts": charts,
        "recent_chart_logs": chart_logs,
        "recent_orders": orders,
    }
