-- Bảo mật ngày sinh: khách và tài khoản "Chỉ xem" chỉ thấy NĂM SINH; ngày sinh đầy đủ chỉ admin/biên tập đọc được.
-- Chạy 1 lần trong Supabase → SQL Editor (chạy lại nhiều lần vẫn an toàn). Sau đó tải lại web (Ctrl+F5).
--
-- Lưu ý: chỉ ẩn trên giao diện thì chưa đủ, vì khóa anon nằm trong config.js và ai cũng gọi thẳng được API.
-- Vì vậy ngày sinh được chuyển sang bảng riêng có RLS: người không đủ quyền không đọc được dù gọi API trực tiếp.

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

-- (Tuỳ chọn) Xóa ngày sinh còn sót trong nhật ký chỉnh sửa cũ; nhật ký chỉ admin xem được nên không bắt buộc.
-- update audit_log set data = data - 'birth_date' where data ? 'birth_date';

notify pgrst, 'reload schema';
