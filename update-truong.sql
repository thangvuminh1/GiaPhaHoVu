-- Chạy 1 lần trong Supabase → SQL Editor (chạy lại nhiều lần vẫn an toàn):
-- members.truong_child: người con trai được chọn nối Chi Trưởng của người này. null = tự động (con trai đầu)
alter table members add column if not exists truong_child uuid references members(id) on delete set null;
notify pgrst, 'reload schema';
