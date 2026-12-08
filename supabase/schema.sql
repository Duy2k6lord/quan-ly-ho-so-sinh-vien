-- Khởi tạo schema hồ sơ sinh viên cho Supabase.
-- Chạy trong Supabase SQL Editor bằng vai trò có quyền quản trị.
-- auth.users và schema storage được Supabase cung cấp sẵn.
-- Quy ước Storage: lưu file tại student-files/<student_uuid>/<ten-file>.

BEGIN;

-- 1. Bảng dữ liệu
CREATE TABLE IF NOT EXISTS public.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_code VARCHAR(50) NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    dob DATE,
    gender TEXT,
    phone TEXT,
    email TEXT,
    address TEXT,
    class_name TEXT,
    major TEXT,
    cohort TEXT,
    avatar_url TEXT,
    profile_status TEXT NOT NULL DEFAULT 'incomplete'
        CHECK (profile_status IN ('complete', 'incomplete', 'pending_supplement')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    username TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'student')),
    student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT profiles_student_link_check
        CHECK (role <> 'student' OR student_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.student_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    document_name TEXT NOT NULL,
    file_url TEXT,
    is_submitted BOOLEAN NOT NULL DEFAULT false,
    note TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_staff_notes (
    student_id UUID PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
    note TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.document_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_name TEXT NOT NULL UNIQUE CHECK (btrim(document_name) <> ''),
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.sync_document_type_requirements()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.is_active THEN
        WITH inserted_rows AS (
            INSERT INTO public.student_documents (student_id, document_name, is_submitted)
            SELECT s.id, NEW.document_name, false
            FROM public.students AS s
            WHERE NOT EXISTS (
                SELECT 1 FROM public.student_documents AS d
                WHERE d.student_id = s.id AND d.document_name = NEW.document_name
            )
            RETURNING student_id
        )
        UPDATE public.students AS s
        SET profile_status = 'incomplete'
        FROM inserted_rows AS i
        WHERE s.id = i.student_id AND s.profile_status = 'complete';
    ELSE
        UPDATE public.students AS s
        SET profile_status = 'complete'
        WHERE s.profile_status = 'incomplete'
          AND EXISTS (SELECT 1 FROM public.document_types AS t WHERE t.is_active)
          AND NOT EXISTS (
              SELECT 1 FROM public.document_types AS t
              WHERE t.is_active
                AND NOT EXISTS (
                    SELECT 1 FROM public.student_documents AS d
                    WHERE d.student_id = s.id
                      AND d.document_name = t.document_name
                      AND d.is_submitted = true
                )
          );
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_document_type_requirements() FROM PUBLIC;
DROP TRIGGER IF EXISTS document_types_seed_students_after_insert ON public.document_types;
CREATE TRIGGER document_types_seed_students_after_insert
AFTER INSERT ON public.document_types
FOR EACH ROW EXECUTE FUNCTION public.sync_document_type_requirements();
DROP TRIGGER IF EXISTS document_types_sync_students_after_active_change ON public.document_types;
CREATE TRIGGER document_types_sync_students_after_active_change
AFTER UPDATE OF is_active ON public.document_types
FOR EACH ROW WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active)
EXECUTE FUNCTION public.sync_document_type_requirements();
INSERT INTO public.document_types (document_name, is_active, sort_order)
VALUES
    ('Căn cước công dân', true, 1),
    ('Học bạ THPT', true, 2),
    ('Giấy khai sinh', true, 3),
    ('Bằng tốt nghiệp tạm thời', true, 4)
ON CONFLICT (document_name) DO NOTHING;
CREATE INDEX IF NOT EXISTS student_documents_student_id_idx
    ON public.student_documents(student_id);
CREATE INDEX IF NOT EXISTS profiles_student_id_idx
    ON public.profiles(student_id);

-- Tự cập nhật updated_at khi bản ghi được sửa.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS students_set_updated_at ON public.students;
CREATE TRIGGER students_set_updated_at
BEFORE UPDATE ON public.students
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS student_staff_notes_set_updated_at ON public.student_staff_notes;
CREATE TRIGGER student_staff_notes_set_updated_at
BEFORE UPDATE ON public.student_staff_notes
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS student_documents_set_updated_at ON public.student_documents;
CREATE TRIGGER student_documents_set_updated_at
BEFORE UPDATE ON public.student_documents
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Hàm phân quyền. SECURITY DEFINER cho phép policy tra cứu profiles
-- mà không gây vòng lặp RLS; search_path rỗng và tên bảng được định danh đầy đủ.
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.role
    FROM public.profiles AS p
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active = true
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.student_id
    FROM public.profiles AS p
    WHERE p.id = (SELECT auth.uid())
      AND p.role = 'student'
      AND p.is_active = true
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.owns_student_file(object_name TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'student'
          AND p.is_active = true
          AND p.student_id IS NOT NULL
          AND p.student_id::TEXT = (storage.foldername(object_name))[1]
    );
$$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_app_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_student_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.owns_student_file(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_student_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owns_student_file(TEXT) TO authenticated;

-- 3. Quyền bảng và RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_staff_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_types ENABLE ROW LEVEL SECURITY;

-- Chỉ admin được đọc/thêm/sửa/xóa hồ sơ tài khoản trong profiles.
DROP POLICY IF EXISTS profiles_admin_manage ON public.profiles;
CREATE POLICY profiles_admin_manage
ON public.profiles
FOR ALL TO authenticated
USING ((SELECT public.current_app_role()) = 'admin')
WITH CHECK ((SELECT public.current_app_role()) = 'admin');

-- Admin/staff được đọc, thêm, sửa hồ sơ sinh viên.
-- Sinh viên chỉ được đọc hồ sơ đã liên kết với tài khoản của mình.
DROP POLICY IF EXISTS students_admin_staff_select ON public.students;
CREATE POLICY students_admin_staff_select
ON public.students FOR SELECT TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'));

DROP POLICY IF EXISTS students_admin_staff_insert ON public.students;
CREATE POLICY students_admin_staff_insert
ON public.students FOR INSERT TO authenticated
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

DROP POLICY IF EXISTS students_admin_staff_update ON public.students;
CREATE POLICY students_admin_staff_update
ON public.students FOR UPDATE TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

DROP POLICY IF EXISTS students_student_select_own ON public.students;
CREATE POLICY students_student_select_own
ON public.students FOR SELECT TO authenticated
USING (
    (SELECT public.current_app_role()) = 'student'
    AND id = (SELECT public.current_student_id())
);

-- Admin/staff được đọc, thêm, sửa giấy tờ; sinh viên chỉ được xem giấy tờ của mình.
DROP POLICY IF EXISTS student_documents_admin_staff_select ON public.student_documents;
CREATE POLICY student_documents_admin_staff_select
ON public.student_documents FOR SELECT TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'));

DROP POLICY IF EXISTS student_documents_admin_staff_insert ON public.student_documents;
CREATE POLICY student_documents_admin_staff_insert
ON public.student_documents FOR INSERT TO authenticated
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

DROP POLICY IF EXISTS student_documents_admin_staff_update ON public.student_documents;
CREATE POLICY student_documents_admin_staff_update
ON public.student_documents FOR UPDATE TO authenticated
USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));

