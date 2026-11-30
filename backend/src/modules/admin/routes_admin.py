import os
import sqlite3
from flask import Blueprint, request, jsonify, g, send_from_directory
from modules.auth.auth import permission_required
from core.config import CHART_IMAGE_DIR
from core.db import (
    admin_count_charts,
    admin_count_users,
    admin_create_user,
    admin_delete_user,
    admin_get_charts,
    admin_get_customer_360,
    admin_get_stats,
    admin_get_user_detail,
    admin_get_users,
    admin_update_customer_classification,
    admin_update_user,
    get_user_chart_by_id,
)
from core.customer_store import (
    count_customer_chart_logs,
    delete_customer_account,
    delete_customer_chart_log,
    get_customer_chart_image_filename,
    list_chart_logs_by_emails,
    list_customer_accounts,
    list_customer_chart_logs,
)
from modules.articles.repository import (
    create_admin_article,
    delete_admin_article,
    list_admin_articles,
    save_article_image,
    update_admin_article,
)
from modules.admin.audit_service import (
    get_system_health_audit,
    list_admin_audit_logs,
    log_admin_action,
)
from modules.admin.readings_admin_repo import (
    VersionConflictError,
    create_or_link_admin_reading,
    get_admin_reading_detail,
    list_admin_readings,
    list_reading_revisions,
    soft_delete_admin_reading,
    update_admin_reading,
)
from modules.admin.cms_specialized_repo import (
    CmsVersionConflictError,
    create_buddhism_article,
    create_qimen_article,
    delete_buddhism_article,
    delete_qimen_article,
    list_buddhism_articles,
    list_qimen_articles,
    update_buddhism_article,
    update_qimen_article,
)

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")


def _client_ip() -> str:
    return (request.headers.get("X-Real-IP") or request.remote_addr or "").strip()


# ==============================================================================
# 1. NGƯỜI DÙNG & HỒ SƠ KHÁCH HÀNG 360°
# ==============================================================================

@admin_bp.route("/users", methods=["GET"])
@permission_required("users")
def list_users():
    """Xem danh sách người dùng có phân trang, tìm kiếm và lọc phân loại phía máy chủ."""
    limit = min(max(request.args.get("limit", 50, type=int) or 50, 1), 200)
    offset = max(request.args.get("offset", 0, type=int) or 0, 0)
    search = str(request.args.get("search") or "").strip()
    segment = str(request.args.get("segment") or "").strip()
    only_customers = str(request.args.get("only_customers") or "").strip().lower() in ("1", "true", "yes")
    users = admin_get_users(
        limit=limit,
        offset=offset,
        search=search,
        segment=segment,
        only_customers=only_customers,
    )
    total = admin_count_users(search=search, segment=segment, only_customers=only_customers)
    return jsonify({
        "status": "success",
        "total": total,
        "meta": {"total": total, "limit": limit, "offset": offset},
        "data": users,
    }), 200


@admin_bp.route("/users/<user_id>", methods=["GET"])
@permission_required("users")
def get_user_detail(user_id):
    user = admin_get_user_detail(user_id)
    if not user:
        return jsonify({"status": "error", "message": "Không tìm thấy người dùng."}), 404
    return jsonify({"status": "success", "data": user}), 200


@admin_bp.route("/customers/<int:user_id>/overview", methods=["GET"])
@permission_required("users")
def get_customer_360_overview(user_id):
    """Hồ sơ khách hàng 360° hợp nhất liên CSDL."""
    data = admin_get_customer_360(user_id)
    if not data:
        return jsonify({"status": "error", "message": "Không tìm thấy hồ sơ khách hàng."}), 404
    return jsonify({"status": "success", "data": data}), 200


