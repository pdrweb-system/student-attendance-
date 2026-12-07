-- Admin-editable texts of the LINE cards (สรุปสถิติ / เช็คสถิติ); empty = built-in default.
alter table public.system_settings add column card_texts jsonb not null default '{}'::jsonb;
