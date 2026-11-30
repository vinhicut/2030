# -*- coding: utf-8 -*-
"""
Routes for Buddhism module.
"""

from flask import Blueprint, jsonify, request
from .service import buddhism_service
from modules.admin.cms_specialized_repo import get_buddhism_article_by_slug, list_buddhism_articles

buddhism_bp = Blueprint("buddhism", __name__, url_prefix="/api/buddhism")


@buddhism_bp.route("/articles", methods=["GET"])
def get_public_buddhism_articles():
    sub_category = str(request.args.get("sub_category") or "").strip()
    search = str(request.args.get("search") or "").strip()
    rows = list_buddhism_articles(include_drafts=False, search=search, sub_category=sub_category)
    return jsonify({"status": "success", "data": rows, "total": len(rows)}), 200


@buddhism_bp.route("/articles/<slug>", methods=["GET"])
def get_public_buddhism_article_detail(slug):
    item = get_buddhism_article_by_slug(slug, include_drafts=False)
    if not item:
        return jsonify({"status": "error", "message": "Không tìm thấy bài viết Phật Pháp."}), 404
    return jsonify({"status": "success", "data": item}), 200


@buddhism_bp.route("/daily-quote", methods=["GET"])
def get_daily_quote():
    date_param = request.args.get("date")
    quote = buddhism_service.get_daily_quote(date_param)
    return jsonify({
        "status": "success",
        "data": quote
    }), 200


@buddhism_bp.route("/sutras", methods=["GET"])
def get_sutras():
    data = buddhism_service.get_sutras()
    return jsonify({
        "status": "success",
        "data": data,
        "total": len(data)
    }), 200


@buddhism_bp.route("/sutras/<sutra_id>", methods=["GET"])
def get_sutra_detail(sutra_id):
    data = buddhism_service.get_sutra_detail(sutra_id)
    if not data:
        return jsonify({
            "status": "error",
            "message": "Không tìm thấy kinh văn",
            "code": "SUTRA_NOT_FOUND"
        }), 404

    return jsonify({
        "status": "success",
        "data": data
    }), 200
