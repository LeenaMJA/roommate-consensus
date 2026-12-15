-- Keep this schema outside Supabase's exposed API schemas. Only the narrowly
-- scoped public function below is callable with an authenticated user's JWT.
create schema household_private;
revoke all on schema household_private from public, anon, authenticated;

create table household_private.households (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 80),
  location text not null check (length(location) between 1 and 80),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);

create table household_private.memberships (
  household_id uuid not null references household_private.households on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  display_name text not null check (length(display_name) between 1 and 40),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index memberships_by_user on household_private.memberships(user_id);

create table household_private.invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references household_private.households on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '168 hours'),
  revoked_at timestamptz,
  used_at timestamptz
);
create index invites_by_household on household_private.invites(household_id, created_at desc);

create table household_private.listings (
  household_id uuid not null,
  id uuid not null default gen_random_uuid(),
  author_id uuid not null,
  title text not null check (length(title) between 1 and 100),
  url text not null check (length(url) <= 2048),
  area text not null check (length(area) between 1 and 100),
  rent numeric(10,2) not null check (rent between 0.01 and 10000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  beds smallint check (beds between 0 and 30),
  baths numeric(3,1) check (baths between 0 and 30 and mod(baths, 0.5) = 0),
  furnished boolean,
  commute smallint check (commute between 0 and 1440),
  rooms numeric(10,2)[] not null check (cardinality(rooms) <= 30),
  created_at timestamptz not null default now(),
  primary key (household_id, id),
  foreign key (household_id, author_id) references household_private.memberships on delete cascade
);
create index listings_by_household on household_private.listings(household_id, created_at desc);

create table household_private.preferences (
  household_id uuid not null,
  user_id uuid not null,
  cap numeric(10,2) not null check (cap between 0.01 and 10000000),
  furnished boolean not null,
  min_beds smallint not null check (min_beds between 0 and 30),
  min_baths numeric(3,1) not null check (min_baths between 0 and 30 and mod(min_baths, 0.5) = 0),
  max_commute smallint check (max_commute between 0 and 1440),
  opt_in boolean not null default false,
  primary key (household_id, user_id),
  foreign key (household_id, user_id) references household_private.memberships on delete cascade
);

create table household_private.favorites (
  household_id uuid not null,
  listing_id uuid not null,
  user_id uuid not null,
  primary key (household_id, listing_id, user_id),
  foreign key (household_id, listing_id) references household_private.listings on delete cascade,
  foreign key (household_id, user_id) references household_private.memberships on delete cascade
);

create table household_private.comments (
  household_id uuid not null,
  listing_id uuid not null,
  author_id uuid not null,
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  foreign key (household_id, listing_id) references household_private.listings on delete cascade,
  foreign key (household_id, author_id) references household_private.memberships on delete cascade
);
create index comments_by_listing on household_private.comments(household_id, listing_id, created_at);

-- No policies: default deny even if a table grant is accidentally added.
-- The definer is the table owner and all reads/writes use its checked RPC.
alter table household_private.households enable row level security;
alter table household_private.memberships enable row level security;
alter table household_private.invites enable row level security;
alter table household_private.listings enable row level security;
alter table household_private.preferences enable row level security;
alter table household_private.favorites enable row level security;
alter table household_private.comments enable row level security;
revoke all on all tables in schema household_private from public, anon, authenticated;

-- A group's previous consent does not apply to a changed audience.
create function household_private.reset_consent() returns trigger
language plpgsql set search_path = '' as $$
begin
  update household_private.preferences set opt_in = false
    where household_id = coalesce(new.household_id, old.household_id) and opt_in;
  return null;
end;
$$;
create trigger membership_changed after insert or delete on household_private.memberships
for each row execute function household_private.reset_consent();

-- Validate direct RPC calls independently of the Next.js service.
create function household_private.has_keys(v jsonb, fields text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(v) = 'object' and v ?& fields and v - fields = '{}', false)
$$;

create function household_private.valid_text(v jsonb, max_length int, multiline boolean default false) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(v) = 'string' and length(v #>> '{}') between 1 and max_length
                  and (v #>> '{}') ~ '[^[:space:]]'
                  and translate(v #>> '{}', case when multiline then E'\n\t' else '' end, '')
                    !~ '[[:cntrl:]]', false)
$$;

create function household_private.valid_number(v jsonb, upper_bound numeric, step_size numeric,
                                              lower_bound numeric default 0) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' then
    (v::numeric between lower_bound and upper_bound) and mod(v::numeric, step_size) = 0
  else false end
$$;

create function household_private.valid_listing(v jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if not household_private.has_keys(v, array['title','url','area','rent','currency','beds',
                                            'baths','furnished','commute','rooms']) then
    return false;
  end if;
  if jsonb_typeof(v->'rooms') <> 'array' then return false; end if;
  return household_private.valid_text(v->'title', 100)
    and household_private.valid_text(v->'area', 100)
    and household_private.valid_text(v->'url', 2048)
    -- Only HTTP(S) URLs with a host. Exclude credentials and backslashes
    -- (which browsers can reinterpret as separators in the authority).
    and (v->>'url') ~* '^https?://[[:alnum:]-]+([.][[:alnum:]-]+)*(:[0-9]{1,5})?([/?#].*)?$'
    and (v->>'url') !~ '[[:space:][:cntrl:]]'
    and strpos(v->>'url', chr(92)) = 0
    -- Bound the cast independently of the regex above. The planner is free
    -- to evaluate these predicates in either order.
    and coalesce(substring(v->>'url' from '^[^:]+://[^/:?#]+:([0-9]{1,5})(?:[/?#]|$)')::int, 80)
        between 0 and 65535
    and household_private.valid_number(v->'rent', 10000000, 0.01, 0.01)
    and household_private.valid_text(v->'currency', 3) and (v->>'currency') ~ '^[A-Z]{3}$'
    and (v->'beds' = 'null' or household_private.valid_number(v->'beds', 30, 1))
    and (v->'baths' = 'null' or household_private.valid_number(v->'baths', 30, 0.5))
    and jsonb_typeof(v->'furnished') in ('null','boolean')
    and (v->'commute' = 'null' or household_private.valid_number(v->'commute', 1440, 1))
    and jsonb_array_length(v->'rooms') <= 30
    and not exists (select from jsonb_array_elements(v->'rooms') r
                    where not household_private.valid_number(r, 10000000, 0.01, 0.01))
    and coalesce((select sum(r::numeric) from jsonb_array_elements(v->'rooms') r), 0)
        <= (v->'rent')::numeric;
end;
$$;

create function household_private.valid_preferences(v jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select household_private.has_keys(v, array['cap','furnished','minBeds','minBaths','maxCommute','optIn'])
    and household_private.valid_number(v->'cap', 10000000, 0.01, 0.01)
    and jsonb_typeof(v->'furnished') = 'boolean'
    and household_private.valid_number(v->'minBeds', 30, 1)
    and household_private.valid_number(v->'minBaths', 30, 0.5)
    and (v->'maxCommute' = 'null' or household_private.valid_number(v->'maxCommute', 1440, 1))
    and jsonb_typeof(v->'optIn') = 'boolean'
$$;

create function household_private.summary(h household_private.households, viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', h.id, 'name', h.name, 'location', h.location, 'currency', h.currency,
    'role', case when h.owner_id = viewer then 'owner' else 'member' end)
$$;

-- Compute the entire board in one snapshot. Never return a preference row,
-- per-member verdict, cap-derived count, or reason for a failed comparison.
create function household_private.board(h household_private.households, viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  with criteria as (
    select count(*) as residents,
           count(*) >= 2 and bool_and(coalesce(p.opt_in, false)) as enabled,
           array_agg(p.cap order by p.cap) as caps,
           bool_or(p.furnished) as furnished,
           max(p.min_beds) as min_beds, max(p.min_baths) as min_baths,
           min(p.max_commute) as max_commute
    from household_private.memberships m
    left join household_private.preferences p using (household_id, user_id)
    where m.household_id = h.id
  ), cards as (
    select l.id, l.created_at, jsonb_build_object(
      'id', l.id, 'title', l.title, 'url', l.url, 'area', l.area,
      'rent', l.rent, 'currency', l.currency, 'beds', l.beds, 'baths', l.baths,
      'furnished', l.furnished, 'commute', l.commute, 'rooms', l.rooms,
      'authorId', l.author_id, 'createdAt', l.created_at,
      'favorites', coalesce((select jsonb_agg(f.user_id order by f.user_id)
        from household_private.favorites f where f.household_id = h.id and f.listing_id = l.id), '[]'),
      'comments', coalesce((select jsonb_agg(jsonb_build_object(
          'id', c.id, 'authorId', c.author_id, 'body', c.body, 'createdAt', c.created_at
        ) order by c.created_at, c.id) from household_private.comments c
        where c.household_id = h.id and c.listing_id = l.id), '[]'),
      'fit', case
        when not g.enabled then 'off'
        when l.currency <> h.currency or l.beds is null or l.baths is null
          or l.commute is null or l.furnished is null or cardinality(l.rooms) <> g.residents
          or l.beds < cardinality(l.rooms)
          or (select sum(cost) from unnest(l.rooms) cost) <> l.rent then 'incomplete'
        -- A feasible one-to-one assignment exists iff every sorted room
        -- price fits the corresponding sorted cap. No assignment is exposed.
        when l.beds < g.min_beds or l.baths < g.min_baths or (g.furnished and not l.furnished)
          or l.commute > g.max_commute or exists (
            select from (select cost, row_number() over (order by cost) as position
                         from unnest(l.rooms) cost) room
            where room.cost > g.caps[room.position]
          ) then 'review'
        else 'match'
      end
    ) as card
    from household_private.listings l cross join criteria g
    where l.household_id = h.id
  )
  select jsonb_build_object(
    'household', household_private.summary(h, viewer),
    'members', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', m.display_name,
      'role', case when m.user_id = h.owner_id then 'owner' else 'member' end)
      order by m.joined_at, m.user_id) from household_private.memberships m where m.household_id = h.id),
    'listings', coalesce((select jsonb_agg(card order by created_at desc, id) from cards), '[]'),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'expiresAt', i.expires_at,
      'revoked', i.revoked_at is not null, 'used', i.used_at is not null)
      order by i.created_at desc, i.id) from household_private.invites i
      where i.household_id = h.id and h.owner_id = viewer), '[]'),
    'preferencesSaved', exists (select from household_private.preferences p
      where p.household_id = h.id and p.user_id = viewer),
    'optedIn', coalesce((select p.opt_in from household_private.preferences p
      where p.household_id = h.id and p.user_id = viewer), false)
  )
