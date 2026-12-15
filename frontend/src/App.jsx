import { useEffect, useMemo, useState } from "react";
import { apiRequest, getToken, setToken } from "./api";

const DEMO_ACCOUNTS = [
  { label: "Reader", email: "reader@lms.local", password: "Reader@123" },
  { label: "Librarian", email: "librarian@lms.local", password: "Lib@123" },
  { label: "Admin", email: "admin@lms.local", password: "Admin@123" },
];

function formatVnd(amount) {
  return `${Number(amount || 0).toLocaleString("vi-VN")} VNĐ`;
}

function statusBadgeClass(status) {
  switch (status) {
    case "PENDING":
      return "badge badge-pending";
    case "BORROWED":
      return "badge badge-borrowed";
    case "RETURNED":
    case "PAID":
      return "badge badge-returned";
    case "UNPAID":
      return "badge badge-unpaid";
    default:
      return "badge";
  }
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [email, setEmail] = useState("reader@lms.local");
  const [password, setPassword] = useState("Reader@123");
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState("books");
  const [categories, setCategories] = useState([]);
  const [books, setBooks] = useState([]);
  const [borrows, setBorrows] = useState([]);
  const [fines, setFines] = useState([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [simReturnDates, setSimReturnDates] = useState({});

  const [newBook, setNewBook] = useState({
    isbn: "",
    title: "",
    author: "",
    category_id: "",
    total_copies: 3,
  });

  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [busyKey, setBusyKey] = useState("");

  const canManage = user && (user.role === "LIBRARIAN" || user.role === "ADMIN");

  const bookMap = useMemo(() => {
    const map = {};
    for (const b of books) map[b.id] = b;
    return map;
  }, [books]);

  const categoryMap = useMemo(() => {
    const map = {};
    for (const c of categories) map[c.id] = c.name;
    return map;
  }, [categories]);

  function notifySuccess(msg) {
    setErrorMsg("");
    setSuccessMsg(msg);
  }

  function notifyError(err) {
    setSuccessMsg("");
    setErrorMsg(err?.message || "Đã xảy ra lỗi");
  }

  async function loadCatalog(q = searchQuery, catId = selectedCategory) {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (catId) params.set("category_id", catId);
    const queryStr = params.toString() ? `?${params.toString()}` : "";

    const [catsData, booksData] = await Promise.all([
      apiRequest("/categories"),
      apiRequest(`/books${queryStr}`),
    ]);
    setCategories(catsData);
    setBooks(booksData);
    if (catsData.length > 0 && !newBook.category_id) {
      setNewBook((prev) => ({ ...prev, category_id: String(catsData[0].id) }));
    }
  }

  async function loadPrivateData() {
    const [borrowsData, finesData] = await Promise.all([
      apiRequest("/borrows"),
      apiRequest("/fines"),
    ]);
    setBorrows(borrowsData);
    setFines(finesData);
  }

  useEffect(() => {
    async function init() {
      const token = getToken();
      if (!token) {
        setCheckingAuth(false);
        return;
      }
      try {
        const me = await apiRequest("/auth/me", { token });
        setUser(me);
        await Promise.all([loadCatalog("", ""), loadPrivateData()]);
      } catch {
        setToken(null);
        setUser(null);
      } finally {
        setCheckingAuth(false);
      }
    }
    init();
  }, []);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthLoading(true);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const data = await apiRequest("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      setToken(data.access_token);
      setUser(data.user);
      setActiveTab("books");
      await Promise.all([loadCatalog("", ""), loadPrivateData()]);
      notifySuccess(`Đăng nhập thành công (${data.user.full_name} - ${data.user.role})`);
    } catch (err) {
      notifyError(err);
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setBorrows([]);
    setFines([]);
    setSuccessMsg("");
    setErrorMsg("");
  }

  async function handleFilterSubmit(e) {
    e.preventDefault();
    try {
      await loadCatalog(searchQuery, selectedCategory);
    } catch (err) {
      notifyError(err);
    }
  }

  async function handleCreateBook(e) {
    e.preventDefault();
    setBusyKey("create-book");
    try {
      await apiRequest("/books", {
        method: "POST",
        body: {
          isbn: newBook.isbn,
          title: newBook.title,
          author: newBook.author,
          category_id: Number(newBook.category_id),
          total_copies: Number(newBook.total_copies),
        },
      });
      setNewBook((prev) => ({
        ...prev,
        isbn: "",
        title: "",
        author: "",
        total_copies: 3,
      }));
      await loadCatalog();
      notifySuccess("Đã thêm đầu sách mới vào thư viện");
    } catch (err) {
      notifyError(err);
    } finally {
      setBusyKey("");
    }
  }

  async function handleBorrowBook(bookId) {
    setBusyKey(`borrow-${bookId}`);
    try {
      await apiRequest("/borrows", {
        method: "POST",
        body: { book_id: bookId },
      });
      await Promise.all([loadCatalog(), loadPrivateData()]);
      notifySuccess("Đã gửi yêu cầu mượn sách (trạng thái PENDING)");
    } catch (err) {
      notifyError(err);
    } finally {
      setBusyKey("");
    }
  }

  async function handleApproveBorrow(recordId) {
    setBusyKey(`approve-${recordId}`);
    try {
      await apiRequest(`/borrows/${recordId}/approve`, {
        method: "POST",
        body: { loan_days: 14 },
      });
      await Promise.all([loadCatalog(), loadPrivateData()]);
      notifySuccess(`Đã duyệt phiếu mượn #${recordId}`);
    } catch (err) {
      notifyError(err);
    } finally {
      setBusyKey("");
    }
  }

  async function handleReturnBorrow(recordId) {
    setBusyKey(`return-${recordId}`);
    try {
      const simDate = simReturnDates[recordId] || null;
      const updated = await apiRequest(`/borrows/${recordId}/return`, {
        method: "POST",
        body: { simulated_return_date: simDate || null },
      });
      await Promise.all([loadCatalog(), loadPrivateData()]);
      if (updated.fine) {
        notifySuccess(
          `Đã trả sách #${recordId} — Trễ ${updated.fine.overdue_days} ngày, phát sinh phạt ${formatVnd(updated.fine.amount)}`
        );
      } else {
        notifySuccess(`Đã trả sách #${recordId} đúng hạn, không phát sinh phạt`);
      }
    } catch (err) {
      notifyError(err);
    } finally {
      setBusyKey("");
    }
  }

  async function handlePayFine(fineId) {
    setBusyKey(`pay-${fineId}`);
    try {
      await apiRequest(`/fines/${fineId}/pay`, { method: "POST" });
      await loadPrivateData();
      notifySuccess(`Đã cập nhật khoản phạt #${fineId} sang PAID`);
    } catch (err) {
      notifyError(err);
    } finally {
      setBusyKey("");
    }
  }

  if (checkingAuth) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <p className="muted">Đang kiểm tra phiên đăng nhập...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <span className="login-badge">IT Project Management • LMS</span>
          <h1>Hệ Thống Quản Lý Thư Viện</h1>
          <p className="muted">Đăng nhập để truy cập theo phân quyền READER, LIBRARIAN hoặc ADMIN.</p>

          {errorMsg && <div className="alert alert-error" style={{ marginTop: 14 }}>{errorMsg}</div>}

          <form className="form-stack" onSubmit={handleLogin}>
            <div className="field">
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Mật khẩu</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={authLoading}>
              {authLoading ? "Đang đăng nhập..." : "Đăng nhập"}
            </button>
          </form>

          <div className="demo-box">
            <div className="demo-title">Điền nhanh tài khoản mẫu (nhấn rồi bấm Đăng nhập):</div>
            <div className="demo-actions">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.label}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.password);
                  }}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const totalAvailable = books.reduce((sum, b) => sum + b.available_copies, 0);
  const unpaidAmount = fines
    .filter((f) => f.paid_status === "UNPAID")
    .reduce((sum, f) => sum + f.amount, 0);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">LMS</div>
          <div>
            <div className="brand-title">Library Management System</div>
            <div className="muted">Phạt trễ hạn tự động: 5.000 VNĐ / ngày</div>
          </div>
        </div>

        <div className="user-bar">
          <span>
            Xin chào, <strong>{user.full_name}</strong>
          </span>
          <span className="role-pill">{user.role}</span>
          <button className="btn btn-secondary btn-sm" onClick={handleLogout}>
            Đăng xuất
          </button>
        </div>
      </header>

      <main className="container">
        <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Đầu sách hiện có</div>
            <div className="stat-value">{books.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Bản sách khả dụng</div>
            <div className="stat-value">{totalAvailable}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Phiếu mượn</div>
            <div className="stat-value">{borrows.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Tiền phạt chưa thanh toán</div>
            <div className="stat-value">{formatVnd(unpaidAmount)}</div>
          </div>
        </section>

        {errorMsg && <div className="alert alert-error">{errorMsg}</div>}
        {successMsg && <div className="alert alert-success">{successMsg}</div>}

        <div className="tabs">
          <button
            className={`tab-btn ${activeTab === "books" ? "active" : ""}`}
            onClick={() => setActiveTab("books")}
          >
            Danh mục & Sách
          </button>
          <button
            className={`tab-btn ${activeTab === "borrows" ? "active" : ""}`}
            onClick={() => setActiveTab("borrows")}
          >
            Mượn / Trả sách ({borrows.length})
          </button>
          <button
            className={`tab-btn ${activeTab === "fines" ? "active" : ""}`}
            onClick={() => setActiveTab("fines")}
          >
            Tiền phạt ({fines.length})
          </button>
        </div>

        {activeTab === "books" && (
          <section className="panel">
            {canManage && (
              <form className="add-book-grid" onSubmit={handleCreateBook}>
                <div className="field">
                  <label>ISBN</label>
                  <input
                    placeholder="978-604-001-099"
                    value={newBook.isbn}
                    onChange={(e) => setNewBook({ ...newBook, isbn: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label>Tên sách</label>
                  <input
                    placeholder="Nhập tên sách"
                    value={newBook.title}
                    onChange={(e) => setNewBook({ ...newBook, title: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label>Tác giả</label>
                  <input
                    placeholder="Tên tác giả"
                    value={newBook.author}
                    onChange={(e) => setNewBook({ ...newBook, author: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label>Danh mục</label>
                  <select
                    value={newBook.category_id}
                    onChange={(e) => setNewBook({ ...newBook, category_id: e.target.value })}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Số bản</label>
                  <input
                    type="number"
                    min="1"
                    value={newBook.total_copies}
                    onChange={(e) => setNewBook({ ...newBook, total_copies: e.target.value })}
                    required
                  />
                </div>
                <div className="field" style={{ justifyContent: "flex-end" }}>
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={busyKey === "create-book"}
                  >
                    {busyKey === "create-book" ? "Đang lưu..." : "+ Thêm sách"}
                  </button>
                </div>
              </form>
            )}

            <form className="toolbar" onSubmit={handleFilterSubmit}>
              <div className="filters">
                <input
                  placeholder="Tìm theo tên sách hoặc tác giả..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  <option value="">Tất cả danh mục</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button className="btn btn-secondary" type="submit">
                  Lọc sách
                </button>
              </div>
            </form>

            <div className="books-grid">
              {books.map((book) => (
                <article key={book.id} className="book-card">
                  <div>
                    <span className="badge badge-borrowed">
                      {categoryMap[book.category_id] || "Danh mục"}
                    </span>
                    <h3 className="book-title">{book.title}</h3>
                    <div className="book-meta">Tác giả: {book.author}</div>
                    <div className="book-meta">ISBN: {book.isbn}</div>
                  </div>

                  <div className="book-footer">
                    <span className="book-meta">
                      Còn <strong>{book.available_copies}</strong> / {book.total_copies} bản
                    </span>
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={book.available_copies <= 0 || busyKey === `borrow-${book.id}`}
                      onClick={() => handleBorrowBook(book.id)}
                    >
                      {busyKey === `borrow-${book.id}`
                        ? "Đang gửi..."
                        : book.available_copies > 0
                        ? "Mượn sách"
                        : "Hết sách"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeTab === "borrows" && (
          <section className="panel">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã phiếu</th>
                    <th>Sách</th>
                    <th>User ID</th>
                    <th>Ngày mượn</th>
                    <th>Hạn trả</th>
                    <th>Ngày trả</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {borrows.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="muted">
                        Chưa có phiếu mượn nào.
                      </td>
                    </tr>
                  ) : (
                    borrows.map((r) => (
                      <tr key={r.id}>
                        <td>#{r.id}</td>
                        <td>{bookMap[r.book_id]?.title || `Book #${r.book_id}`}</td>
                        <td>{r.user_id}</td>
                        <td>{r.borrow_date || "-"}</td>
                        <td>{r.due_date || "-"}</td>
                        <td>{r.return_date || "-"}</td>
                        <td>
                          <span className={statusBadgeClass(r.status)}>{r.status}</span>
                        </td>
                        <td>
                          {canManage && r.status === "PENDING" && (
                            <button
                              className="btn btn-success btn-sm"
                              disabled={busyKey === `approve-${r.id}`}
                              onClick={() => handleApproveBorrow(r.id)}
                            >
                              Duyệt phiếu
                            </button>
                          )}

                          {canManage && r.status === "BORROWED" && (
                            <div className="return-inline">
                              <input
                                type="date"
                                title="Ngày trả giả lập (để trống = hôm nay)"
                                value={simReturnDates[r.id] || ""}
                                onChange={(e) =>
                                  setSimReturnDates((prev) => ({
                                    ...prev,
                                    [r.id]: e.target.value,
                                  }))
                                }
                              />
                              <button
                                className="btn btn-primary btn-sm"
                                disabled={busyKey === `return-${r.id}`}
                                onClick={() => handleReturnBorrow(r.id)}
                              >
                                Trả sách
                              </button>
                            </div>
                          )}

                          {(!canManage || (r.status !== "PENDING" && r.status !== "BORROWED")) && (
                            <span className="muted">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === "fines" && (
          <section className="panel">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã phạt</th>
                    <th>Mã phiếu</th>
                    <th>Số ngày trễ</th>
                    <th>Thành tiền</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {fines.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="muted">
                        Chưa có khoản phạt nào.
                      </td>
                    </tr>
                  ) : (
                    fines.map((f) => (
                      <tr key={f.id}>
                        <td>#{f.id}</td>
                        <td>#{f.borrow_record_id}</td>
                        <td>{f.overdue_days} ngày</td>
                        <td>
                          <strong>{formatVnd(f.amount)}</strong>
                        </td>
                        <td>
                          <span className={statusBadgeClass(f.paid_status)}>{f.paid_status}</span>
                        </td>
                        <td>
                          {canManage && f.paid_status === "UNPAID" ? (
                            <button
                              className="btn btn-success btn-sm"
                              disabled={busyKey === `pay-${f.id}`}
                              onClick={() => handlePayFine(f.id)}
                            >
                              Xác nhận thanh toán
                            </button>
                          ) : (
                            <span className="muted">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
