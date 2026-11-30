# -*- coding: utf-8 -*-
"""
CMS Chuyên biệt theo Phương án A:
  1. Chuyên mục Kỳ Môn Độn Giáp -> bảng `qimen_articles` trong `articles_academic.db` (tự động seed 9 bài Cửu Diệu).
  2. Chuyên mục Phật Pháp Ứng Dụng -> bảng `buddhism_articles` trong `buddhism.db`.
Hỗ trợ kiểm soát đồng thời lạc quan (OCC via `version`), xóa mềm (`deleted_at`) và lưu lịch sử phiên bản (`article_revisions`).
"""

import datetime
import json
import sqlite3
from typing import Any, Dict, List, Optional

from core.db_manager import DatabaseManager
from modules.articles.repository import article_slug

_db_manager = DatabaseManager()


class CmsVersionConflictError(Exception):
    def __init__(self, current_version: int):
        super().__init__("Bài viết đã được cập nhật bởi phiên làm việc khác. Vui lòng tải lại bản mới nhất.")
        self.current_version = current_version


def _now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


# 9 bài Cửu Diệu Vận Trị chuẩn gốc để tự động khởi tạo vào qimen_articles khi bảng trống
SEED_QIMEN_ARTICLES: List[Dict[str, Any]] = [
    {
        "slug": "la-hau",
        "name": "La Hầu",
        "title": "Sao La Hầu: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Đại hung tinh · hành Mộc theo tài liệu",
        "months": "Tháng Giêng và tháng Bảy âm lịch",
        "focus": "Lời nói, thị phi và tranh chấp",
        "intro": "La Hầu thường được luận là sao chủ về khẩu thiệt, bất đồng và hao tán. Tài liệu lưu ý nam mệnh chịu ảnh hưởng nặng hơn; người gặp hạn nên giữ bình tĩnh, tránh để lời nói làm mâu thuẫn kéo dài.",
        "verse": "La Hầu hạn ấy nặng thay\nTháng giêng tháng bảy kị ngay chẳng hiền\nMôn trung đổ bạc hao tiền\nTửu sắc tài khí đảo điên như là\nĐàn ông nặng hơn đàn bà\nNữ nhân khẩu thiệt sinh mà giận nhau\nHao tài tốn của ốm đau\nSinh ra ẩu đả lao đao chẳng hiền\nĐàn ông vận mạng bất yên\nTai nạn phản phúc của tiền tốn hao\nĂn ở ngay thẳng chẳng sang\nRủi gặp nguy hiểm ốm đau nhẹ nhàng",
        "content": "La Hầu chủ về khẩu thiệt, thị phi và tranh chấp. Năm gặp sao này được luận là dễ có chuyện không may; trong lòng nhiều phiền muộn, buồn rầu, đa sầu đa cảm, tiền bạc có phần hao tán. Những điều không vừa ý dễ đến từ lời nói, sự chỉ trích hoặc những bất đồng kéo dài.\n\nNam mệnh chịu ảnh hưởng nặng hơn nữ mệnh. Với nữ, biểu hiện thường được nhắc đến là dễ buồn bực, cáu gắt, cãi vã, bị chỉ trích và giữ nhiều nỗi niềm trong lòng. Trong gia đình, mâu thuẫn có thể nối tiếp nếu đôi bên thiếu sự chia sẻ.\n\nVề sức khỏe, phụ nữ được khuyên chú ý bệnh tật và tai nạn liên quan đến mắt, máu huyết. Tài liệu cũng ghi rằng người vợ mang thai trong năm La Hầu có thể giúp hóa sát, đem lại may mắn và thuận lợi làm ăn.",
        "cover_image": "/qimen/la-hau.webp",
    },
    {
        "slug": "ke-do",
        "name": "Kế Đô",
        "title": "Sao Kế Đô: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Đại hung tinh · hành Kim",
        "months": "Tháng Ba và tháng Chín âm lịch",
        "focus": "Gia đạo, tâm trạng và trở ngại",
        "intro": "Kế Đô được tài liệu mô tả là một năm có thể khởi đầu với thử thách trong công việc, tâm trạng và các mối quan hệ. Nữ mệnh được nhắc cần lưu tâm hơn đến gia đạo và lời ra tiếng vào.",
        "verse": "Kế đô chiếu mệnh năm nay\nTháng ba tháng chín bi ai khóc ròng\nĐàn bà vận mệnh long đong\nỐm đau tang chế nặng trong năm này\nĐàn ông tuy nhẹ cũng lây như nàng\nPhúc lớn qua khỏi được an\nKhông thì tai hoạ vương mang có ngày\nPhòng người làm vấp rủi nguy\nThi ân bố đức thẳng ngay nhẹ nhàng\nTham tài dục lợi bất an\nThương người phải nhớ chớ than chớ phiền",
        "content": "Kế Đô được mô tả là sao mang đến nhiều thử thách, khó khăn khởi đầu trong công việc và có thể tiếp tục gây trở ngại về sau. Có thể gặp điều không may, bệnh tật, tâm trạng buồn chán, thờ ơ và bất ổn tinh thần; vì vậy nên giữ lòng vững vàng.\n\nSao Kế Đô được cho là bất lợi hơn với nữ, nhất là về gia đạo, tai tiếng và sự chê trách của người ngoài. Nam mệnh thường được khuyên lưu ý thị phi liên quan đến quan hệ với phụ nữ và công việc đi xuống; tài liệu gợi ý đi làm ăn xa để tránh rắc rối.\n\nKhi gặp hạn Kế Đô, nên vững tâm và bình tĩnh đối diện khó khăn để vượt qua thử thách, tạo bước tiến trong công việc. Tài liệu cũng xem Kế Đô là Thai Thần hóa cát, cho rằng việc mang thai trong năm này không đáng ngại; có thể mẹ tròn con vuông, dù có thể bị ốm nghén.",
        "cover_image": "/qimen/ke-do.webp",
    },
    {
        "slug": "thai-duong",
        "name": "Thái Dương",
        "title": "Sao Thái Dương: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Đại cát tinh · hành Hỏa",
        "months": "Tháng Sáu và tháng Mười âm lịch",
        "focus": "Công danh, học hành và uy tín",
        "intro": "Thái Dương tượng trưng cho cơ hội phát triển công danh, kinh doanh và học tập. Tài liệu cho rằng sao này thường thuận lợi hơn với nam mệnh, đồng thời nhắc thành quả cần đi cùng sự minh bạch và chính trực.",
        "verse": "Thái Dương chiếu mệnh tuổi ta\nTháng Mười tháng Sáu có mà tiền vơ\nCầu trời lạy phật nam mô\nSao tốt ngụ mệnh, cây khô ra chồi\nSao tốt vận xấu than ôi\nThái Dương Thái Bạch đi đôi khác gì\nHạn nặng phải tránh kẻo nguy\nChớ ỷ sao tốt mắc thì họa lây\nThái Dương thuộc Mộc là cây\nMùa thu bị khắc họa lây đến mình\nĂn ở ngay thẳng thật tình\nLàm ăn tấn phát quang minh đắc tài",
        "content": "Thái Dương chủ về công danh đắc lợi, làm ăn phát đạt và may mắn trong kinh doanh. Người bắt đầu sự nghiệp có cơ hội phát triển; người làm công ăn lương có thể thăng tiến, có danh vọng và gây dựng uy tín. Người đang đi học được luận là thông minh, tiến bộ và có thành tựu trong học hành, thi cử.\n\nSao Thái Dương thường được xem là tốt với nam hơn nữ, đem đến cơ hội phát triển công việc, học hành, làm ăn buôn bán và tài lộc.\n\nThái Dương là Thiên Khí, cần được nâng đỡ bởi nhân khí, địa khí, thần trợ và phúc khí. Nên làm ăn minh bạch, đàng hoàng; tài liệu lưu ý việc phạm pháp hoặc trái đạo đức có thể dẫn đến tai ương.",
        "cover_image": "/qimen/thai-duong.webp",
    },
    {
        "slug": "thai-am",
        "name": "Thái Âm",
        "title": "Sao Thái Âm: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Cát tinh · hình ảnh Mặt Trăng",
        "months": "Tháng Chín thuận lợi; lưu ý tháng Mười âm lịch",
        "focus": "Tài lộc, tích lũy và sự hỗ trợ",
        "intro": "Thái Âm được luận là thuận cho tài lộc, quý nhân và việc vun đắp đời sống gia đình. Tài liệu ghi nhận nam mệnh thường dễ đón cơ hội hơn; nữ mệnh nên quan tâm sức khỏe và tránh để chuyện thị phi ảnh hưởng tinh thần.",
        "verse": "Thái Âm chiếu mệnh năm nay\nĐể không đau mắt trục tay trẹo giò\nĐàn ông có nặng nhẹ lo\nĐàn bà khẩu thiệt đôi co rầy rà\nThân người lân cận bất hoà\nNói hành nói láo vậy mà sau lưng\nỐm đau qua khỏi thì mừng\nHao tài tốn sức ta đừng có tham\nBản mệnh chẳng được bình an\nPhòng người phản phúc vu oan cho mình\nĐất bằng sóng dậy thình lình\nHung tinh chiếu mệnh chống kình chẳng nên",
        "content": "Năm sao Thái Âm nhập mệnh được luận là tốt với nam hơn nữ, có lợi về tài lộc, dễ gặp quý nhân và có cơ hội phát triển công việc lẫn đời sống gia đình. Người đang gây dựng sự nghiệp có thể nhận được sự giúp đỡ về tài chính, quan hệ hoặc điều kiện làm ăn. Có cơ hội kinh doanh, buôn bán bất động sản, tu sửa nhà cửa và đón niềm vui sinh con.\n\nNữ mạng được khuyên lưu ý sức khỏe, nhất là các vấn đề về mắt, suy giảm thị lực và tai nạn bất ngờ liên quan đến tay chân như trật khớp, bong gân. Cần tránh tham công tiếc việc ảnh hưởng sức khỏe.",
        "cover_image": "/qimen/thai-am.webp",
    },
    {
        "slug": "moc-duc",
        "name": "Mộc Đức",
        "title": "Sao Mộc Đức: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Cát tinh · hành Mộc",
        "months": "Tháng Mười và tháng Chạp âm lịch",
        "focus": "Học hành, công việc và hôn sự",
        "intro": "Mộc Đức được xem là cát tinh mang cơ hội, sự giúp đỡ và tin vui trong công việc, gia đạo, tình cảm. Những kế hoạch chậm tiến có thể cần thêm thời gian trước khi thuận lợi hơn vào cuối năm.",
        "verse": "Mộc Đức tọa mệnh trong năm\nTháng Mười, tháng Chạp tin mừng tới thăm\nĐược người trợ giúp không ngừng\nTiền bạc vay mượn, đem cho nhẹ nhàng",
        "content": "Vận khí cát tường: Người được sao Mộc Đức chiếu mệnh trong năm thường gặp nhiều thuận lợi về công danh, sự nghiệp, gia đạo và tình cảm.\n\nTài chính ổn định: Chuyện tiền bạc, vay mượn hay giúp đỡ người khác được mô tả là diễn ra nhẹ nhàng, không gặp quá nhiều áp lực.\n\nGia đạo hạnh phúc: Tài liệu cho rằng năm có sao Mộc Đức chiếu thuận lợi cho việc cưới hỏi, sinh con. Mộc Đức chủ về may mắn, có quý nhân giúp đỡ trong sự nghiệp, kinh doanh và công việc.",
        "cover_image": "/qimen/moc-duc.webp",
    },
    {
        "slug": "van-hon",
        "name": "Vân Hớn",
        "title": "Sao Vân Hớn: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Bán cát bán hung · hành Hỏa",
        "months": "Tháng Hai và tháng Tám âm lịch",
        "focus": "Nóng giận, va chạm và lời nói",
        "intro": "Vân Hớn được mô tả là hạn không quá nặng nhưng dễ gây bất hòa, tranh cãi hoặc hao tốn nếu thiếu bình tĩnh. Kiềm chế nóng nảy và tránh đôi co là lời khuyên xuyên suốt của tài liệu.",
        "verse": "Vân hớn cũng nhẹ không sao\nTrong năm khẩu thiệt lao đao sơ sài\nĐầu năm đổ bác bạc bài\nLàm nhiều ăn ít hao tài bất an\nVăn thơ khẩu thiệt đa đoan\nMang lời chịu tiếng bị quan quở hành\nHoả đức chiếu mệnh chẳng lành\nKiềm tính nóng nảy tụng tranh chẳng hiền\nTháng hai tháng tám phải kiêng\nKị trong hai tháng bất an gia đình\nGặp ai gây gổ làm ngơ\nNhịn nhục qua khỏi thì mình không sao",
        "content": "Vân Hớn là sao không quá nặng, có thể đem đến thị phi, tranh cãi và chuyện lời ăn tiếng nói; đôi lúc gây lao đao vào những tháng bất lợi.\n\nVề tài lộc và công danh, có thể gặp cảnh làm nhiều nhưng thu ít, hao tài tốn của, vướng kiện tụng, tranh chấp, bị quở phạt hoặc mang tiếng oan.\n\nNam mệnh được khuyên lưu ý công việc, cung điền và sự yên ổn gia đình do vấn đề kinh tế. Khi công việc hoặc tiền bạc chưa như ý, nóng nảy có thể khiến bất đồng khó hòa giải hơn.",
        "cover_image": "/qimen/van-hon.webp",
    },
    {
        "slug": "tho-tu",
        "name": "Thổ Tú",
        "title": "Sao Thổ Tú: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Bán cát bán hung · hành Thổ",
        "months": "Tháng Tư và tháng Tám âm lịch",
        "focus": "Trở ngại, sức khỏe và gia đạo",
        "intro": "Thổ Tú được tài liệu xếp vào nhóm ảnh hưởng vừa phải, dễ đi cùng lo âu, thị phi hoặc bất hòa trong gia đình. Cẩn trọng trong giao dịch và giữ nếp sống điều độ giúp hạn chế rắc rối thường ngày.",
        "verse": "Thổ tú sao ấy phải lo\nTuy rằng ít nặng giữ cho vẹn toàn\nTháng tư tháng tám chẳng an\nKị trong hai tháng thiếp chàng bi ai\nLàm ăn thì cũng có tài\nKhiến cho đau ốm phải rày tốn hao\nMang lời chịu tiếng biết bao\nBán buôn phải giữ kẻo hao mất đồ\nTham tài dục lợi của vô\nĐem ra thì bị côn đồ đoạt đi\nTin người ngon ngọt phải nguy\nThi ân bố đức việc gì cũng qua",
        "content": "Thổ Tú được mô tả là sao ảnh hưởng không quá lớn, nhưng dễ gây thị phi, tai tiếng và lo âu bất an. Dù hạn này không quá nặng, bản mệnh vẫn nên thận trọng, giữ gìn mọi mặt để cuộc sống được vẹn toàn.\n\nTài liệu lưu ý tháng Tư và tháng Tám âm lịch là lúc sao Thổ Tú tác động xấu nhất; gia đạo dễ xảy ra xung đột, vợ chồng bất hòa hoặc có chuyện buồn phiền.\n\nCách hóa giải theo tài liệu là tích đức, hành thiện, giúp đỡ mọi người và sống ngay thẳng; nhờ đó hoạn nạn, xui xẻo có thể nhẹ đi.",
        "cover_image": "/qimen/tho-tu.webp",
    },
    {
        "slug": "thai-bach",
        "name": "Thái Bạch",
        "title": "Sao Thái Bạch: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Đại hung tinh · hành Kim",
        "months": "Tháng Năm âm lịch",
        "focus": "Công nợ, hao tốn và an toàn",
        "intro": "Thái Bạch được luận là sao cần thận trọng về tài chính, sức khỏe và thị phi. Tài liệu khuyên tránh đầu tư mạo hiểm, quản lý công nợ rõ ràng và quan tâm an toàn khi tham gia giao thông hoặc sử dụng dụng cụ sắc nhọn.",
        "verse": "Thái bạch hạn ấy nặng thay\nNam nữ máu huyết kị rày gươm đao\nKim tinh bạch hổ vì sao\nCứ mặc áo trắng chiếu vào phương tây\nCưới gả tạo lập gia đường\nTháng năm kỵ lắm tổn thương chẳng hiền\nBi ai tang khó hao tiền\nKhông tai cũng bệnh trong năm khỏi nào\nCó người cũng nhẹ không sao\nCó người bị vướng tù lao giam cầm\nCũng nên tích đức thiện tâm\nQuý nhân phù trợ ai đau được mình",
        "content": "Thái Bạch được mô tả là hung tinh chủ về hao tán tài sản, thị phi, tiểu nhân quấy phá và sức khỏe suy giảm. Có thể gặp tình trạng bị lừa, lợi dụng hoặc hãm hại, tài chính sa sút, công việc trở ngại.\n\nNam và nữ gặp sao này được khuyên cẩn trọng với tai nạn liên quan đến kim loại, dao kéo, thương tích, phẫu thuật hoặc xung đột. Cần chú ý khi tham gia giao thông và lao động với máy móc.\n\nCách hóa giải theo tài liệu là sống lương thiện, tích phước, giữ tâm thanh tịnh và làm việc thiện.",
        "cover_image": "/qimen/thai-bach.webp",
    },
    {
        "slug": "thuy-dieu",
        "name": "Thủy Diệu",
        "title": "Sao Thủy Diệu: luận giải vận trình và điều cần lưu ý",
        "group_name": "Cửu Diệu Vận Trị",
        "nature_type": "Cát tinh, thiên về trung tính · hành Thủy",
        "months": "Tháng Tư và tháng Tám âm lịch",
        "focus": "Giao tiếp, đi lại và tài chính",
        "intro": "Thủy Diệu được đánh giá thiên về cát, có thể đem đến cơ hội công việc và tài lộc, nhưng vẫn cần chú ý giao tiếp, đi lại và các khoản cho vay mượn.",
        "verse": "Thủy Diệu thuộc về thủy tinh\nTrong năm nhịn nhục nhớ kiềm hiểm nguy\nĐạo tặc phản phúc có khi\nHuyền vũ chiếu mệnh lâm vào tà gian\nNam nữ vận mệnh bất an\nTháng Tư tháng Tám bị lụy trần ai\nVăn thơ khẩu thiệt có hoài\nHành lo bày kế đa mưu với người\nTang khốc chẳng khỏi sầu ưu\nMất đồ hao của lao đao giữ gìn\nGặp người quen lạ chớ tin\nBạc tiền mượn hỏi chớ lầm mà nguy",
        "content": "Thủy Diệu được đánh giá thiên cát hơn hung. Công việc có thể thuận lợi, xuất hiện cơ hội bất ngờ và điều kiện tốt cho công danh, thăng tiến, tài lộc; tuy nhiên cũng có thể đi kèm thị phi và hao tốn.\n\nNăm được sao Thủy Diệu chiếu mệnh được luận là dễ có hỷ sự và thuận lợi khi làm ăn xa. Các mối quan hệ có thể phát sinh biến cố nên cần lưu ý tiểu nhân; giữ chữ tín, bàn bạc rõ ràng.\n\nTháng Tư và tháng Tám âm lịch là hai tháng cần lưu tâm. Tài liệu khuyên cẩn trọng với sông nước và hạn chế mạo hiểm khi đi xa đến vùng sông nước.",
        "cover_image": "/qimen/thuy-dieu.webp",
    },
]


