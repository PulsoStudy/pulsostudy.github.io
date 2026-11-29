-- Aplica esta migración después de supabase-schema.sql.
-- Las tablas quedan en un esquema privado; solo se exponen las funciones acotadas.
begin;
create schema if not exists pulso_classes;
revoke all on schema pulso_classes from public, anon, authenticated;

create table if not exists pulso_classes.rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 3 and 80),
  join_code text unique not null default upper(left(replace(gen_random_uuid()::text,'-',''),12)),
  created_at timestamptz not null default now()
);
create table if not exists pulso_classes.members (
  room_id uuid not null references pulso_classes.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (room_id,user_id)
);
create table if not exists pulso_classes.challenges (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references pulso_classes.rooms(id) on delete cascade,
  topic text not null check (topic in ('bio','signos','cardio')),
  items jsonb not null,
  created_at timestamptz not null default now(),
  closes_at timestamptz not null
);
create table if not exists pulso_classes.submissions (
  challenge_id uuid not null references pulso_classes.challenges(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  choices integer[] not null,
  marks boolean[] not null,
  total_correct integer not null,
  primary key (challenge_id,student_id)
);
create index if not exists pulso_rooms_owner_idx on pulso_classes.rooms(owner_id);
create index if not exists pulso_members_user_idx on pulso_classes.members(user_id);
create index if not exists pulso_challenges_room_recent_idx on pulso_classes.challenges(room_id,created_at desc);
alter table pulso_classes.rooms enable row level security;
alter table pulso_classes.members enable row level security;
alter table pulso_classes.challenges enable row level security;
alter table pulso_classes.submissions enable row level security;
revoke all on all tables in schema pulso_classes from public, anon, authenticated;

create or replace function pulso_classes.identity() returns uuid
language plpgsql stable set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
    raise exception 'Inicia sesión primero' using errcode='42501';
  end if;
  return caller;
end;
$$;

create or replace function public.pulso_class_create(p_title text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := pulso_classes.identity();
  room uuid;
  label text := trim(coalesce(p_title,''));
begin
  if length(label) not between 3 and 80 then raise exception 'Escribe de 3 a 80 caracteres'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text,0));
  if (select count(*) from pulso_classes.rooms where owner_id=caller)>=20 then
    raise exception 'Ya tienes 20 clases';
  end if;
  insert into pulso_classes.rooms(owner_id,title) values(caller,label) returning id into room;
  return room;
end;
$$;

