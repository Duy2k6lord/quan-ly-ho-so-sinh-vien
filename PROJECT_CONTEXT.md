# PROJECT_CONTEXT.md

## Tổng quan dự án

- **Tên dự án:** Ứng dụng web quản lý hồ sơ sinh viên
- **Công nghệ:** HTML, CSS, JavaScript thuần (Vanilla JS) và Supabase (PostgreSQL, Supabase Auth, Supabase Storage).
- **Mục tiêu:** Quản lý hồ sơ sinh viên và giấy tờ đính kèm; cung cấp quyền truy cập phù hợp cho quản trị viên, cán bộ quản lý và sinh viên.

## Vai trò và quyền hạn

### `admin` — Quản trị viên

- Quản lý tài khoản người dùng.
- Phân quyền người dùng.
- Toàn quyền quản trị hệ thống.

### `staff` — Cán bộ quản lý

- Thêm, sửa, xem và tìm kiếm hồ sơ sinh viên.
- Cập nhật giấy tờ đính kèm và trạng thái hồ sơ.
- Xem thống kê hồ sơ.

### `student` — Sinh viên

- Đăng nhập để xem thông tin cá nhân và tình trạng hồ sơ của chính mình.
- Chỉ có quyền xem; không được sửa thông tin hay hồ sơ.
- Không được truy cập hồ sơ của sinh viên khác.

## Dữ liệu hồ sơ sinh viên

Mỗi hồ sơ sinh viên sử dụng các trường sau:

| Trường | Ý nghĩa / quy tắc |
| --- | --- |
| `student_code` | Mã sinh viên; phải duy nhất. |
| `full_name` | Họ và tên đầy đủ. |
| `dob` | Ngày sinh. |
| `gender` | Giới tính. |
| `phone` | Số điện thoại. |
| `email` | Địa chỉ email. |
| `address` | Địa chỉ. |
| `class_name` | Lớp học. |
| `major` | Ngành học. |
| `cohort` | Khóa học. |
| `avatar_url` | Đường dẫn ảnh đại diện. |
| `profile_status` | Trạng thái hồ sơ; chỉ nhận một trong các giá trị bên dưới. |

Các giá trị hợp lệ của `profile_status`:

- `complete` — Đầy đủ.
- `incomplete` — Chưa đầy đủ.
- `pending_supplement` — Cần bổ sung.

## Giới hạn phạm vi

Dự án chỉ tập trung vào quản lý hồ sơ sinh viên và giấy tờ liên quan. Không xây dựng các chức năng quản lý điểm, học phí, thời khóa biểu hoặc ký túc xá.

## Quy ước triển khai

- Giao diện hiện đại, sạch sẽ và responsive trên các kích thước màn hình.
- Dùng HTML, CSS và Vanilla JS; không đưa framework frontend vào nếu chưa có yêu cầu mới.
- Tách cấu hình Supabase khỏi nghiệp vụ tại `js/supabase-config.js`.
- Tổ chức mã JavaScript nghiệp vụ thành các tệp riêng trong `js/` theo chức năng.
- Đặt stylesheet trong `css/` và tài nguyên tĩnh như ảnh, biểu tượng trong `assets/`.
- Kiểm tra quyền ở cả giao diện và chính sách bảo mật phía Supabase; không xem việc ẩn thành phần giao diện là biện pháp phân quyền đủ.
- Sinh viên chỉ được đọc hồ sơ gắn với tài khoản của chính mình. Các thao tác ghi phải tuân theo vai trò và chính sách truy cập đã định.

## Cấu trúc thư mục dự kiến

```text
.
├── PROJECT_CONTEXT.md
├── index.html              # Trang chính / điểm vào ứng dụng
├── login.html              # Đăng nhập
├── student-portal.html     # Cổng tra cứu hồ sơ dành cho sinh viên
├── css/
│   └── (các tệp CSS theo trang hoặc thành phần)
├── js/
│   ├── supabase-config.js  # Cấu hình và khởi tạo Supabase
│   └── (các tệp JavaScript xử lý nghiệp vụ)
└── assets/
    └── (ảnh, biểu tượng và tài nguyên tĩnh)
```

## Trạng thái triển khai hiện tại

- Giao diện đăng nhập, quản lý hồ sơ và cổng sinh viên đã được triển khai bằng HTML/CSS/Vanilla JS.
- js/staff-dashboard.js tải dữ liệu theo trang từ Supabase; tìm kiếm, lọc và thống kê được lấy từ database.
- Cán bộ có thể nhập sinh viên theo CSV; mỗi hồ sơ nhập mới được tạo 4 dòng giấy tờ mặc định ở trạng thái chưa nộp.
- Ghi chú nội bộ được lưu riêng trong student_staff_notes, chỉ admin/staff được phép truy cập theo RLS.
- Admin có thể thêm hoặc tạm ngừng loại giấy tờ; danh mục đang áp dụng được đồng bộ với hồ sơ sinh viên hiện có.
- Trên project Supabase đã khởi tạo trước đó, cần chạy supabase/staff-dashboard-migration.sql và supabase/document-types-migration.sql một lần để tạo bảng ghi chú và policy tương ứng.
- Nhập CSV chỉ tạo hồ sơ sinh viên và giấy tờ mặc định; việc tạo tài khoản Auth, gán vai trò và liên kết profiles.student_id là quy trình riêng.


