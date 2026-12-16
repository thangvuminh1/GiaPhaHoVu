-- Chạy 1 lần trong Supabase → SQL Editor (chạy lại nhiều lần vẫn an toàn):
-- Cho phép 1 người có NHIỀU ảnh profile: cột members.profile_photos (danh sách link ảnh, ảnh đầu tiên là ảnh chính).
-- Ảnh profile cũ (cột profile_photo) được chép sang danh sách mới, không mất ảnh nào.

alter table members add column if not exists profile_photos text[] not null default '{}';

update members
   set profile_photos = array[profile_photo]
 where profile_photo is not null and profile_photo <> '' and coalesce(array_length(profile_photos, 1), 0) = 0;

notify pgrst, 'reload schema';
