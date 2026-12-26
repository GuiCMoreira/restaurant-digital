-- Faz o papel da chave secreta do Supabase no ambiente local.
create role service nologin bypassrls;
alter default privileges in schema public grant all on tables to service;
alter default privileges in schema public grant execute on functions to service;