$$;

revoke all on all functions in schema household_private from public, anon, authenticated;

create function public.household_api(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor constant uuid := auth.uid();
  invalid constant jsonb := '{"error":"invalid"}';
  forbidden constant jsonb := '{"error":"forbidden"}';
  missing constant jsonb := '{"error":"missing"}';
  unavailable constant jsonb := '{"error":"invite"}';
  success constant jsonb := '{"ok":true}';
  home household_private.households;
  invitation household_private.invites;
  listing_id_input uuid;
  data jsonb;
begin
  if actor is null then return forbidden; end if;
  if action is null or jsonb_typeof(payload) is distinct from 'object'
     or octet_length(payload::text) > 32768 then return invalid; end if;

  if action = 'session' then
    if payload <> '{}' then return invalid; end if;
    return jsonb_build_object('userId', actor, 'households', coalesce((
      select jsonb_agg(household_private.summary(h, actor) order by m.joined_at, h.id)
      from household_private.households h join household_private.memberships m on m.household_id = h.id
      where m.user_id = actor
    ), '[]'));
  end if;

  if action in ('create','join') and not household_private.valid_text(payload->'displayName', 40)
    then return invalid; end if;
  if action in ('join','invite') and (not household_private.valid_text(payload->'token', 64)
      or (payload->>'token') !~ '^[a-f0-9]{64}$') then return invalid; end if;

  if action = 'create' then
    if not household_private.has_keys(payload, array['name','location','currency','displayName'])
      or not household_private.valid_text(payload->'name', 80)
      or not household_private.valid_text(payload->'location', 80)
      or not household_private.valid_text(payload->'currency', 3)
      or (payload->>'currency') !~ '^[A-Z]{3}$' then return invalid; end if;
    insert into household_private.households (owner_id, name, location, currency)
    values (actor, btrim(payload->>'name'), btrim(payload->>'location'), payload->>'currency')
    returning * into home;
    insert into household_private.memberships (household_id, user_id, display_name)
    values (home.id, actor, btrim(payload->>'displayName'));
    return jsonb_build_object('householdId', home.id);
  end if;

  if action = 'join' then
    if not household_private.has_keys(payload, array['token','displayName']) then return invalid; end if;
    -- Lock before checking the token. A concurrent join/revocation cannot
    -- race this membership insert and token consumption in the same transaction.
    select * into invitation from household_private.invites i
      where i.token_hash = sha256(decode(payload->>'token','hex')) for update;
    if not found or invitation.revoked_at is not null or invitation.used_at is not null
      then return unavailable; end if;
    perform from household_private.households where id = invitation.household_id for update;
    if invitation.expires_at <= clock_timestamp() then return unavailable; end if;
    insert into household_private.memberships (household_id, user_id, display_name)
    values (invitation.household_id, actor, btrim(payload->>'displayName'))
    on conflict do nothing;
    if found then
      update household_private.invites set used_at = clock_timestamp() where id = invitation.id;
    end if;
    return jsonb_build_object('householdId', invitation.household_id);
  end if;

  -- All remaining operations are scoped by membership, never a client-supplied role or user.
  if not household_private.valid_text(payload->'householdId', 36) then return invalid; end if;
  select h.* into home from household_private.households h
    join household_private.memberships m on m.household_id = h.id
    where h.id = (payload->>'householdId')::uuid and m.user_id = actor;
  if not found then return forbidden; end if;

  if action = 'board' then
    if not household_private.has_keys(payload, array['householdId']) then return invalid; end if;
    return household_private.board(home, actor);
  end if;

  if action in ('invite','revoke') and home.owner_id <> actor then return forbidden; end if;
  if action = 'invite' then
    if not household_private.has_keys(payload, array['householdId','token']) then return invalid; end if;
    insert into household_private.invites (household_id, token_hash)
    values (home.id, sha256(decode(payload->>'token','hex')));
  elsif action = 'revoke' then
    if not household_private.has_keys(payload, array['householdId','inviteId'])
      or not household_private.valid_text(payload->'inviteId', 36) then return invalid; end if;
    update household_private.invites set revoked_at = clock_timestamp()
      where household_id = home.id and id = (payload->>'inviteId')::uuid and used_at is null;
    if not found then return missing; end if;

  elsif action = 'add' then
    data := payload->'listing';
    if not household_private.has_keys(payload, array['householdId','listing'])
      or household_private.valid_listing(data) is not true then return invalid; end if;
    insert into household_private.listings (
      household_id, author_id, title, url, area, rent, currency, beds, baths, furnished, commute, rooms
    ) values (
      home.id, actor, btrim(data->>'title'), data->>'url', btrim(data->>'area'),
      (data->'rent')::numeric, data->>'currency', (data->>'beds')::numeric, (data->>'baths')::numeric,
      (data->>'furnished')::boolean, (data->>'commute')::numeric,
      array(select x::numeric from jsonb_array_elements(data->'rooms') x)
    );

  elsif action in ('favorite','comment') then
    if not household_private.valid_text(payload->'listingId', 36) then return invalid; end if;
    listing_id_input := (payload->>'listingId')::uuid;
    if not exists (select from household_private.listings l
      where l.household_id = home.id and l.id = listing_id_input) then return missing; end if;
    if action = 'favorite' then
      if not household_private.has_keys(payload, array['householdId','listingId','favorite'])
        or jsonb_typeof(payload->'favorite') <> 'boolean' then return invalid; end if;
      if (payload->'favorite')::boolean then
        insert into household_private.favorites (household_id, listing_id, user_id)
        values (home.id, listing_id_input, actor) on conflict do nothing;
      else
        delete from household_private.favorites
          where household_id = home.id and listing_id = listing_id_input and user_id = actor;
      end if;
    else
      if not household_private.has_keys(payload, array['householdId','listingId','body'])
        or not household_private.valid_text(payload->'body', 1000, true) then return invalid; end if;
      insert into household_private.comments (household_id, listing_id, author_id, body)
      values (home.id, listing_id_input, actor, btrim(payload->>'body'));
    end if;

  elsif action = 'preferences' then
    data := payload->'preferences';
    if not household_private.has_keys(payload, array['householdId','preferences'])
      or household_private.valid_preferences(data) is not true then return invalid; end if;
    -- Serialize consent writes with membership changes.
    perform from household_private.households where id = home.id for update;
    insert into household_private.preferences (
      household_id, user_id, cap, furnished, min_beds, min_baths, max_commute, opt_in
    ) values (
      home.id, actor, (data->'cap')::numeric, (data->'furnished')::boolean,
      (data->'minBeds')::numeric, (data->'minBaths')::numeric,
      (data->>'maxCommute')::numeric, (data->'optIn')::boolean
    ) on conflict (household_id, user_id) do update set
      cap = excluded.cap, furnished = excluded.furnished, min_beds = excluded.min_beds,
      min_baths = excluded.min_baths, max_commute = excluded.max_commute, opt_in = excluded.opt_in;
  elsif action = 'clearPreferences' then
    if not household_private.has_keys(payload, array['householdId']) then return invalid; end if;
    delete from household_private.preferences where household_id = home.id and user_id = actor;
  else
    return invalid;
  end if;
  return success;
exception
  -- Roll back malformed casts, unexpected JSON shapes and constraint failures
  -- without echoing submitted data in a database error response.
  when data_exception or integrity_constraint_violation then return invalid;
end;
$$;

revoke all on function public.household_api(text, jsonb) from public, anon, authenticated;
grant execute on function public.household_api(text, jsonb) to authenticated;
