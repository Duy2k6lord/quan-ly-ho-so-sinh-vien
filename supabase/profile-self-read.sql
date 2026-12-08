-- Cho phép người dùng đã đăng nhập đọc role/is_active của chính mình.
-- Cần chạy trong Supabase SQL Editor để auth.js và Auth Guard đọc được profiles.
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
ON public.profiles
FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()));