def ensure_qimen_seeded() -> None:
    """Tự động nạp 9 bài Cửu Diệu Vận Trị vào bảng qimen_articles nếu bảng đang trống."""
    conn = _db_manager.get_articles_connection()
    try:
        cnt = conn.execute("SELECT COUNT(*) FROM qimen_articles").fetchone()[0]
        if cnt == 0:
            now = _now_iso()
            with conn:
                for item in SEED_QIMEN_ARTICLES:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO qimen_articles
                            (slug, name, title, group_name, nature_type, months, focus, verse, intro,
                             content, cover_image, author, status, version, published_at, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Tử Vi Hồng Ân', 'published', 1, ?, ?, ?)
                        """,
                        (
                            item["slug"], item["name"], item["title"], item["group_name"],
                            item["nature_type"], item["months"], item["focus"], item["verse"],
                            item["intro"], item["content"], item["cover_image"], now, now, now,
                        ),
                    )
    finally:
        conn.close()


# ==============================================================================
# 1. CHUYÊN MỤC KỲ MÔN ĐỘN GIÁP (`qimen_articles` trong `articles_academic.db`)
# ==============================================================================

def list_qimen_articles(include_drafts: bool = False, search: str = "", group_name: str = "") -> List[Dict[str, Any]]:
    ensure_qimen_seeded()
    where = ["deleted_at IS NULL"]
    params: List[Any] = []
    if not include_drafts:
        where.append("status = 'published'")
    if group_name and group_name != "all":
        where.append("group_name = ?")
        params.append(group_name.strip())
    if search:
        q = f"%{search.strip()}%"
        where.append("(name LIKE ? OR title LIKE ? OR slug LIKE ? OR focus LIKE ?)")
        params.extend([q, q, q, q])
    conn = _db_manager.get_articles_connection()
    try:
        rows = conn.execute(
            f"""
            SELECT id, slug, name, title, group_name, nature_type, months, focus, verse, intro,
                   content, cover_image, author, status, version, published_at, created_at, updated_at
            FROM qimen_articles
            WHERE {' AND '.join(where)}
            ORDER BY id ASC
            """,
            tuple(params),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_qimen_article_by_slug(slug: str, include_drafts: bool = False) -> Optional[Dict[str, Any]]:
    ensure_qimen_seeded()
    where = "slug = ? AND deleted_at IS NULL" + ("" if include_drafts else " AND status = 'published'")
    conn = _db_manager.get_articles_connection()
    try:
        row = conn.execute(f"SELECT * FROM qimen_articles WHERE {where} LIMIT 1", (slug.strip(),)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def create_qimen_article(payload: Dict[str, Any], author_name: str, editor_email: str = "") -> Dict[str, Any]:
    ensure_qimen_seeded()
    name = str(payload.get("name") or "").strip()
    title = str(payload.get("title") or (f"Sao {name}: luận giải vận trình và điều cần lưu ý" if name else "")).strip()
    if not title:
        raise ValueError("Tiêu đề bài viết Kỳ Môn không được để trống.")
    if not name:
        name = title[:60]
    slug = article_slug(payload.get("slug") or name or title)
    if not slug:
        raise ValueError("Không thể tạo đường dẫn (slug) hợp lệ.")

    group_name = str(payload.get("group_name") or "Cửu Diệu Vận Trị").strip()[:80]
    nature_type = str(payload.get("nature_type") or "").strip()[:160]
    months = str(payload.get("months") or "").strip()[:160]
    focus = str(payload.get("focus") or "").strip()[:240]
    verse = str(payload.get("verse") or "").strip()[:4000]
    intro = str(payload.get("intro") or "").strip()[:2000]
    content = str(payload.get("content") or "").strip()
    if not content and not intro:
        raise ValueError("Vui lòng nhập tóm tắt hoặc nội dung chi tiết cho bài Kỳ Môn.")
    cover_image = str(payload.get("cover_image") or "").strip()[:1000] or None
    status = "published" if payload.get("status") == "published" else "draft"
    now = _now_iso()
    published_at = now if status == "published" else None

    conn = _db_manager.get_articles_connection()
    try:
        with conn:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO qimen_articles
                    (slug, name, title, group_name, nature_type, months, focus, verse, intro, content,
                     cover_image, author, status, version, published_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                """,
                (
                    slug, name[:120], title[:240], group_name, nature_type, months, focus, verse,
                    intro, content, cover_image, str(author_name or "Tử Vi Hồng Ân")[:120],
                    status, published_at, now, now,
                ),
            )
            aid = int(cur.lastrowid)
            cur.execute(
                """
                INSERT INTO article_revisions (source_table, article_id, version, title, content, meta_json, editor_email, created_at)
                VALUES ('qimen_articles', ?, 1, ?, ?, ?, ?, ?)
                """,
                (aid, title[:240], content, json.dumps({"verse": verse, "nature_type": nature_type}, ensure_ascii=False), editor_email, now),
            )
            row = conn.execute("SELECT * FROM qimen_articles WHERE id = ?", (aid,)).fetchone()
            return dict(row)
    finally:
        conn.close()


