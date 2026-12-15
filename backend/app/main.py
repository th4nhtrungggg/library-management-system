from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import User, Category, Book, BorrowRecord, Fine
from .schemas import (
    LoginRequest,
    TokenResponse,
    UserOut,
    CategoryOut,
    BookCreate,
    BookOut,
    BorrowRequestCreate,
    ApproveBorrowRequest,
    ReturnBookRequest,
    FineOut,
    BorrowRecordOut,
)
from .auth import verify_password, create_access_token, get_current_user, require_roles
from .service import request_borrow_book, approve_borrow_record, return_borrow_record
from .seed import seed_data

app = FastAPI(title="Library Management System API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = next(get_db())
    try:
        seed_data(db)
    finally:
        db.close()


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không đúng",
        )
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@app.get("/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@app.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    return db.query(Category).order_by(Category.id).all()


@app.get("/books", response_model=list[BookOut])
def list_books(
    q: str | None = None,
    category_id: int | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(Book)
    if category_id:
        query = query.filter(Book.category_id == category_id)
    if q:
        like_q = f"%{q.strip()}%"
        query = query.filter((Book.title.ilike(like_q)) | (Book.author.ilike(like_q)))
    return query.order_by(Book.id).all()


@app.post("/books", response_model=BookOut, status_code=status.HTTP_201_CREATED)
def create_book(
    payload: BookCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("LIBRARIAN", "ADMIN")),
):
    if payload.total_copies < 1:
        raise HTTPException(status_code=400, detail="total_copies phải >= 1")
    existing = db.query(Book).filter(Book.isbn == payload.isbn).first()
    if existing:
        raise HTTPException(status_code=400, detail="ISBN đã tồn tại")

    category = db.query(Category).filter(Category.id == payload.category_id).first()
    if not category:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục")

    book = Book(
        isbn=payload.isbn.strip(),
        title=payload.title.strip(),
        author=payload.author.strip(),
        category_id=payload.category_id,
        total_copies=payload.total_copies,
        available_copies=payload.total_copies,
    )
    db.add(book)
    db.commit()
    db.refresh(book)
    return book


@app.post("/borrows", response_model=BorrowRecordOut, status_code=status.HTTP_201_CREATED)
def create_borrow(
    payload: BorrowRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("READER", "LIBRARIAN", "ADMIN")),
):
    return request_borrow_book(db, user_id=current_user.id, book_id=payload.book_id)


@app.get("/borrows", response_model=list[BorrowRecordOut])
def list_borrows(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(BorrowRecord)
    if current_user.role == "READER":
        query = query.filter(BorrowRecord.user_id == current_user.id)
    return query.order_by(BorrowRecord.id.desc()).all()


@app.post("/borrows/{record_id}/approve", response_model=BorrowRecordOut)
def approve_borrow(
    record_id: int,
    payload: ApproveBorrowRequest = ApproveBorrowRequest(),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("LIBRARIAN", "ADMIN")),
):
    return approve_borrow_record(db, record_id=record_id, loan_days=payload.loan_days)


@app.post("/borrows/{record_id}/return", response_model=BorrowRecordOut)
def return_borrow(
    record_id: int,
    payload: ReturnBookRequest = ReturnBookRequest(),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("LIBRARIAN", "ADMIN")),
):
    return return_borrow_record(
        db,
        record_id=record_id,
        simulated_return_date=payload.simulated_return_date,
    )


@app.get("/fines", response_model=list[FineOut])
def list_fines(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Fine).join(BorrowRecord)
    if current_user.role == "READER":
        query = query.filter(BorrowRecord.user_id == current_user.id)
    return query.order_by(Fine.id.desc()).all()


@app.post("/fines/{fine_id}/pay", response_model=FineOut)
def pay_fine(
    fine_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("LIBRARIAN", "ADMIN")),
):
    fine = db.query(Fine).filter(Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Không tìm thấy khoản phạt")
    fine.paid_status = "PAID"
    db.commit()
    db.refresh(fine)
    return fine