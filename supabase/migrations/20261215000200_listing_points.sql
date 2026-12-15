-- A location is an optional shared fact on the same RLS-protected listing.
-- Existing rows keep both columns NULL and retain their previous JSON shape.
alter table household_private.listings
  add column latitude numeric check (latitude between -90 and 90),
  add column longitude numeric check (longitude between -180 and 180),
  add constraint listing_point_pair check ((latitude is null) = (longitude is null));

-- Replace the two functions in place, retaining their existing permissions.
-- Only the listing projection and the add branch change. The point has no
-- bearing on consent or group fit.
-- Compute the entire board in one snapshot. Never return a preference row,
-- per-member verdict, cap-derived count, or reason for a failed comparison.
create or replace function household_private.board(h household_private.households, viewer uuid) returns jsonb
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
    ) || case when l.latitude is null then '{}'::jsonb
              else jsonb_build_object('point', jsonb_build_object('lat', l.latitude, 'lng', l.longitude))
         end as card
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

create or replace function public.household_api(action text, payload jsonb) returns jsonb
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
  coordinates jsonb;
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
      or jsonb_typeof(data) is distinct from 'object'
      or household_private.valid_listing(data - 'point') is not true then return invalid; end if;

    -- Only omission means "no point". Reject explicit JSON null, partial
    -- objects, extra fields and strings before casting the two numbers.
    coordinates := data->'point';
    if coordinates is not null then
      if not household_private.has_keys(coordinates, array['lat','lng'])
        or jsonb_typeof(coordinates->'lat') is distinct from 'number'
        or jsonb_typeof(coordinates->'lng') is distinct from 'number' then return invalid; end if;
      if (coordinates->'lat')::numeric not between -90 and 90
        or (coordinates->'lng')::numeric not between -180 and 180 then return invalid; end if;
    end if;
    insert into household_private.listings (
      household_id, author_id, title, url, area, rent, currency, beds, baths, furnished, commute, rooms,
      latitude, longitude
    ) values (
      home.id, actor, btrim(data->>'title'), data->>'url', btrim(data->>'area'),
      (data->'rent')::numeric, data->>'currency', (data->>'beds')::numeric, (data->>'baths')::numeric,
      (data->>'furnished')::boolean, (data->>'commute')::numeric,
      array(select x::numeric from jsonb_array_elements(data->'rooms') x),
      (coordinates->'lat')::numeric, (coordinates->'lng')::numeric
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
