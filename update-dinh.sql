-- Chạy 1 lần trong Supabase → SQL Editor nếu bạn đã cài schema cũ:
-- 1) death_year: năm mất (dương lịch) cho người chỉ biết năm mất, chưa rõ ngày
-- 2) dinh: suất đinh. null = theo mặc định (nam còn sống, không tính con rể); true = thêm vào danh sách; false = bỏ khỏi danh sách
alter table members add column if not exists death_year int;
alter table members add column if not exists dinh boolean;
-- 3) birth_year: năm sinh cho người chỉ biết năm sinh, chưa rõ ngày
alter table members add column if not exists birth_year int;
notify pgrst, 'reload schema';
