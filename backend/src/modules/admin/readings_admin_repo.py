# -*- coding: utf-8 -*-
"""
Repository Quản lý Bài Luận Giải Lá Số của Khách Hàng (Admin Workspace).
- Gắn kết trực tiếp với user_charts / customer_chart_logs và hồ sơ khách hàng.
- Hỗ trợ chỉnh sửa tức thì (không có quy trình duyệt thủ công theo quyết định của chủ dự án).
- Hỗ trợ kiểm soát đồng thời lạc quan (OCC via version) và lưu lịch sử phiên bản (reading_revisions).
"""

import datetime
import json
from typing import Any, Dict, List, Optional

from core.config import DATABASE_MODE
from core.db import get_connection
from core.db_manager import DatabaseManager

_db_manager = DatabaseManager()


class VersionConflictError(Exception):
    """Phát sinh khi hai quản trị viên cùng chỉnh sửa một bản ghi và version đã thay đổi."""

    def __init__(self, current_version: int, current_data: Dict[str, Any]):
        super().__init__("Nội dung đã được cập nhật bởi phiên làm việc khác. Vui lòng tải lại phiên bản mới nhất trước khi lưu.")
        self.current_version = current_version
        self.current_data = current_data


def _now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def _is_modular() -> bool:
    return DATABASE_MODE == "modular"


def _word_count(text: str) -> int:
    return len(str(text or "").split())


def list_admin_readings(limit: int = 50, offset: int = 0, search: str = "") -> Dict[str, Any]:
    """Liệt kê danh sách bài luận giải kèm thông tin lá số và khách hàng tương ứng."""
    safe_limit = min(max(int(limit), 1), 200)
    safe_offset = max(int(offset), 0)
    clean_search = str(search or "").strip()

    if _is_modular():
        conn = _db_manager.get_unified_connection(["charts", "ai"])
        try:
            where = ["r.deleted_at IS NULL"]
            params: List[Any] = []
            if clean_search:
                q = f"%{clean_search}%"
                where.append("(r.chart_code LIKE ? OR COALESCE(u.name, '') LIKE ? OR COALESCE(u.email, '') LIKE ? OR COALESCE(c.ho_ten, '') LIKE ?)")
                params.extend([q, q, q, q])
            where_sql = " AND ".join(where)

            total = int(
                conn.execute(
                    f"""
                    SELECT COUNT(*)
                    FROM ai.chart_readings r
                    LEFT JOIN users u ON u.id = r.user_id
                    LEFT JOIN charts.user_charts c
                      ON (r.chart_id IS NOT NULL AND c.id = r.chart_id)
                      OR (r.chart_id IS NULL AND c.user_id = r.user_id AND c.chart_code = r.chart_code)
                    WHERE {where_sql}
                    """,
                    tuple(params),
                ).fetchone()[0]
            )

            rows = conn.execute(
                f"""
                SELECT r.id, r.chart_id, r.chart_log_id, r.chart_code, r.user_id,
                       r.model_name, r.thinking_level, r.version,
                       COALESCE(r.teacher_notes, '') AS teacher_notes,
                       LENGTH(r.reading_markdown) AS content_chars,
                       SUBSTR(r.reading_markdown, 1, 240) AS excerpt,
                       r.created_at, r.updated_at,
                       u.name AS customer_name, u.email AS customer_email,
                       c.id AS linked_chart_id, c.ho_ten AS chart_ho_ten, c.gioi_tinh,
                       c.ngay_sinh, c.thang_sinh, c.nam_sinh, c.gio_sinh, c.phut_sinh, c.loai_lich,
                       c.thang_nhuan, c.nam_xem_han
                FROM ai.chart_readings r
                LEFT JOIN users u ON u.id = r.user_id
                LEFT JOIN charts.user_charts c
                  ON (r.chart_id IS NOT NULL AND c.id = r.chart_id)
                  OR (r.chart_id IS NULL AND c.user_id = r.user_id AND c.chart_code = r.chart_code)
                WHERE {where_sql}
                ORDER BY r.updated_at DESC, r.id DESC
                LIMIT ? OFFSET ?
                """,
                (*params, safe_limit, safe_offset),
            ).fetchall()
            return {"items": [dict(row) for row in rows], "total": total}
        finally:
            conn.close()

    return {"items": [], "total": 0}