DROP POLICY IF EXISTS student_documents_student_select_own ON public.student_documents;
CREATE POLICY student_documents_student_select_own
ON public.student_documents FOR SELECT TO authenticated
USING (
    (SELECT public.current_app_role()) = 'student'
    AND student_id = (SELECT public.current_student_id())
);

-- Chỉ admin/staff xem và sửa ghi chú nội bộ; sinh viên không có policy truy cập.
DROP POLICY IF EXISTS student_staff_notes_admin_staff_select ON public.student_staff_notes;
CREATE POLICY student_staff_notes_admin_staff_select ON public.student_staff_notes FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IN ('admin', 'staff'));
DROP POLICY IF EXISTS student_staff_notes_admin_staff_insert ON public.student_staff_notes;
CREATE POLICY student_staff_notes_admin_staff_insert ON public.student_staff_notes FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));
DROP POLICY IF EXISTS student_staff_notes_admin_staff_update ON public.student_staff_notes;
CREATE POLICY student_staff_notes_admin_staff_update ON public.student_staff_notes FOR UPDATE TO authenticated USING ((SELECT public.current_app_role()) IN ('admin', 'staff')) WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));
-- Danh mục được đọc bởi admin/staff và chỉ admin được thay đổi.
DROP POLICY IF EXISTS document_types_admin_staff_select ON public.document_types;
DROP POLICY IF EXISTS document_types_select_allowed ON public.document_types;
CREATE POLICY document_types_select_allowed ON public.document_types
    FOR SELECT TO authenticated
    USING (
        (SELECT public.current_app_role()) IN ('admin', 'staff')
        OR ((SELECT public.current_app_role()) = 'student' AND is_active = true)
    );
DROP POLICY IF EXISTS document_types_admin_insert ON public.document_types;
CREATE POLICY document_types_admin_insert ON public.document_types
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.current_app_role()) = 'admin');
DROP POLICY IF EXISTS document_types_admin_update ON public.document_types;
CREATE POLICY document_types_admin_update ON public.document_types
    FOR UPDATE TO authenticated
    USING ((SELECT public.current_app_role()) = 'admin')
    WITH CHECK ((SELECT public.current_app_role()) = 'admin');
DROP POLICY IF EXISTS document_types_admin_delete ON public.document_types;
CREATE POLICY document_types_admin_delete ON public.document_types
    FOR DELETE TO authenticated
    USING ((SELECT public.current_app_role()) = 'admin');
-- Cấp đúng quyền SQL cần dùng. RLS tiếp tục quyết định từng dòng.
GRANT SELECT, INSERT, UPDATE ON public.students TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.student_documents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.student_staff_notes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_types TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;

