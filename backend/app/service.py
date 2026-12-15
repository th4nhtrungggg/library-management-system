from datetime import date, timedelta
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from .models import Book, BorrowRecord, Fine

FINE_PER_DAY = 5000
DEFAULT_LOAN_DAYS = 14


def request_borrow_book(db: Session, user_id: int, book_id: int) -> BorrowRecord:
    book = db.query(Book).filter(Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sách")
    if book.available_copies <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sách hiện đã hết bản có sẵn trong kho",
        )

    existing_active = (
        db.query(BorrowRecord)
        .filter(
            BorrowRecord.user_id == user_id,
            BorrowRecord.book_id == book_id,
            BorrowRecord.status.in_(["PENDING", "BORROWED"]),
        )
        .first()
    )
    if existing_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bạn đang có yêu cầu hoặc lượt mượn đang hoạt động cho cuốn sách này",
        )

    record = BorrowRecord(
        user_id=user_id,
        book_id=book_id,
        status="PENDING",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def approve_borrow_record(
    db: Session,
    record_id: int,
    loan_days: int = DEFAULT_LOAN_DAYS,
) -> BorrowRecord:
    record = db.query(BorrowRecord).filter(BorrowRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phiếu mượn")
    if record.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Chỉ có thể duyệt phiếu ở trạng thái PENDING (hiện tại: {record.status})",
        )

    book = db.query(Book).filter(Book.id == record.book_id).with_for_update().first()
    if not book or book.available_copies <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không đủ bản sách khả dụng để duyệt mượn",
        )

    today = date.today()
    book.available_copies -= 1
    record.status = "BORROWED"
    record.borrow_date = today
    record.due_date = today + timedelta(days=loan_days)

    db.commit()
    db.refresh(record)
    return record


def return_borrow_record(
    db: Session,
    record_id: int,
    simulated_return_date: date | None = None,
) -> BorrowRecord:
    record = db.query(BorrowRecord).filter(BorrowRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phiếu mượn")
    if record.status != "BORROWED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Chỉ có thể trả sách cho phiếu đang BORROWED (hiện tại: {record.status})",
        )

    book = db.query(Book).filter(Book.id == record.book_id).with_for_update().first()
    actual_return = simulated_return_date or date.today()

    record.return_date = actual_return
    record.status = "RETURNED"

    if book and book.available_copies < book.total_copies:
        book.available_copies += 1

    if record.due_date and actual_return > record.due_date:
        overdue_days = (actual_return - record.due_date).days
        fine_amount = overdue_days * FINE_PER_DAY
        if record.fine is None:
            fine = Fine(
                borrow_record_id=record.id,
                overdue_days=overdue_days,
                amount=fine_amount,
                paid_status="UNPAID",
            )
            db.add(fine)
        else:
            record.fine.overdue_days = overdue_days
            record.fine.amount = fine_amount

    db.commit()
    db.refresh(record)
    return record