from datetime import date
from pydantic import BaseModel, ConfigDict


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class BookCreate(BaseModel):
    isbn: str
    title: str
    author: str
    category_id: int
    total_copies: int = 1


class BookOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    isbn: str
    title: str
    author: str
    category_id: int
    total_copies: int
    available_copies: int


class BorrowRequestCreate(BaseModel):
    book_id: int


class ApproveBorrowRequest(BaseModel):
    loan_days: int = 14


class ReturnBookRequest(BaseModel):
    simulated_return_date: date | None = None


class FineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    borrow_record_id: int
    overdue_days: int
    amount: int
    paid_status: str


class BorrowRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    book_id: int
    borrow_date: date | None
    due_date: date | None
    return_date: date | None
    status: str
    fine: FineOut | None = None