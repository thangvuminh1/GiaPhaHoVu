-- Chạy 1 lần trong Supabase → SQL Editor nếu bạn đã cài schema cũ:
-- 1) members.sib_ord: thứ tự anh chị em do người dùng xếp tay (dùng khi không biết năm sinh). null = xếp theo năm sinh như trước
-- 2) marriages.ord: thứ tự vợ/chồng (Vợ 1, 2, 3 trên cây). Bỏ qua nếu đã có
alter table members add column if not exists sib_ord int;
-- 3) members.hide_gio: true = ẩn giỗ của người này ở Trang chủ và mục Ngày giỗ
alter table members add column if not exists hide_gio boolean default false;
alter table marriages add column if not exists ord int;
notify pgrst, 'reload schema';
