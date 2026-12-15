from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Date, ForeignKey, CheckConstraint
from sqlalchemy.orm import relationship
from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(150), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False)  # READER | LIBRARIAN | ADMIN


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    books = relationship("Book", back_populates="category")


class Book(Base):
    __tablename__ = "books"
    __table_args__ = (
        CheckConstraint("total_copies >= 1", name="chk_total_copies_positive"),
        CheckConstraint("available_copies >= 0", name="chk_available_non_negative"),
        CheckConstraint("available_copies <= total_copies", name="chk_available_le_total"),
    )

    id = Column(Integer, primary_key=True, index=True)
    isbn = Column(String(40), unique=True, nullable=False)
    title = Column(String(200), nullable=False)
    author = Column(String(150), nullable=False)
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=False)
    total_copies = Column(Integer, nullable=False, default=1)
    available_copies = Column(Integer, nullable=False, default=1)

    category = relationship("Category", back_populates="books")


class BorrowRecord(Base):
    __tablename__ = "borrow_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    book_id = Column(Integer, ForeignKey("books.id"), nullable=False)
    borrow_date = Column(Date, nullable=True)
    due_date = Column(Date, nullable=True)
    return_date = Column(Date, nullable=True)
    status = Column(String(20), nullable=False, default="PENDING")  # PENDING | BORROWED | RETURNED
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User")
    book = relationship("Book")
    fine = relationship("Fine", back_populates="borrow_record", uselist=False)


class Fine(Base):
    __tablename__ = "fines"

    id = Column(Integer, primary_key=True, index=True)
    borrow_record_id = Column(Integer, ForeignKey("borrow_records.id"), unique=True, nullable=False)
    overdue_days = Column(Integer, nullable=False)
    amount = Column(Integer, nullable=False)
    paid_status = Column(String(20), nullable=False, default="UNPAID")  # UNPAID | PAID

    borrow_record = relationship("BorrowRecord", back_populates="fine")