def get_admin_reading_detail(reading_id: int) -> Optional[Dict[str, Any]]:
    """Lấy toàn văn bài luận giải, ghi chú của Thầy, lá số gắn kèm và lịch sử hỏi đáp AI Q&A."""
    if not _is_modular():
        return None
    conn = _db_manager.get_unified_connection(["charts", "ai"])
    try:
        row = conn.execute(
            """
            SELECT r.id, r.chart_id, r.chart_log_id, r.chart_code, r.user_id,
                   r.reading_markdown, COALESCE(r.teacher_notes, '') AS teacher_notes,
                   r.model_name, r.thinking_level, COALESCE(r.version, 1) AS version,
                   r.created_at, r.updated_at,
                   u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
            FROM ai.chart_readings r
            LEFT JOIN users u ON u.id = r.user_id
            WHERE r.id = ? AND r.deleted_at IS NULL
            LIMIT 1
            """,
            (int(reading_id),),
        ).fetchone()
        if not row:
            return None
        data = dict(row)
        data["word_count"] = _word_count(data.get("reading_markdown", ""))

        # Nạp thông tin lá số gắn kèm
        chart_row = None
        if data.get("chart_id"):
            chart_row = conn.execute("SELECT * FROM charts.user_charts WHERE id = ? LIMIT 1", (data["chart_id"],)).fetchone()
        if not chart_row and data.get("user_id") and data.get("chart_code"):
            chart_row = conn.execute(
                "SELECT * FROM charts.user_charts WHERE user_id = ? AND chart_code = ? ORDER BY updated_at DESC LIMIT 1",
                (data["user_id"], data["chart_code"]),
            ).fetchone()
        if chart_row:
            chart_dict = dict(chart_row)
            for col in ("input_data", "chart_data"):
                if isinstance(chart_dict.get(col), str):
                    try:
                        chart_dict[col] = json.loads(chart_dict[col])
                    except Exception:
                        pass
            data["chart"] = chart_dict
        else:
            data["chart"] = None

        # Nạp các phiên hỏi đáp Q&A liên quan
        qa_rows = conn.execute(
            """
            SELECT id, session_id, total_tokens, messages, updated_at
            FROM ai.ai_qa_sessions
            WHERE user_id = ? AND chart_code = ?
            ORDER BY updated_at DESC LIMIT 5
            """,
            (int(data.get("user_id") or 0), data.get("chart_code") or ""),
        ).fetchall()
        qa_list = []
        for qr in qa_rows:
            qd = dict(qr)
            try:
                qd["messages"] = json.loads(qd.get("messages") or "[]")
            except Exception:
                qd["messages"] = []
            qa_list.append(qd)
        data["qa_sessions"] = qa_list

        # Nạp số lượng phiên bản lịch sử
        rev_count = conn.execute(
            "SELECT COUNT(*) FROM ai.reading_revisions WHERE reading_id = ?",
            (int(reading_id),),
        ).fetchone()[0]
        data["revision_count"] = int(rev_count or 0)
        return data
    finally:
        conn.close()


