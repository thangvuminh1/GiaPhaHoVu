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