@admin_bp.route("/customers/<int:user_id>/classification", methods=["PATCH", "PUT"])
@permission_required("users")
def update_customer_classification_route(user_id):
    """Cập nhật phân loại tệp khách, nhãn tags, SĐT và ghi chú nội bộ."""
    payload = request.get_json(silent=True) or {}
    try:
        updated = admin_update_customer_classification(
            user_id=user_id,
            customer_segment=payload.get("customer_segment"),
            tags=payload.get("tags") if "tags" in payload else None,
            admin_notes=payload.get("admin_notes") if "admin_notes" in payload else None,
            phone=payload.get("phone") if "phone" in payload else None,
        )
    except ValueError as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    if not updated:
        return jsonify({"status": "error", "message": "Không tìm thấy khách hàng."}), 404
    log_admin_action(
        g.current_user,
        "customer.classify",
        "user",
        user_id,
        f"Cập nhật phân loại khách #{user_id}",
        after_data={"segment": updated.get("customer_segment"), "tags": updated.get("tags")},
        ip_address=_client_ip(),
    )
    return jsonify({"status": "success", "data": updated}), 200


@admin_bp.route("/referral-chart-logs", methods=["GET"])
@permission_required("users")
def list_referred_user_chart_logs():
    raw_emails = str(request.args.get("emails") or "")
    emails = [e.strip().lower() for e in raw_emails.split(",") if e.strip()][:200]
    rows = list_chart_logs_by_emails(emails)
    return jsonify({"status": "success", "data": rows}), 200


@admin_bp.route("/users", methods=["POST"])
@permission_required("users")
def create_user():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email") or "").strip().lower()
    name = str(data.get("name") or "").strip()
    account_type = data.get("account_type", "user")
    if not email or "@" not in email or not name or account_type not in ("user", "collaborator", "admin"):
        return jsonify({"status": "error", "message": "Họ tên, email hợp lệ và loại tài khoản là bắt buộc."}), 400
    if account_type == "admin" and int(g.current_user.get("admin_level") or 2) != 1:
        return jsonify({"status": "error", "message": "Chỉ Admin 1 mới được tạo tài khoản quản trị."}), 403
    try:
        user = admin_create_user(email, name, account_type)
    except Exception as error:
        return jsonify({"status": "error", "message": str(error) or "Không thể tạo người dùng."}), 409
    log_admin_action(
        g.current_user, "user.create", "user", user.get("id"),
        f"Tạo hồ sơ {email} ({account_type})", after_data={"email": email, "account_type": account_type},
        ip_address=_client_ip(),
    )
    return jsonify({"status": "success", "data": user}), 201


@admin_bp.route("/users/<user_id>", methods=["PUT", "DELETE"])
@permission_required("users")
def update_or_delete_user(user_id):
    current = g.current_user
    current_level = int(current.get("admin_level") or 2)
    target = admin_get_user_detail(user_id)
    if not target:
        return jsonify({"status": "error", "message": "Không tìm thấy người dùng."}), 404
    if request.method == "DELETE":
        if str(current.get("id")) == str(user_id):
            return jsonify({"status": "error", "message": "Không thể xóa tài khoản đang đăng nhập."}), 400
        if int(target.get("admin_level") or 0) == 1 and current_level != 1:
            return jsonify({"status": "error", "message": "Chỉ Admin 1 mới được quản lý tài khoản Admin 1."}), 403
        admin_delete_user(user_id)
        log_admin_action(
            current, "user.delete", "user", user_id,
            f"Xóa đồng bộ tài khoản {target.get('email')}", before_data={"email": target.get("email")},
            ip_address=_client_ip(),
        )
        return jsonify({"status": "success"}), 200

    updates = request.get_json(silent=True) or {}
    is_current_super = current_level == 1 or str(current.get("role") or "").lower() == "developer"
    if updates.get("account_type") in ("user", "collaborator"):
        updates.pop("admin_level", None)
    if updates.get("account_type") in ("admin", "developer") and not is_current_super:
        return jsonify({"status": "error", "message": "Chỉ Nhà phát triển hoặc Admin 1 mới được phân quyền quản trị."}), 403
    if "admin_level" in updates and not is_current_super:
        return jsonify({"status": "error", "message": "Chỉ Nhà phát triển hoặc Admin 1 mới được đổi cấp quản trị."}), 403
    if "admin_level" in updates:
        try:
            updates["admin_level"] = int(updates["admin_level"])
        except (TypeError, ValueError):
            return jsonify({"status": "error", "message": "Cấp quản trị phải là 1, 2 hoặc 3."}), 400
        if updates["admin_level"] not in (1, 2, 3) or updates.get("account_type", target.get("account_type")) not in ("admin", "developer"):
            return jsonify({"status": "error", "message": "Cấp quản trị chỉ áp dụng cho tài khoản quản trị."}), 400
    if str(current.get("id")) == str(user_id) and updates.get("account_type", target.get("account_type")) not in ("admin", "developer"):
        return jsonify({"status": "error", "message": "Không thể tự hạ quyền tài khoản đang đăng nhập."}), 400
    if int(target.get("admin_level") or 0) == 1 and not is_current_super:
        return jsonify({"status": "error", "message": "Chỉ Nhà phát triển hoặc Admin 1 mới được sửa tài khoản cấp 1."}), 403
    try:
        user = admin_update_user(user_id, updates)
    except ValueError as error:
        return jsonify({"status": "error", "message": str(error)}), 400
    log_admin_action(
        current, "user.update", "user", user_id,
        f"Cập nhật quyền/thông tin {target.get('email')}",
        before_data={"account_type": target.get("account_type"), "admin_level": target.get("admin_level")},
        after_data=updates,
        ip_address=_client_ip(),
    )
    return jsonify({"status": "success", "data": user}), 200


