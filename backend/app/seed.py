from sqlalchemy.orm import Session
from .models import User, Category, Book
from .auth import hash_password


def seed_data(db: Session) -> None:
    users_seed = [
        {
            "full_name": "System Admin",
            "email": "admin@lms.local",
            "password_hash": hash_password("Admin@123"),
            "role": "ADMIN",
        },
        {
            "full_name": "Thủ Thư Chính",
            "email": "librarian@lms.local",
            "password_hash": hash_password("Lib@123"),
            "role": "LIBRARIAN",
        },
        {
            "full_name": "Nguyễn Minh Độc Giả",
            "email": "reader@lms.local",
            "password_hash": hash_password("Reader@123"),
            "role": "READER",
        },
    ]

    for u in users_seed:
        exists = db.query(User).filter(User.email == u["email"]).first()
        if not exists:
            db.add(User(**u))

    categories_seed = [
        "Công nghệ thông tin",
        "Quản trị dự án",
        "Kinh tế & Quản lý",
    ]
    category_map: dict[str, Category] = {}

    for name in categories_seed:
        cat = db.query(Category).filter(Category.name == name).first()
        if not cat:
            cat = Category(name=name)
            db.add(cat)
            db.flush()
        category_map[name] = cat

    books_seed = [
        {
            "isbn": "978-604-001-001",
            "title": "Quản Trị Dự Án Phần Mềm Hiện Đại",
            "author": "Trần Văn Nam",
            "category_id": category_map["Quản trị dự án"].id,
            "total_copies": 5,
            "available_copies": 5,
        },
        {
            "isbn": "978-604-001-002",
            "title": "Kiến Trúc Hệ Thống & Cơ Sở Dữ Liệu",
            "author": "Lê Hoàng Anh",
            "category_id": category_map["Công nghệ thông tin"].id,
            "total_copies": 3,
            "available_copies": 3,
        },
        {
            "isbn": "978-604-001-003",
            "title": "Tư Duy Hệ Thống Trong Tổ Chức",
            "author": "Phạm Thu Hà",
            "category_id": category_map["Kinh tế & Quản lý"].id,
            "total_copies": 4,
            "available_copies": 4,
        },
    ]

    for b in books_seed:
        exists = db.query(Book).filter(Book.isbn == b["isbn"]).first()
        if not exists:
            db.add(Book(**b))

    db.commit()