-- Chạy 1 lần trong Supabase → SQL Editor (cài mới hoặc đã chạy bản trước đều chạy lại được):
-- 1) announcements: thông báo do admin viết, mọi người đều xem được ở Trang chủ
-- 2) member_requests: ai cũng đề xuất thêm thành viên được (kể cả chưa đăng nhập), chờ admin duyệt

create table if not exists announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  pinned boolean not null default false,   -- true = ghim lên đầu
  author uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists member_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid default auth.uid() references auth.users(id) on delete set null,   -- null = khách chưa đăng nhập
  requester_email text,
  requester_name text,                     -- tên người gửi (khách tự nhập)
  requester_contact text,                  -- SĐT / Zalo / email để admin liên hệ xác minh
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  data jsonb not null,                     -- thông tin thành viên đề xuất
  rel_kind text check (rel_kind in ('child','spouse','other')),
  rel_id uuid references members(id) on delete set null,
  note text,
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz
);
-- Nếu đã chạy bản trước: cho phép khách (không đăng nhập) và thêm cột người gửi
alter table member_requests alter column requested_by drop not null;
alter table member_requests add column if not exists requester_name text;
alter table member_requests add column if not exists requester_contact text;
create index if not exists member_requests_status_idx on member_requests (status, created_at desc);

alter table announcements enable row level security;
alter table member_requests enable row level security;

drop policy if exists "read announcements" on announcements;
drop policy if exists "admin write announcements" on announcements;
create policy "read announcements" on announcements for select to anon, authenticated using (true);
create policy "admin write announcements" on announcements for all to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

drop policy if exists "insert own request" on member_requests;
drop policy if exists "insert request" on member_requests;
drop policy if exists "read own or admin requests" on member_requests;
drop policy if exists "admin update requests" on member_requests;
drop policy if exists "delete requests" on member_requests;
-- Ai cũng gửi được (khách hoặc đã đăng nhập). Luôn ở trạng thái chờ duyệt, không giả danh người khác, giới hạn dung lượng.
create policy "insert request" on member_requests for insert to anon, authenticated
  with check (status = 'pending' and requested_by is not distinct from auth.uid()
              and reviewed_at is null and pg_column_size(data) < 20000);
create policy "read own or admin requests" on member_requests for select to authenticated
  using (requested_by = auth.uid() or my_role() = 'admin');
create policy "admin update requests" on member_requests for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');
create policy "delete requests" on member_requests for delete to authenticated
  using (my_role() = 'admin' or (requested_by = auth.uid() and status = 'pending'));

grant select on public.announcements to anon, authenticated;
grant insert, update, delete on public.announcements to authenticated;
grant insert on public.member_requests to anon;
grant select, insert, update, delete on public.member_requests to authenticated;

notify pgrst, 'reload schema';