# ==============================================================================
# 2. KHO LÁ SỐ & NHẬT KÝ DỮ LIỆU KHÁCH HÀNG
# ==============================================================================

@admin_bp.route("/charts", methods=["GET"])
@permission_required("users")
def list_charts():
    """Xem danh sách lá số đã lưu trên website có tìm kiếm, sắp xếp và phân trang."""
    limit = min(max(request.args.get("limit", 50, type=int) or 50, 1), 200)
    offset = max(request.args.get("offset", 0, type=int) or 0, 0)
    search = str(request.args.get("search") or "").strip()
    sort = str(request.args.get("sort") or "newest").strip().lower()
    charts = admin_get_charts(limit=limit, offset=offset, search=search or None, sort=sort)
    total = admin_count_charts(search=search or None)
    return jsonify({
        "status": "success",
        "total": total,
        "meta": {"total": total, "limit": limit, "offset": offset},
        "data": charts,
    }), 200


@admin_bp.route("/charts/<int:chart_id>", methods=["GET"])
@permission_required("users")
def get_admin_chart_detail(chart_id):
    """Truy xuất tinh bàn chi tiết (chart_data + input_data + reading_markdown) cho Admin."""
    user_id = request.args.get("user_id", type=int)
    if user_id:
        chart = get_user_chart_by_id(user_id, chart_id)
        if chart:
            return jsonify({"status": "success", "data": chart}), 200

    # Tra cứu trực tiếp theo chart_id nếu không truyền user_id
    from core.db_manager import DatabaseManager
    import json
    dm = DatabaseManager()
    conn = dm.get_unified_connection(["charts", "ai"])
    try:
        row = conn.execute(
            """
            SELECT c.*, u.name AS user_name, u.email AS user_email
            FROM charts.user_charts c
            LEFT JOIN users u ON u.id = c.user_id
            WHERE c.id = ? AND c.deleted_at IS NULL
            LIMIT 1
            """,
            (chart_id,),
        ).fetchone()
        if not row:
            return jsonify({"status": "error", "message": "Không tìm thấy lá số."}), 404
        res = dict(row)
        for col in ("input_data", "chart_data"):
            if isinstance(res.get(col), str):
                try:
                    res[col] = json.loads(res[col])
                except Exception:
                    pass
        r_row = conn.execute(
            """
            SELECT id, reading_markdown, teacher_notes, version, updated_at
            FROM ai.chart_readings
            WHERE deleted_at IS NULL AND (chart_id = ? OR (user_id = ? AND chart_code = ?))
            ORDER BY updated_at DESC LIMIT 1
            """,
            (chart_id, int(res.get("user_id") or 0), res.get("chart_code") or ""),
        ).fetchone()
        res["reading"] = dict(r_row) if r_row else None
        return jsonify({"status": "success", "data": res}), 200
    finally:
        conn.close()


