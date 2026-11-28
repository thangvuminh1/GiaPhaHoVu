-- Chạy 1 lần trong Supabase → SQL Editor nếu bạn đã cài schema cũ:
-- thêm "đã mất (chưa rõ ngày)" và vị trí mộ phần (Google Maps)
alter table members add column if not exists deceased boolean default false;
alter table members add column if not exists grave_map text;