def create_or_link_admin_reading(payload: Dict[str, Any], editor: Dict[str, Any]) -> Dict[str, Any]:
    """Tạo bài luận giải mới gắn trực tiếp với một lá số (`chart_id` hoặc `chart_code`) và khách hàng."""
    reading_markdown = str(payload.get("reading_markdown") or "").strip()
    teacher_notes = str(payload.get("teacher_notes") or "").strip()[:8000]
    if not reading_markdown:
        raise ValueError("Nội dung bài luận giải không được để trống.")

    chart_id = payload.get("chart_id")
    chart_log_id = payload.get("chart_log_id")
    user_id = int(payload.get("user_id") or 0)
    chart_code = str(payload.get("chart_code") or "").strip()
    model_name = str(payload.get("model_name") or "biên-tập-thủ-công").strip()[:80]

    # Nếu có chart_id mà thiếu user_id/chart_code thì tự tra cứu từ charts.db
    if chart_id and (not user_id or not chart_code):
        charts_conn = _db_manager.get_charts_connection()
        try:
            c_row = charts_conn.execute("SELECT user_id, chart_code FROM user_charts WHERE id = ? LIMIT 1", (int(chart_id),)).fetchone()
            if c_row:
                user_id = user_id or int(c_row["user_id"])
                chart_code = chart_code or str(c_row["chart_code"])
        finally:
            charts_conn.close()

    if not chart_code:
        raise ValueError("Cần chỉ định mã lá số (chart_code) hoặc chọn lá số gắn kết.")

    now = _now_iso()
    ai_conn = _db_manager.get_ai_readings_connection()
    try:
        with ai_conn:
            cur = ai_conn.cursor()
            existing = None
            if chart_id:
                existing = cur.execute("SELECT id, version FROM chart_readings WHERE chart_id = ? AND deleted_at IS NULL LIMIT 1", (int(chart_id),)).fetchone()
            if not existing:
                existing = cur.execute(
                    "SELECT id, version FROM chart_readings WHERE user_id = ? AND chart_code = ? AND deleted_at IS NULL LIMIT 1",
                    (user_id, chart_code),
                ).fetchone()

            if existing:
                rid = int(existing["id"])
                next_ver = int(existing["version"] or 1) + 1
                cur.execute(
                    """
                    UPDATE chart_readings
                    SET chart_id = COALESCE(?, chart_id),
                        chart_log_id = COALESCE(?, chart_log_id),
                        reading_markdown = ?, teacher_notes = ?, version = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        int(chart_id) if chart_id else None,
                        int(chart_log_id) if chart_log_id else None,
                        reading_markdown,
                        teacher_notes,
                        next_ver,
                        now,
                        rid,
                    ),
                )
            else:
                next_ver = 1
                cur.execute(
                    """
                    INSERT INTO chart_readings
                        (chart_id, chart_log_id, chart_code, user_id, reading_markdown, teacher_notes,
                         model_name, version, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (
                        int(chart_id) if chart_id else None,
                        int(chart_log_id) if chart_log_id else None,
                        chart_code,
                        user_id,
                        reading_markdown,
                        teacher_notes,
                        model_name,
                        now,
                        now,
                    ),
                )
                rid = int(cur.lastrowid)

            cur.execute(
                """
                INSERT INTO reading_revisions
                    (reading_id, chart_id, chart_code, user_id, version, reading_markdown,
                     teacher_notes, editor_email, editor_name, change_note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rid,
                    int(chart_id) if chart_id else None,
                    chart_code,
                    user_id,
                    next_ver,
                    reading_markdown,
                    teacher_notes,
                    str(editor.get("email") or ""),
                    str(editor.get("name") or ""),
                    str(payload.get("change_note") or "Tạo mới / gắn kết bài luận giải")[:240],
                    now,
                ),
            )
    finally:
        ai_conn.close()

    return get_admin_reading_detail(rid) or {"id": rid}


def update_admin_reading(reading_id: int, payload: Dict[str, Any], editor: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Cập nhật bài luận giải kèm kiểm tra OCC (`expected_version`) và tự động lưu bản chụp phiên bản."""
    reading_markdown = str(payload.get("reading_markdown") or "").strip()
    teacher_notes = str(payload.get("teacher_notes") or "").strip()[:8000]
    change_note = str(payload.get("change_note") or "Hiệu đính nội dung luận giải").strip()[:240]
    expected_version = payload.get("expected_version")

    if not reading_markdown:
        raise ValueError("Nội dung bài luận giải không được để trống.")

    now = _now_iso()
    ai_conn = _db_manager.get_ai_readings_connection()
    try:
        with ai_conn:
            cur = ai_conn.cursor()
            current = cur.execute(
                "SELECT * FROM chart_readings WHERE id = ? AND deleted_at IS NULL LIMIT 1",
                (int(reading_id),),
            ).fetchone()
            if not current:
                return None

            current_ver = int(current["version"] or 1)
            if expected_version is not None and int(expected_version) != current_ver:
                raise VersionConflictError(current_ver, dict(current))

            next_ver = current_ver + 1
            cur.execute(
                """
                UPDATE chart_readings
                SET reading_markdown = ?, teacher_notes = ?, version = ?, updated_at = ?
                WHERE id = ?
                """,
                (reading_markdown, teacher_notes, next_ver, now, int(reading_id)),
            )
            cur.execute(
                """
                INSERT INTO reading_revisions
                    (reading_id, chart_id, chart_code, user_id, version, reading_markdown,
                     teacher_notes, editor_email, editor_name, change_note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    int(reading_id),
                    current["chart_id"],
                    current["chart_code"],
                    current["user_id"],
                    next_ver,
                    reading_markdown,
                    teacher_notes,
                    str(editor.get("email") or ""),
                    str(editor.get("name") or ""),
                    change_note,
                    now,
                ),
            )
    finally:
        ai_conn.close()

    return get_admin_reading_detail(int(reading_id))


def list_reading_revisions(reading_id: int) -> List[Dict[str, Any]]:
    """Trả về lịch sử các phiên bản chỉnh sửa của bài luận giải để đối chiếu hoặc khôi phục."""
    ai_conn = _db_manager.get_ai_readings_connection()
    try:
        rows = ai_conn.execute(
            """
            SELECT id, reading_id, version, editor_email, editor_name, change_note,
                   LENGTH(reading_markdown) AS content_chars, teacher_notes, reading_markdown, created_at
            FROM reading_revisions
            WHERE reading_id = ?
            ORDER BY version DESC, id DESC
            LIMIT 30
            """,
            (int(reading_id),),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        ai_conn.close()


def soft_delete_admin_reading(reading_id: int) -> bool:
    """Xóa mềm bài luận giải (đặt deleted_at để tránh mất dữ liệu không thể khôi phục)."""
    now = _now_iso()
    ai_conn = _db_manager.get_ai_readings_connection()
    try:
        with ai_conn:
            cur = ai_conn.execute(
                "UPDATE chart_readings SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL",
                (now, now, int(reading_id)),
            )
            return cur.rowcount > 0
    finally:
        ai_conn.close()