def update_qimen_article(article_id: int, payload: Dict[str, Any], author_name: str, editor_email: str = "") -> Optional[Dict[str, Any]]:
    expected_version = payload.get("expected_version")
    now = _now_iso()
    conn = _db_manager.get_articles_connection()
    try:
        with conn:
            cur = conn.cursor()
            current = cur.execute("SELECT * FROM qimen_articles WHERE id = ? AND deleted_at IS NULL LIMIT 1", (int(article_id),)).fetchone()
            if not current:
                return None
            cur_ver = int(current["version"] or 1)
            if expected_version is not None and int(expected_version) != cur_ver:
                raise CmsVersionConflictError(cur_ver)

            name = str(payload.get("name") if "name" in payload else current["name"]).strip()[:120]
            title = str(payload.get("title") if "title" in payload else current["title"]).strip()[:240]
            slug = article_slug(payload.get("slug") or current["slug"] or title)
            group_name = str(payload.get("group_name") if "group_name" in payload else current["group_name"]).strip()[:80]
            nature_type = str(payload.get("nature_type") if "nature_type" in payload else current["nature_type"]).strip()[:160]
            months = str(payload.get("months") if "months" in payload else current["months"]).strip()[:160]
            focus = str(payload.get("focus") if "focus" in payload else current["focus"]).strip()[:240]
            verse = str(payload.get("verse") if "verse" in payload else current["verse"]).strip()[:4000]
            intro = str(payload.get("intro") if "intro" in payload else current["intro"]).strip()[:2000]
            content = str(payload.get("content") if "content" in payload else current["content"]).strip()
            cover_image = str(payload.get("cover_image") if "cover_image" in payload else (current["cover_image"] or "")).strip()[:1000] or None
            status = "published" if (payload.get("status") or current["status"]) == "published" else "draft"
            published_at = current["published_at"] or (now if status == "published" else None)
            next_ver = cur_ver + 1

            cur.execute(
                """
                UPDATE qimen_articles
                SET slug = ?, name = ?, title = ?, group_name = ?, nature_type = ?, months = ?, focus = ?,
                    verse = ?, intro = ?, content = ?, cover_image = ?, author = ?, status = ?,
                    version = ?, published_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    slug, name, title, group_name, nature_type, months, focus, verse, intro, content,
                    cover_image, str(author_name or current["author"])[:120], status, next_ver,
                    published_at, now, int(article_id),
                ),
            )
            cur.execute(
                """
                INSERT INTO article_revisions (source_table, article_id, version, title, content, meta_json, editor_email, created_at)
                VALUES ('qimen_articles', ?, ?, ?, ?, ?, ?, ?)
                """,
                (int(article_id), next_ver, title, content, json.dumps({"verse": verse, "nature_type": nature_type}, ensure_ascii=False), editor_email, now),
            )
            row = conn.execute("SELECT * FROM qimen_articles WHERE id = ?", (int(article_id),)).fetchone()
            return dict(row)
    finally:
        conn.close()


def delete_qimen_article(article_id: int) -> bool:
    now = _now_iso()
    conn = _db_manager.get_articles_connection()
    try:
        with conn:
            cur = conn.execute("UPDATE qimen_articles SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", (now, now, int(article_id)))
            return cur.rowcount > 0
    finally:
        conn.close()


# ==============================================================================
# 2. CHUYÊN MỤC PHẬT PHÁP ỨNG DỤNG (`buddhism_articles` trong `buddhism.db`)
# ==============================================================================

def list_buddhism_articles(include_drafts: bool = False, search: str = "", sub_category: str = "") -> List[Dict[str, Any]]:
    where = ["deleted_at IS NULL"]
    params: List[Any] = []
    if not include_drafts:
        where.append("status = 'published'")
    if sub_category and sub_category != "all":
        where.append("COALESCE(sub_category, 'Chia sẻ') = ?")
        params.append(sub_category.strip())
    if search:
        q = f"%{search.strip()}%"
        where.append("(title LIKE ? OR slug LIKE ? OR excerpt LIKE ? OR COALESCE(source_ref, '') LIKE ?)")
        params.extend([q, q, q, q])
    conn = _db_manager.get_buddhism_connection()
    try:
        rows = conn.execute(
            f"""
            SELECT id, slug, title, category, COALESCE(sub_category, 'Chia sẻ') AS sub_category,
                   COALESCE(source_ref, '') AS source_ref, author, excerpt, content, content_html,
                   cover_image, meta_json, status, COALESCE(version, 1) AS version,
                   published_at, created_at, updated_at
            FROM buddhism_articles
            WHERE {' AND '.join(where)}
            ORDER BY COALESCE(published_at, updated_at, created_at) DESC, id DESC
            """,
            tuple(params),
        ).fetchall()
        results = []
        for r in rows:
            d = dict(r)
            if not d.get("content") and d.get("content_html"):
                d["content"] = d["content_html"]
            results.append(d)
        return results
    finally:
        conn.close()


def get_buddhism_article_by_slug(slug: str, include_drafts: bool = False) -> Optional[Dict[str, Any]]:
    where = "slug = ? AND deleted_at IS NULL" + ("" if include_drafts else " AND status = 'published'")
    conn = _db_manager.get_buddhism_connection()
    try:
        row = conn.execute(f"SELECT * FROM buddhism_articles WHERE {where} LIMIT 1", (slug.strip(),)).fetchone()
        if not row:
            return None
        d = dict(row)
        if not d.get("content") and d.get("content_html"):
            d["content"] = d["content_html"]
        return d
    finally:
        conn.close()


def create_buddhism_article(payload: Dict[str, Any], author_name: str, editor_email: str = "") -> Dict[str, Any]:
    title = str(payload.get("title") or "").strip()[:240]
    excerpt = str(payload.get("excerpt") or "").strip()[:600]
    content = str(payload.get("content") or "").strip()
    slug = article_slug(payload.get("slug") or title)
    if not title or not slug or not content:
        raise ValueError("Cần nhập tiêu đề và nội dung bài viết Phật Pháp.")
    if len(content) > 1_000_000:
        raise OverflowError("Nội dung bài viết quá dài (tối đa 1.000.000 ký tự).")

    sub_category = str(payload.get("sub_category") or "Chia sẻ").strip()[:60]
    source_ref = str(payload.get("source_ref") or "").strip()[:200]
    cover_image = str(payload.get("cover_image") or "").strip()[:1000] or None
    status = "published" if payload.get("status") == "published" else "draft"
    now = _now_iso()
    published_at = now if status == "published" else None

    conn = _db_manager.get_buddhism_connection()
    try:
        with conn:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO buddhism_articles
                    (slug, title, category, sub_category, source_ref, author, excerpt, content, content_html,
                     cover_image, status, version, published_at, created_at, updated_at)
                VALUES (?, ?, 'Phật pháp', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                """,
                (
                    slug, title, sub_category, source_ref, str(author_name or "Tử Vi Hồng Ân")[:120],
                    excerpt, content, content, cover_image, status, published_at, now, now,
                ),
            )
            aid = int(cur.lastrowid)
            row = conn.execute("SELECT * FROM buddhism_articles WHERE id = ?", (aid,)).fetchone()
            return dict(row)
    finally:
        conn.close()