@admin_bp.route("/stats", methods=["GET"])
@permission_required("users")
def get_stats():
    stats = admin_get_stats()
    return jsonify({"status": "success", "data": stats}), 200


@admin_bp.route("/customer-logs/charts", methods=["GET"])
@permission_required("users")
def list_customer_chart_logs_route():
    limit = min(max(request.args.get("limit", 50, type=int) or 50, 1), 200)
    offset = max(request.args.get("offset", 0, type=int) or 0, 0)
    search = str(request.args.get("search") or "").strip()
    rows = list_customer_chart_logs(limit=limit, offset=offset, search=search)
    total = count_customer_chart_logs(search=search)
    return jsonify({
        "status": "success",
        "total": total,
        "meta": {"total": total, "limit": limit, "offset": offset},
        "data": rows,
    }), 200


@admin_bp.route("/customer-logs/charts/<int:chart_id>", methods=["DELETE"])
@permission_required("full")
def delete_customer_chart_log_route(chart_id):
    if chart_id < 1:
        return jsonify({"status": "error", "message": "Mã lá số không hợp lệ."}), 400
    if not delete_customer_chart_log(chart_id):
        return jsonify({"status": "error", "message": "Không tìm thấy bản ghi lá số."}), 404
    log_admin_action(g.current_user, "chart_log.delete", "customer_chart_log", chart_id, f"Xóa nhật ký lá số #{chart_id}", ip_address=_client_ip())
    return jsonify({"status": "success", "message": "Đã xóa bản ghi lá số."}), 200


@admin_bp.route("/customer-accounts", methods=["GET"])
@permission_required("users")
def list_google_customer_accounts():
    limit = request.args.get("limit", 100, type=int) or 100
    rows = list_customer_accounts(limit=limit)
    return jsonify({"status": "success", "data": rows}), 200


@admin_bp.route("/customer-accounts/<int:account_id>", methods=["DELETE"])
@permission_required("full")
def delete_google_customer_account(account_id):
    if account_id < 1:
        return jsonify({"status": "error", "message": "Mã tài khoản không hợp lệ."}), 400
    if not delete_customer_account(account_id):
        return jsonify({"status": "error", "message": "Không tìm thấy tài khoản khách hàng."}), 404
    log_admin_action(g.current_user, "customer_account.delete", "customer_account", account_id, f"Xóa tài khoản khách #{account_id}", ip_address=_client_ip())
    return jsonify({"status": "success", "message": "Đã xóa tài khoản khách hàng."}), 200


@admin_bp.route("/customer-logs/charts/<int:chart_id>/image", methods=["GET"])
@permission_required("users")
def get_customer_chart_image(chart_id):
    filename = get_customer_chart_image_filename(chart_id)
    if not filename:
        return jsonify({"status": "error", "message": "Bản ghi này chưa có ảnh lá số."}), 404
    target = os.path.join(CHART_IMAGE_DIR, filename)
    if not os.path.isfile(target):
        return jsonify({"status": "error", "message": "Không tìm thấy tệp ảnh lá số."}), 404
    return send_from_directory(CHART_IMAGE_DIR, filename, mimetype="image/jpeg")


# ==============================================================================
# 3. QUẢN LÝ BÀI LUẬN GIẢI LÁ SỐ KHÁCH HÀNG (KHÔNG QUY TRÌNH DUYỆT - CHỈNH SỬA TỨC THÌ)
# ==============================================================================

@admin_bp.route("/readings", methods=["GET", "POST"])
@permission_required("users")
def manage_readings():
    if request.method == "GET":
        limit = min(max(request.args.get("limit", 50, type=int) or 50, 1), 200)
        offset = max(request.args.get("offset", 0, type=int) or 0, 0)
        search = str(request.args.get("search") or "").strip()
        result = list_admin_readings(limit=limit, offset=offset, search=search)
        return jsonify({
            "status": "success",
            "total": result["total"],
            "meta": {"total": result["total"], "limit": limit, "offset": offset},
            "data": result["items"],
        }), 200

    payload = request.get_json(silent=True) or {}
    try:
        created = create_or_link_admin_reading(payload, g.current_user)
    except ValueError as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    log_admin_action(
        g.current_user, "reading.create", "chart_reading", created.get("id"),
        f"Tạo/gắn bài luận giải cho lá số {created.get('chart_code')}",
        ip_address=_client_ip(),
    )
    return jsonify({"status": "success", "data": created}), 201


