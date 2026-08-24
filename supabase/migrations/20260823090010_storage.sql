-- Storage para fotos del menú. Bucket público (el menú en Astro las sirve
-- sin autenticación, igual que photo_url en menu_items), pero solo el staff
-- del restaurante dueño puede subir/editar/borrar sus propios archivos.
--
-- Convención de path: {restaurant_id}/{archivo} -- storage.foldername(name)
-- devuelve el primer segmento como restaurant_id, que se compara contra
-- get_my_restaurant_ids() (la misma función que ya usan las políticas de
-- 20260823090008_rls_policies.sql, sin duplicar lógica).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy public_read_menu_photos on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'menu-photos');

create policy staff_upload_menu_photos on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'menu-photos'
    and (storage.foldername(name))[1]::uuid in (select get_my_restaurant_ids())
  );

create policy staff_update_menu_photos on storage.objects
  for update to authenticated
  using (
    bucket_id = 'menu-photos'
    and (storage.foldername(name))[1]::uuid in (select get_my_restaurant_ids())
  )
  with check (
    bucket_id = 'menu-photos'
    and (storage.foldername(name))[1]::uuid in (select get_my_restaurant_ids())
  );

create policy staff_delete_menu_photos on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'menu-photos'
    and (storage.foldername(name))[1]::uuid in (select get_my_restaurant_ids())
  );
