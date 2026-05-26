import { neon } from '@neondatabase/serverless';

declare const process: {
  env: {
    DATABASE_URL?: string;
  };
};

const databaseUrl = process.env.DATABASE_URL;
const sql = databaseUrl ? neon(databaseUrl) : null;

type LapPayload = {
  driverName?: unknown;
  lapMs?: unknown;
  sector1Ms?: unknown;
  sector2Ms?: unknown;
  sector3Ms?: unknown;
};

function sendJson(response: any, status: number, body: unknown): void {
  response.status(status).json(body);
}

function parseMilliseconds(value: unknown): number | null {
  const numberValue = Number(value);
  if (!Number.isInteger(numberValue) || numberValue <= 0 || numberValue > 20 * 60 * 1000) {
    return null;
  }

  return numberValue;
}

async function ensureSchema(): Promise<void> {
  if (!sql) {
    throw new Error('DATABASE_URL is not configured.');
  }

  await sql`
    create table if not exists lap_times (
      id bigserial primary key,
      driver_name text not null,
      lap_ms integer not null,
      sector1_ms integer not null,
      sector2_ms integer not null,
      sector3_ms integer not null,
      created_at timestamptz not null default now()
    )
  `;

  await sql`
    create index if not exists lap_times_best_idx
    on lap_times (lower(driver_name), lap_ms asc, created_at asc)
  `;

  await sql`
    create index if not exists lap_times_lap_idx
    on lap_times (lap_ms asc, created_at asc)
  `;
}

export default async function handler(request: any, response: any): Promise<void> {
  response.setHeader('Cache-Control', 'no-store');

  if (!sql) {
    sendJson(response, 503, { error: 'Leaderboard database is not configured.' });
    return;
  }

  try {
    await ensureSchema();

    if (request.method === 'GET') {
      const records = await sql`
        with ranked_laps as (
          select
            driver_name,
            lap_ms,
            sector1_ms,
            sector2_ms,
            sector3_ms,
            created_at,
            row_number() over (
              partition by lower(driver_name)
              order by lap_ms asc, created_at asc
            ) as rank_for_driver
          from lap_times
        )
        select
          driver_name as "driverName",
          lap_ms as "lapMs",
          sector1_ms as "sector1Ms",
          sector2_ms as "sector2Ms",
          sector3_ms as "sector3Ms",
          created_at as "createdAt"
        from ranked_laps
        where rank_for_driver = 1
        order by lap_ms asc, created_at asc
        limit 20
      `;

      sendJson(response, 200, { records });
      return;
    }

    if (request.method === 'POST') {
      const payload = request.body as LapPayload;
      const driverName = typeof payload.driverName === 'string' ? payload.driverName.trim().slice(0, 24) : '';
      const lapMs = parseMilliseconds(payload.lapMs);
      const sector1Ms = parseMilliseconds(payload.sector1Ms);
      const sector2Ms = parseMilliseconds(payload.sector2Ms);
      const sector3Ms = parseMilliseconds(payload.sector3Ms);

      if (!driverName || lapMs === null || sector1Ms === null || sector2Ms === null || sector3Ms === null) {
        sendJson(response, 400, { error: 'Invalid lap payload.' });
        return;
      }

      if (Math.abs(lapMs - (sector1Ms + sector2Ms + sector3Ms)) > 1500) {
        sendJson(response, 400, { error: 'Sector times do not match lap time.' });
        return;
      }

      const [record] = await sql`
        insert into lap_times (driver_name, lap_ms, sector1_ms, sector2_ms, sector3_ms)
        values (${driverName}, ${lapMs}, ${sector1Ms}, ${sector2Ms}, ${sector3Ms})
        returning
          driver_name as "driverName",
          lap_ms as "lapMs",
          sector1_ms as "sector1Ms",
          sector2_ms as "sector2Ms",
          sector3_ms as "sector3Ms",
          created_at as "createdAt"
      `;

      sendJson(response, 201, { record });
      return;
    }

    response.setHeader('Allow', 'GET, POST');
    sendJson(response, 405, { error: 'Method not allowed.' });
  } catch {
    sendJson(response, 500, { error: 'Leaderboard request failed.' });
  }
}