@admin_bp.route("/readings/<int:reading_id>", methods=["GET", "PUT", "DELETE"])
@permission_required("users")
def manage_single_reading(reading_id):
    if reading_id < 1:
        return jsonify({"status": "error", "message": "Mã bài luận giải không hợp lệ."}), 400

    if request.method == "GET":
        detail = get_admin_reading_detail(reading_id)
        if not detail:
            return jsonify({"status": "error", "message": "Không tìm thấy bài luận giải."}), 404
        return jsonify({"status": "success", "data": detail}), 200

    if request.method == "DELETE":
        if not soft_delete_admin_reading(reading_id):
            return jsonify({"status": "error", "message": "Không tìm thấy bài luận giải."}), 404
        log_admin_action(g.current_user, "reading.delete", "chart_reading", reading_id, f"Xóa mềm bài luận giải #{reading_id}", ip_address=_client_ip())
        return jsonify({"status": "success"}), 200

    payload = request.get_json(silent=True) or {}
    try:
        updated = update_admin_reading(reading_id, payload, g.current_user)
    except VersionConflictError as err:
        return jsonify({
            "status": "error",
            "code": "VERSION_CONFLICT",
            "message": str(err),
            "current_version": err.current_version,
        }), 409
    except ValueError as err:
        return jsonify({"status": "error", "message": str(err)}), 400

    if not updated:
        return jsonify({"status": "error", "message": "Không tìm thấy bài luận giải."}), 404
    log_admin_action(
        g.current_user, "reading.update", "chart_reading", reading_id,
        f"Cập nhật bài luận giải #{reading_id} (v{updated.get('version')})",
        ip_address=_client_ip(),
    )
    return jsonify({"status": "success", "data": updated}), 200


@admin_bp.route("/readings/<int:reading_id>/revisions", methods=["GET"])
@permission_required("users")
def get_reading_revisions_route(reading_id):
    rows = list_reading_revisions(reading_id)
    return jsonify({"status": "success", "data": rows}), 200


# ==============================================================================
# 4. CMS CHUYÊN BIỆT KỲ MÔN (`qimen_articles`) & PHẬT PHÁP (`buddhism.db`)
# ==============================================================================

@admin_bp.route("/cms/qimen", methods=["GET", "POST"])
@permission_required("articles")
def manage_qimen_cms():
    if request.method == "GET":
        search = str(request.args.get("search") or "").strip()
        group_name = str(request.args.get("group") or "").strip()
        rows = list_qimen_articles(include_drafts=True, search=search, group_name=group_name)
        return jsonify({"status": "success", "total": len(rows), "data": rows}), 200

    payload = request.get_json(silent=True) or {}
    author = str(g.current_user.get("name") or "Quản trị viên")
    email = str(g.current_user.get("email") or "")
    try:
        created = create_qimen_article(payload, author, email)
    except ValueError as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    except sqlite3.IntegrityError:
        return jsonify({"status": "error", "message": "Đường dẫn (slug) bài Kỳ Môn đã tồn tại."}), 409
    log_admin_action(g.current_user, "qimen.create", "qimen_article", created.get("id"), f"Tạo bài Kỳ Môn: {created.get('title')}", ip_address=_client_ip())
    return jsonify({"status": "success", "data": created}), 201


