-- Chạy toàn bộ file này trong Supabase → SQL Editor (project mới, chạy 1 lần)
create extension if not exists unaccent;

create table members (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  alias_name text,
  gender text check (gender in ('male','female')) default 'male',
  generation int,
  birth_date date,
  birth_year int,              -- năm sinh khi chỉ biết năm, chưa rõ ngày
  death_date date,
  death_lunar text,            -- ngày mất/giỗ âm lịch, VD "15/08" hoặc "15/08/1990"
  deceased boolean default false, -- đã mất nhưng chưa rõ ngày
  death_year int,              -- năm mất (dương lịch) khi chỉ biết năm, chưa rõ ngày
  hide_gio boolean default false, -- ẩn giỗ của người này ở Trang chủ và mục Ngày giỗ
  sib_ord int,                 -- thứ tự anh chị em xếp tay khi không biết năm sinh (null = theo năm sinh)
  dinh boolean,                -- suất đinh: null = theo mặc định (nam còn sống, không tính con rể), true = thêm vào, false = bỏ ra
  grave_map text,              -- vị trí mộ: link Google Maps, tọa độ hoặc địa chỉ
  bio text,
  avatar_url text,
  created_at timestamptz default now()
);
create table parent_child (
  parent_id uuid references members(id) on delete cascade,
  child_id uuid references members(id) on delete cascade,
  primary key (parent_id, child_id)
);
create table marriages (
  id uuid primary key default gen_random_uuid(),
  spouse1_id uuid references members(id) on delete cascade,
  spouse2_id uuid references members(id) on delete cascade,
  ord int                      -- thứ tự vợ/chồng (Vợ 1, 2, 3)
);
create index on parent_child (child_id);
create index on parent_child (parent_id);

-- Vai trò: admin (toàn quyền) / editor (sửa cây) / viewer (chỉ xem)
create table user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'viewer' check (role in ('admin','editor','viewer'))
);
-- Người đăng ký đầu tiên tự động là admin, những người sau là viewer
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into user_roles(user_id, email, role)
  values (new.id, new.email, case when exists (select 1 from user_roles) then 'viewer' else 'admin' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function my_role() returns text language sql stable security definer set search_path = public as $$
  select role from user_roles where user_id = auth.uid();
$$;

-- Nhật ký chỉnh sửa
create table audit_log (
  id bigserial primary key,
  at timestamptz default now(),
  actor uuid,
  op text,
  row_id uuid,
  data jsonb
);
create function audit() returns trigger language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into audit_log(actor, op, row_id, data) values (auth.uid(), tg_op, (j->>'id')::uuid, j);
  return null;
end $$;
create trigger audit_members after insert or update or delete on members for each row execute function audit();

-- RLS
alter table members enable row level security;
alter table parent_child enable row level security;
alter table marriages enable row level security;
alter table user_roles enable row level security;
alter table audit_log enable row level security;

do $$ declare t text; begin
  foreach t in array array['members','parent_child','marriages'] loop
    execute format('create policy "read %1$s" on %1$I for select to anon, authenticated using (true)', t);
    execute format('create policy "write %1$s" on %1$I for all to authenticated using (my_role() in (''admin'',''editor'')) with check (my_role() in (''admin'',''editor''))', t);
  end loop;
end $$;

create policy "own or admin read roles" on user_roles for select to authenticated using (user_id = auth.uid() or my_role() = 'admin');
create policy "admin update roles" on user_roles for update to authenticated using (my_role() = 'admin') with check (my_role() = 'admin');
create policy "admin read audit" on audit_log for select to authenticated using (my_role() = 'admin');

-- Kho ảnh chân dung (công khai đọc, editor/admin được tải lên)
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict do nothing;
create policy "avatars read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars write" on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and my_role() in ('admin','editor'));
create policy "avatars update" on storage.objects for update to authenticated using (bucket_id = 'avatars' and my_role() in ('admin','editor'));

-- Quyền truy cập bảng cho vai trò đăng nhập (cần thiết trên các project Supabase mới)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.members, public.parent_child, public.marriages to authenticated;
grant select, update on public.user_roles to authenticated;
grant select on public.audit_log to authenticated;
grant execute on function public.my_role() to authenticated;
grant select on public.members, public.parent_child, public.marriages to anon;

-- Thông báo của admin + đề xuất thêm thành viên chờ duyệt (xem chi tiết trong update-approval.sql)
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

-- Ảnh mộ phần, ảnh profile + quyền xóa ảnh + giới hạn dung lượng kho ảnh (xem update-photo.sql)
alter table members add column if not exists grave_photo text;
alter table members add column if not exists profile_photo text;

drop policy if exists "avatars delete" on storage.objects;
create policy "avatars delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and my_role() in ('admin','editor'));

update storage.buckets
   set file_size_limit = 409600, allowed_mime_types = array['image/webp','image/jpeg']
 where id = 'avatars';

notify pgrst, 'reload schema';

-- Chọn người nối Chi Trưởng (xem update-truong.sql)
alter table members add column if not exists truong_child uuid references members(id) on delete set null;
notify pgrst, 'reload schema';

-- Nhiều ảnh profile cho một người (xem update-profile-photos.sql)
alter table members add column if not exists profile_photos text[] not null default '{}';
update members set profile_photos = array[profile_photo]
 where profile_photo is not null and profile_photo <> '' and coalesce(array_length(profile_photos, 1), 0) = 0;
notify pgrst, 'reload schema';

-- Bảo mật ngày sinh: khách / "Chỉ xem" chỉ thấy năm sinh (xem update-privacy.sql)
create table if not exists member_birth (
  member_id uuid primary key references members(id) on delete cascade,
  birth_date date not null
);
alter table member_birth enable row level security;

drop policy if exists "staff read birth" on member_birth;
drop policy if exists "staff write birth" on member_birth;
create policy "staff read birth"  on member_birth for select to authenticated using (my_role() in ('admin','editor'));
create policy "staff write birth" on member_birth for all    to authenticated using (my_role() in ('admin','editor')) with check (my_role() in ('admin','editor'));

revoke all on public.member_birth from anon;
grant select, insert, update, delete on public.member_birth to authenticated;

-- Chuyển dữ liệu cũ (chỉ chạy được khi members còn cột birth_date), giữ lại NĂM SINH ở members.birth_year để hiển thị công khai
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'birth_date') then
    insert into member_birth (member_id, birth_date)
      select id, birth_date from members where birth_date is not null
      on conflict (member_id) do update set birth_date = excluded.birth_date;
    update members set birth_year = extract(year from birth_date)::int where birth_date is not null;
    alter table members drop column birth_date;
  end if;
end $$;


notify pgrst, 'reload schema';