-- 4. Storage bucket riêng tư và policy truy cập object.
INSERT INTO storage.buckets (id, name, public)
VALUES ('student-files', 'student-files', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS student_files_admin_staff_select ON storage.objects;
CREATE POLICY student_files_admin_staff_select
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'student-files'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
);

DROP POLICY IF EXISTS student_files_student_select_own ON storage.objects;
CREATE POLICY student_files_student_select_own
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'student-files'
    AND (SELECT public.owns_student_file(name))
);

-- Chỉ admin/staff được tải file lên. File phải nằm dưới thư mục student UUID.
DROP POLICY IF EXISTS student_files_admin_staff_insert ON storage.objects;
CREATE POLICY student_files_admin_staff_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'student-files'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
    AND EXISTS (
        SELECT 1
        FROM public.students AS s
        WHERE s.id::TEXT = (storage.foldername(name))[1]
    )
);

-- Cho admin/staff thay thế hoặc xóa file trong bucket; sinh viên không có quyền ghi.
DROP POLICY IF EXISTS student_files_admin_staff_update ON storage.objects;
CREATE POLICY student_files_admin_staff_update
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'student-files'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
)
WITH CHECK (
    bucket_id = 'student-files'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
    AND EXISTS (
        SELECT 1
        FROM public.students AS s
        WHERE s.id::TEXT = (storage.foldername(name))[1]
    )
);

DROP POLICY IF EXISTS student_files_admin_staff_delete ON storage.objects;
CREATE POLICY student_files_admin_staff_delete
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'student-files'
    AND (SELECT public.current_app_role()) IN ('admin', 'staff')
);

-- 5. Dữ liệu kiểm thử: 5 sinh viên và 5 giấy tờ.
-- Các UUID mẫu cố định để dễ liên kết dữ liệu khi kiểm thử.
INSERT INTO public.students
    (id, student_code, full_name, dob, gender, phone, email, address,
     class_name, major, cohort, avatar_url, profile_status)
VALUES
    ('10000000-0000-4000-8000-000000000001', 'SV2026001', 'Nguyễn Minh Anh', '2005-02-14', 'Nữ', '0901000001', 'minhanh@example.edu.vn', 'Quận 1, TP. Hồ Chí Minh', 'CNTT-K26A', 'Công nghệ thông tin', 'K26', NULL, 'complete'),
    ('10000000-0000-4000-8000-000000000002', 'SV2026002', 'Trần Quốc Bảo', '2005-07-22', 'Nam', '0901000002', 'quocbao@example.edu.vn', 'Thủ Đức, TP. Hồ Chí Minh', 'CNTT-K26A', 'Công nghệ thông tin', 'K26', NULL, 'incomplete'),
    ('10000000-0000-4000-8000-000000000003', 'SV2026003', 'Lê Thu Hà', '2004-11-03', 'Nữ', '0901000003', 'thuha@example.edu.vn', 'Biên Hòa, Đồng Nai', 'QTKD-K25B', 'Quản trị kinh doanh', 'K25', NULL, 'pending_supplement'),
    ('10000000-0000-4000-8000-000000000004', 'SV2026004', 'Phạm Gia Huy', '2005-04-18', 'Nam', '0901000004', 'giahuy@example.edu.vn', 'Dĩ An, Bình Dương', 'NNA-K26C', 'Ngôn ngữ Anh', 'K26', NULL, 'complete'),
    ('10000000-0000-4000-8000-000000000005', 'SV2026005', 'Võ Khánh Linh', '2004-09-09', 'Nữ', '0901000005', 'khanhlinh@example.edu.vn', 'Tân Bình, TP. Hồ Chí Minh', 'KT-K25A', 'Kế toán', 'K25', NULL, 'incomplete')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.student_documents
    (id, student_id, document_name, file_url, is_submitted, note)
VALUES
    ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Căn cước công dân', NULL, true, 'Đã tiếp nhận bản scan.'),
    ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Học bạ THPT', NULL, false, 'Chưa nộp.'),
    ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'Giấy khai sinh', NULL, true, 'Cần bổ sung bản sao công chứng.'),
    ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', 'Bằng tốt nghiệp tạm thời', NULL, true, 'Đã tiếp nhận.'),
    ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000005', 'Căn cước công dân', NULL, false, 'Chờ sinh viên bổ sung.')
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- Ghi chú bootstrap:
-- profiles.id phải là UUID của người dùng đã tồn tại trong auth.users.
-- Tạo tài khoản Auth đầu tiên qua Supabase Auth, sau đó thêm profile admin
-- bằng SQL Editor (vai trò quản trị), ví dụ:
-- INSERT INTO public.profiles (id, username, role, is_active)
-- VALUES ('<auth.users UUID>', 'admin', 'admin', true);
-- Việc tạo/quản lý user Auth tiếp theo nên thực hiện qua Supabase Auth Admin API.

-- Cho phép mỗi người dùng đã đăng nhập đọc profile của chính họ.
-- Admin vẫn quản lý mọi profile thông qua policy profiles_admin_manage ở trên.
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
ON public.profiles
FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()));