@admin_bp.route("/cms/qimen/<int:article_id>", methods=["PUT", "DELETE"])
@permission_required("articles")
def manage_qimen_cms_item(article_id):
    if request.method == "DELETE":
        if not delete_qimen_article(article_id):
            return jsonify({"status": "error", "message": "Không tìm thấy bài viết Kỳ Môn."}), 404
        log_admin_action(g.current_user, "qimen.delete", "qimen_article", article_id, f"Xóa mềm bài Kỳ Môn #{article_id}", ip_address=_client_ip())
        return jsonify({"status": "success"}), 200

    payload = request.get_json(silent=True) or {}
    author = str(g.current_user.get("name") or "Quản trị viên")
    email = str(g.current_user.get("email") or "")
    try:
        updated = update_qimen_article(article_id, payload, author, email)
    except CmsVersionConflictError as err:
        return jsonify({"status": "error", "code": "VERSION_CONFLICT", "message": str(err), "current_version": err.current_version}), 409
    except ValueError as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    except sqlite3.IntegrityError:
        return jsonify({"status": "error", "message": "Đường dẫn (slug) bài Kỳ Môn đã tồn tại."}), 409
    if not updated:
        return jsonify({"status": "error", "message": "Không tìm thấy bài viết Kỳ Môn."}), 404
    log_admin_action(g.current_user, "qimen.update", "qimen_article", article_id, f"Cập nhật bài Kỳ Môn: {updated.get('title')}", ip_address=_client_ip())
    return jsonify({"status": "success", "data": updated}), 200


@admin_bp.route("/cms/buddhism", methods=["GET", "POST"])
@permission_required("articles")
def manage_buddhism_cms():
    if request.method == "GET":
        search = str(request.args.get("search") or "").strip()
        sub_cat = str(request.args.get("sub_category") or "").strip()
        rows = list_buddhism_articles(include_drafts=True, search=search, sub_category=sub_cat)
        return jsonify({"status": "success", "total": len(rows), "data": rows}), 200

    payload = request.get_json(silent=True) or {}
    author = str(g.current_user.get("name") or "Quản trị viên")
    email = str(g.current_user.get("email") or "")
    try:
        created = create_buddhism_article(payload, author, email)
    except (ValueError, OverflowError) as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    except sqlite3.IntegrityError:
        return jsonify({"status": "error", "message": "Đường dẫn (slug) bài Phật Pháp đã tồn tại."}), 409
    log_admin_action(g.current_user, "buddhism.create", "buddhism_article", created.get("id"), f"Tạo bài Phật Pháp: {created.get('title')}", ip_address=_client_ip())
    return jsonify({"status": "success", "data": created}), 201


@admin_bp.route("/cms/buddhism/<int:article_id>", methods=["PUT", "DELETE"])
@permission_required("articles")
def manage_buddhism_cms_item(article_id):
    if request.method == "DELETE":
        if not delete_buddhism_article(article_id):
            return jsonify({"status": "error", "message": "Không tìm thấy bài viết Phật Pháp."}), 404
        log_admin_action(g.current_user, "buddhism.delete", "buddhism_article", article_id, f"Xóa mềm bài Phật Pháp #{article_id}", ip_address=_client_ip())
        return jsonify({"status": "success"}), 200

    payload = request.get_json(silent=True) or {}
    author = str(g.current_user.get("name") or "Quản trị viên")
    email = str(g.current_user.get("email") or "")
    try:
        updated = update_buddhism_article(article_id, payload, author, email)
    except CmsVersionConflictError as err:
        return jsonify({"status": "error", "code": "VERSION_CONFLICT", "message": str(err), "current_version": err.current_version}), 409
    except (ValueError, OverflowError) as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    except sqlite3.IntegrityError:
        return jsonify({"status": "error", "message": "Đường dẫn (slug) bài Phật Pháp đã tồn tại."}), 409
    if not updated:
        return jsonify({"status": "error", "message": "Không tìm thấy bài viết Phật Pháp."}), 404
    log_admin_action(g.current_user, "buddhism.update", "buddhism_article", article_id, f"Cập nhật bài Phật Pháp: {updated.get('title')}", ip_address=_client_ip())
    return jsonify({"status": "success", "data": updated}), 200


# ==============================================================================
# 5. BÀI VIẾT TỬ VI & KHÓA HỌC (TƯƠNG THÍCH NGƯỢC)
# ==============================================================================

@admin_bp.route("/articles", methods=["GET", "POST"])
@permission_required("articles")
def manage_articles():
    if request.method == "GET":
        return jsonify({"status": "success", "data": list_admin_articles()}), 200

    payload = request.get_json(silent=True) or {}
    author_name = str(g.current_user.get("name") or "Quản trị viên")
    try:
        created = create_admin_article(payload, author_name)
        return jsonify({"status": "success", "data": created}), 201
    except (ValueError, OverflowError) as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    except sqlite3.IntegrityError:
        return jsonify({"status": "error", "message": "Đường dẫn này đã được dùng. Hãy đổi slug bài viết."}), 409


