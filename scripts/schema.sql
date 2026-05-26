create table if not exists lap_times (
  id bigserial primary key,
  driver_name text not null,
  lap_ms integer not null,
  sector1_ms integer not null,
  sector2_ms integer not null,
  sector3_ms integer not null,
  created_at timestamptz not null default now()
);

create index if not exists lap_times_best_idx on lap_times (lower(driver_name), lap_ms asc, created_at asc);
create index if not exists lap_times_lap_idx on lap_times (lap_ms asc, created_at asc);
