insert into public.pet_species (id,sort,label,icon,feed_line,trick) values ('pixel-bear',8,'Медвежонок','🐻','лакомится мёдом','танцует на задних лапах') on conflict (id) do nothing;