def update_buddhism_article(article_id: int, payload: Dict[str, Any], author_name: str, editor_email: str = "") -> Optional[Dict[str, Any]]:
    expected_version = payload.get("expected_version")
    now = _now_iso()
    conn = _db_manager.get_buddhism_connection()
    try:
        with conn:
            cur = conn.cursor()
            current = cur.execute("SELECT * FROM buddhism_articles WHERE id = ? AND deleted_at IS NULL LIMIT 1", (int(article_id),)).fetchone()
            if not current:
                return None
            cur_ver = int(current["version"] or 1)
            if expected_version is not None and int(expected_version) != cur_ver:
                raise CmsVersionConflictError(cur_ver)

            title = str(payload.get("title") if "title" in payload else current["title"]).strip()[:240]
            excerpt = str(payload.get("excerpt") if "excerpt" in payload else (current["excerpt"] or "")).strip()[:600]
            content = str(payload.get("content") if "content" in payload else (current["content"] or "")).strip()
            slug = article_slug(payload.get("slug") or current["slug"] or title)
            if not title or not slug or not content:
                raise ValueError("Cần nhập tiêu đề và nội dung bài viết Phật Pháp.")

            sub_category = str(payload.get("sub_category") if "sub_category" in payload else (current["sub_category"] or "Chia sẻ")).strip()[:60]
            source_ref = str(payload.get("source_ref") if "source_ref" in payload else (current["source_ref"] or "")).strip()[:200]
            cover_image = str(payload.get("cover_image") if "cover_image" in payload else (current["cover_image"] or "")).strip()[:1000] or None
            status = "published" if (payload.get("status") or current["status"]) == "published" else "draft"
            published_at = current["published_at"] or (now if status == "published" else None)
            next_ver = cur_ver + 1

            cur.execute(
                """
                UPDATE buddhism_articles
                SET slug = ?, title = ?, sub_category = ?, source_ref = ?, author = ?, excerpt = ?,
                    content = ?, content_html = ?, cover_image = ?, status = ?, version = ?,
                    published_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    slug, title, sub_category, source_ref, str(author_name or current["author"])[:120],
                    excerpt, content, content, cover_image, status, next_ver, published_at, now, int(article_id),
                ),
            )
            row = conn.execute("SELECT * FROM buddhism_articles WHERE id = ?", (int(article_id),)).fetchone()
            return dict(row)
    finally:
        conn.close()


def delete_buddhism_article(article_id: int) -> bool:
    now = _now_iso()
    conn = _db_manager.get_buddhism_connection()
    try:
        with conn:
            cur = conn.execute("UPDATE buddhism_articles SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", (now, now, int(article_id)))
            return cur.rowcount > 0
    finally:
        conn.close()