@admin_bp.route("/articles/<int:article_id>", methods=["PUT", "DELETE"])
@permission_required("articles")
def update_article(article_id):
    if article_id < 1:
        return jsonify({"status": "error", "message": "Mã bài viết không hợp lệ."}), 400

    if request.method == "DELETE":
        if not delete_admin_article(article_id):
            return jsonify({"status": "error", "message": "Không tìm thấy bài viết."}), 404
        return jsonify({"status": "success"}), 200

    payload = request.get_json(silent=True) or {}
    author_name = str(g.current_user.get("name") or "Quản trị viên")
    try:
        updated = update_admin_article(article_id, payload, author_name)
        if not updated:
            return jsonify({"status": "error", "message": "Không tìm thấy bài viết."}), 404
        return jsonify({"status": "success", "data": updated}), 200
    except (ValueError, OverflowError) as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    except sqlite3.IntegrityError:
        return jsonify({"status": "error", "message": "Đường dẫn này đã được dùng. Hãy đổi slug bài viết."}), 409


@admin_bp.route("/article-images", methods=["POST"])
@permission_required("articles")
def upload_article_image():
    payload = request.get_json(silent=True) or {}
    try:
        url = save_article_image(payload.get("image_data") or "")
        return jsonify({"status": "success", "data": {"url": url}}), 201
    except ValueError as err:
        return jsonify({"status": "error", "message": str(err)}), 400
    except OverflowError as err:
        return jsonify({"status": "error", "message": str(err)}), 413


# ==============================================================================
# 6. TÌM KIẾM TOÀN CỤC (CTRL+K), NHẬT KÝ KIỂM TOÁN & SỨC KHỎE HỆ THỐNG
# ==============================================================================

@admin_bp.route("/global-search", methods=["GET"])
@permission_required("users")
def admin_global_search():
    """Tìm kiếm tức thì xuyên suốt Khách hàng, Lá số, Bài luận giải, Kỳ Môn và Phật Pháp cho Command Palette (Ctrl+K)."""
    q = str(request.args.get("q") or "").strip()
    if len(q) < 1:
        return jsonify({"status": "success", "data": {"customers": [], "charts": [], "readings": [], "qimen": [], "buddhism": []}}), 200

    customers = admin_get_users(limit=6, offset=0, search=q)
    charts = admin_get_charts(limit=6, offset=0, search=q)
    readings = list_admin_readings(limit=6, offset=0, search=q).get("items", [])
    qimen = list_qimen_articles(include_drafts=True, search=q)[:5]
    buddhism = list_buddhism_articles(include_drafts=True, search=q)[:5]

    return jsonify({
        "status": "success",
        "data": {
            "customers": customers,
            "charts": charts,
            "readings": readings,
            "qimen": qimen,
            "buddhism": buddhism,
        },
    }), 200


@admin_bp.route("/audit-logs", methods=["GET"])
@permission_required("full")
def api_admin_audit_logs():
    limit = min(max(request.args.get("limit", 50, type=int) or 50, 1), 200)
    offset = max(request.args.get("offset", 0, type=int) or 0, 0)
    action = str(request.args.get("action") or "").strip()
    target_type = str(request.args.get("target_type") or "").strip()
    res = list_admin_audit_logs(limit=limit, offset=offset, action=action, target_type=target_type)
    return jsonify({"status": "success", "total": res["total"], "data": res["items"]}), 200


@admin_bp.route("/system/health", methods=["GET"])
@permission_required("full")
def api_admin_system_health():
    return jsonify({"status": "success", "data": get_system_health_audit()}), 200


@admin_bp.route("/sessions", methods=["GET"])
@permission_required("full")
def api_admin_sessions():
    try:
        from modules.admin.admin_db import get_admin_sessions
        sessions = get_admin_sessions()
        return jsonify({"status": "success", "data": sessions}), 200
    except Exception:
        return jsonify({"status": "success", "data": []}), 200
