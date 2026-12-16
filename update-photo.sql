-- Chạy 1 lần trong Supabase → SQL Editor (chạy lại nhiều lần vẫn an toàn):
-- 1) members.grave_photo / members.profile_photo: link ảnh mộ phần và ảnh profile của thành viên
-- 2) Cho phép editor/admin XÓA ảnh trong kho (trước đây thiếu quyền này nên ảnh cũ không bao giờ được xóa, tốn dung lượng free)
-- 3) Kho ảnh chỉ nhận WebP/JPEG tối đa 400 KB/tệp để không ai lỡ tải ảnh nặng làm đầy bộ nhớ

alter table members add column if not exists grave_photo text;
alter table members add column if not exists profile_photo text;

drop policy if exists "avatars delete" on storage.objects;
create policy "avatars delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and my_role() in ('admin','editor'));

update storage.buckets
   set file_size_limit = 409600, allowed_mime_types = array['image/webp','image/jpeg']
 where id = 'avatars';

notify pgrst, 'reload schema';