create or replace function public.pulso_class_join(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := pulso_classes.identity();
  entry pulso_classes.rooms%rowtype;
  code text := upper(regexp_replace(coalesce(p_code,''),'[[:space:]-]','','g'));
begin
  if code !~ '^[A-F0-9]{12}$' then raise exception 'El código no es válido'; end if;
  select * into entry from pulso_classes.rooms where join_code=code for update;
  if not found then raise exception 'No existe una clase con ese código'; end if;
  if entry.owner_id<>caller and not exists(
    select 1 from pulso_classes.members where room_id=entry.id and user_id=caller
  ) then
    if (select count(*) from pulso_classes.members where room_id=entry.id)>=100 then
      raise exception 'La clase llegó a su capacidad';
    end if;
    insert into pulso_classes.members(room_id,user_id) values(entry.id,caller);
  end if;
  return entry.id;
end;
$$;

create or replace function public.pulso_class_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid := pulso_classes.identity();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'host',r.owner_id=caller) order by r.created_at desc)
    from pulso_classes.rooms r
    where r.owner_id=caller or exists(select 1 from pulso_classes.members m where m.room_id=r.id and m.user_id=caller)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.pulso_class_start(p_room uuid,p_topic text,p_minutes integer,p_items jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := pulso_classes.identity();
  challenge uuid;
  item jsonb;
  choice_value jsonb;
begin
  perform 1 from pulso_classes.rooms where id=p_room and owner_id=caller for update;
  if not found then raise exception 'Solo el anfitrión puede iniciar un reto' using errcode='42501'; end if;
  if p_topic is null or p_topic not in ('bio','signos','cardio') or p_minutes is null or p_minutes not between 3 and 60 then
    raise exception 'Tema o duración no válidos';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or octet_length(p_items::text)>100000 then
    raise exception 'Preguntas no válidas';
  end if;
  if jsonb_array_length(p_items) not between 1 and 40 then raise exception 'Selecciona entre 1 y 40 preguntas'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) is distinct from 'object' or item->>'module' is distinct from p_topic
      or coalesce(length(item->>'id'),0) not between 1 and 100
      or coalesce(length(item->>'text'),0) not between 1 and 2200
      or jsonb_typeof(item->'answer') is distinct from 'number'
      or coalesce(item->>'answer','') !~ '^[0-3]$'
      or jsonb_typeof(item->'options') is distinct from 'array' then
      raise exception 'Pregunta no válida';
    end if;
    if jsonb_array_length(item->'options')<>4 then raise exception 'Cada pregunta necesita cuatro opciones'; end if;
    for choice_value in select value from jsonb_array_elements(item->'options') loop
      if jsonb_typeof(choice_value) is distinct from 'string' or length(choice_value #>> '{}') not between 1 and 1600 then
        raise exception 'Opción no válida';
      end if;
    end loop;
    if (select count(distinct value) from jsonb_array_elements(item->'options'))<>4 then raise exception 'Hay opciones repetidas'; end if;
  end loop;
  if (select least(count(distinct value->>'id'),count(distinct lower(trim(value->>'text')))) from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then
    raise exception 'Hay preguntas repetidas';
  end if;
  if exists(select 1 from pulso_classes.challenges where room_id=p_room and closes_at>now()) then
    raise exception 'Ya hay un reto abierto';
  end if;
  insert into pulso_classes.challenges(room_id,topic,items,closes_at)
    values(p_room,p_topic,p_items,now()+make_interval(mins=>p_minutes)) returning id into challenge;
  return challenge;
end;
$$;

create or replace function public.pulso_class_close(p_room uuid,p_challenge uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare caller uuid := pulso_classes.identity();
begin
  if not exists(select 1 from pulso_classes.rooms where id=p_room and owner_id=caller) then
    raise exception 'Solo el anfitrión puede cerrar el reto' using errcode='42501';
  end if;
  update pulso_classes.challenges set closes_at=least(clock_timestamp(),closes_at) where id=p_challenge and room_id=p_room;
  return found;
end;
$$;

create or replace function public.pulso_class_snapshot(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := pulso_classes.identity();
  entry pulso_classes.rooms%rowtype;
  challenge pulso_classes.challenges%rowtype;
  own pulso_classes.submissions%rowtype;
  is_host boolean;
  result_count integer;
  questions jsonb;
  group_stats jsonb;
  challenge_data jsonb;
begin
  select * into entry from pulso_classes.rooms where id=p_room;
  if not found or (entry.owner_id<>caller and not exists(
    select 1 from pulso_classes.members where room_id=p_room and user_id=caller
  )) then raise exception 'No tienes acceso a esta clase' using errcode='42501'; end if;
  is_host := entry.owner_id=caller;
  select * into challenge from pulso_classes.challenges where room_id=p_room order by created_at desc limit 1;
  if found then
    if is_host then
      select count(*) into result_count from pulso_classes.submissions where challenge_id=challenge.id;
      if result_count>=3 and challenge.closes_at<=now() then
        select jsonb_agg(jsonb_build_object(
          'id',q.value->>'id','text',q.value->>'text',
          'correct',(select count(*) from pulso_classes.submissions s where s.challenge_id=challenge.id and s.marks[q.i::integer])
        ) order by q.i) into group_stats from jsonb_array_elements(challenge.items) with ordinality q(value,i);
      end if;
    else
      select * into own from pulso_classes.submissions where challenge_id=challenge.id and student_id=caller;
      if own.challenge_id is not null or challenge.closes_at>now() then
        select jsonb_agg(jsonb_build_object('id',q->>'id','module',q->>'module','text',q->>'text','options',q->'options') order by i)
          into questions from jsonb_array_elements(challenge.items) with ordinality x(q,i);
      end if;
    end if;
    challenge_data := jsonb_build_object(
      'id',challenge.id,'topic',challenge.topic,'closes_at',challenge.closes_at,
      'open',challenge.closes_at>now(),'count',jsonb_array_length(challenge.items),
      'items',questions,'submitted',own.challenge_id is not null,'marks',own.marks,'choices',own.choices,
      'score',own.total_correct,'responses',result_count,'group',group_stats
    );
  end if;
  return jsonb_build_object('id',entry.id,'title',entry.title,'host',is_host,
    'code',case when is_host then entry.join_code end,'challenge',challenge_data);
end;
$$;

create or replace function public.pulso_class_submit(p_challenge uuid,p_choices integer[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := pulso_classes.identity();
  challenge pulso_classes.challenges%rowtype;
  previous pulso_classes.submissions%rowtype;
  marks boolean[];
  correct integer;
begin
  select * into challenge from pulso_classes.challenges where id=p_challenge for share;
  if not found or not exists(
    select 1 from pulso_classes.members where room_id=challenge.room_id and user_id=caller
  ) then raise exception 'No tienes acceso al reto' using errcode='42501'; end if;
  select * into previous from pulso_classes.submissions where challenge_id=p_challenge and student_id=caller;
  if found then return jsonb_build_object('marks',previous.marks,'score',previous.total_correct,'choices',previous.choices); end if;
  if clock_timestamp()>=challenge.closes_at then raise exception 'El reto ya cerró'; end if;
  if p_choices is null or array_ndims(p_choices) is distinct from 1 or array_lower(p_choices,1) is distinct from 1
    or cardinality(p_choices)<>jsonb_array_length(challenge.items)
    or exists(select 1 from unnest(p_choices) choice where choice is null or choice not between -1 and 3) then
    raise exception 'La entrega no coincide con las preguntas';
  end if;
  select array_agg(((q->>'answer')::integer=p_choices[i::integer]) order by i),
    count(*) filter (where (q->>'answer')::integer=p_choices[i::integer])
    into marks,correct from jsonb_array_elements(challenge.items) with ordinality x(q,i);
  insert into pulso_classes.submissions(challenge_id,student_id,choices,marks,total_correct)
    values(p_challenge,caller,p_choices,marks,correct) on conflict do nothing;
  select * into previous from pulso_classes.submissions where challenge_id=p_challenge and student_id=caller;
  return jsonb_build_object('marks',previous.marks,'score',previous.total_correct,'choices',previous.choices);
end;
$$;

revoke execute on function pulso_classes.identity() from public, anon, authenticated;
revoke execute on function public.pulso_class_create(text), public.pulso_class_join(text),
  public.pulso_class_list(), public.pulso_class_start(uuid,text,integer,jsonb),
  public.pulso_class_close(uuid,uuid), public.pulso_class_snapshot(uuid),
  public.pulso_class_submit(uuid,integer[]) from public, anon, authenticated;
grant execute on function public.pulso_class_create(text), public.pulso_class_join(text),
  public.pulso_class_list(), public.pulso_class_start(uuid,text,integer,jsonb),
  public.pulso_class_close(uuid,uuid), public.pulso_class_snapshot(uuid),
  public.pulso_class_submit(uuid,integer[]) to authenticated;
notify pgrst, 'reload schema';
commit;
