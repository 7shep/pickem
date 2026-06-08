import { createClient } from "npm:@supabase/supabase-js@2";

const MLB_API_URL = "https://statsapi.mlb.com/api/v1/schedule";

type SyncRequest = {
  date?: string;
  startDate?: string;
  endDate?: string;
};

type NormalizedTeam = {
  externalId: string;
  name: string;
  abbreviation: string | null;
};

type NormalizedGame = {
  externalId: string;
  startTime: string;
  status: "scheduled" | "live" | "final" | "postponed" | "cancelled";
  homeTeamExternalId: string;
  awayTeamExternalId: string;
  homeScore: number | null;
  awayScore: number | null;
  winnerTeamExternalId: string | null;
};

type MlbTeamReference = {
  abbreviation?: string;
  id?: number;
  name?: string;
};

type MlbScheduleGame = {
  gameDate?: string;
  gamePk?: number;
  status?: {
    abstractGameState?: string;
  };
  teams?: {
    away?: {
      score?: number;
      team?: MlbTeamReference;
    };
    home?: {
      score?: number;
      team?: MlbTeamReference;
    };
  };
};

type MlbScheduleResponse = {
  dates?: Array<{
    games?: MlbScheduleGame[];
  }>;
};

type TeamRow = {
  id: string;
  external_id: string;
};

type SportRow = {
  id: string;
};

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-sync-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
};

function buildJsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
    status,
  });
}

function normalizeStatus(abstractGameState?: string): NormalizedGame["status"] {
  switch ((abstractGameState ?? "").toLowerCase()) {
    case "final":
      return "final";
    case "live":
      return "live";
    case "postponed":
    case "delayed":
      return "postponed";
    case "cancelled":
      return "cancelled";
    default:
      return "scheduled";
  }
}

function inferWinnerTeamExternalId(game: MlbScheduleGame): string | null {
  const homeScore = game.teams?.home?.score;
  const awayScore = game.teams?.away?.score;

  if (typeof homeScore !== "number" || typeof awayScore !== "number" || homeScore === awayScore) {
    return null;
  }

  const winnerTeam = homeScore > awayScore ? game.teams?.home?.team : game.teams?.away?.team;
  return winnerTeam?.id ? String(winnerTeam.id) : null;
}

function normalizeScheduleGames(payload: MlbScheduleResponse) {
  const teams = new Map<string, NormalizedTeam>();
  const games: NormalizedGame[] = [];

  for (const date of payload.dates ?? []) {
    for (const game of date.games ?? []) {
      const homeTeam = game.teams?.home?.team;
      const awayTeam = game.teams?.away?.team;

      if (!homeTeam?.id || !awayTeam?.id || !game.gamePk || !game.gameDate) {
        continue;
      }

      teams.set(String(homeTeam.id), {
        externalId: String(homeTeam.id),
        name: homeTeam.name,
        abbreviation: homeTeam.abbreviation ?? null,
      });
      teams.set(String(awayTeam.id), {
        externalId: String(awayTeam.id),
        name: awayTeam.name,
        abbreviation: awayTeam.abbreviation ?? null,
      });

      games.push({
        externalId: String(game.gamePk),
        startTime: game.gameDate,
        status: normalizeStatus(game.status?.abstractGameState),
        homeTeamExternalId: String(homeTeam.id),
        awayTeamExternalId: String(awayTeam.id),
        homeScore: typeof game.teams?.home?.score === "number" ? game.teams.home.score : null,
        awayScore: typeof game.teams?.away?.score === "number" ? game.teams.away.score : null,
        winnerTeamExternalId: normalizeStatus(game.status?.abstractGameState) === "final"
          ? inferWinnerTeamExternalId(game)
          : null,
      });
    }
  }

  return {
    games,
    teams: [...teams.values()],
  };
}

function resolveDateWindow(requestUrl: string, payload: SyncRequest) {
  const url = new URL(requestUrl);
  const date = payload.date ?? url.searchParams.get("date") ?? undefined;
  const startDate = payload.startDate ?? url.searchParams.get("startDate") ?? date ?? undefined;
  const endDate = payload.endDate ?? url.searchParams.get("endDate") ?? date ?? startDate ?? undefined;

  if (!startDate || !endDate) {
    const today = new Date().toISOString().slice(0, 10);
    return { endDate: today, startDate: today };
  }

  return { endDate, startDate };
}

function authorizeRequest(request: Request) {
  const expectedSecret = Deno.env.get("MLB_SYNC_SECRET")?.trim();

  if (!expectedSecret) {
    return;
  }

  const authorizationHeader = request.headers.get("authorization");
  const bearerToken = authorizationHeader?.replace(/^Bearer\s+/i, "");
  const headerToken = request.headers.get("x-sync-secret");
  const providedSecret = bearerToken || headerToken;

  if (providedSecret !== expectedSecret) {
    throw new Response("Unauthorized", { headers: corsHeaders, status: 401 });
  }
}

async function fetchSchedule(startDate: string, endDate: string) {
  const scheduleUrl = new URL(MLB_API_URL);
  scheduleUrl.searchParams.set("sportId", "1");
  scheduleUrl.searchParams.set("hydrate", "team");
  scheduleUrl.searchParams.set("startDate", startDate);
  scheduleUrl.searchParams.set("endDate", endDate);

  const response = await fetch(scheduleUrl);

  if (!response.ok) {
    throw new Error(`MLB schedule request failed with ${response.status}`);
  }

  return response.json();
}

async function ensureSport(supabaseAdmin: ReturnType<typeof createClient>) {
  const upsertResult = await supabaseAdmin
    .from("sports")
    .upsert(
      {
        active: true,
        key: "mlb",
        name: "MLB",
      },
      {
        onConflict: "key",
      },
    )
    .select("id")
    .single<SportRow>();

  if (upsertResult.error || !upsertResult.data) {
    throw new Error(`Unable to ensure MLB sport row: ${upsertResult.error?.message ?? "missing result"}`);
  }

  return upsertResult.data.id;
}

async function upsertTeams(
  supabaseAdmin: ReturnType<typeof createClient>,
  sportId: string,
  teams: NormalizedTeam[],
) {
  if (teams.length === 0) {
    return new Map<string, string>();
  }

  const teamPayload = teams.map((team) => ({
    abbreviation: team.abbreviation,
    external_id: team.externalId,
    name: team.name,
    sport_id: sportId,
  }));

  const upsertResult = await supabaseAdmin
    .from("teams")
    .upsert(teamPayload, {
      onConflict: "sport_id,external_id",
    });

  if (upsertResult.error) {
    throw new Error(`Unable to upsert teams: ${upsertResult.error.message}`);
  }

  const externalIds = teams.map((team) => team.externalId);
  const selectResult = await supabaseAdmin
    .from("teams")
    .select("id, external_id")
    .eq("sport_id", sportId)
    .in("external_id", externalIds);

  if (selectResult.error) {
    throw new Error(`Unable to read back teams: ${selectResult.error.message}`);
  }

  return new Map(
    (selectResult.data as TeamRow[]).map((team) => [team.external_id, team.id]),
  );
}

async function upsertGames(
  supabaseAdmin: ReturnType<typeof createClient>,
  sportId: string,
  games: NormalizedGame[],
  teamIdsByExternalId: Map<string, string>,
) {
  if (games.length === 0) {
    return 0;
  }

  const gamePayload = games.map((game) => {
    const homeTeamId = teamIdsByExternalId.get(game.homeTeamExternalId);
    const awayTeamId = teamIdsByExternalId.get(game.awayTeamExternalId);

    if (!homeTeamId || !awayTeamId) {
      throw new Error(`Missing team mapping for game ${game.externalId}`);
    }

    const winnerTeamId = game.winnerTeamExternalId
      ? teamIdsByExternalId.get(game.winnerTeamExternalId) ?? null
      : null;

    return {
      away_score: game.awayScore,
      away_team_id: awayTeamId,
      external_id: game.externalId,
      home_score: game.homeScore,
      home_team_id: homeTeamId,
      sport_id: sportId,
      start_time: game.startTime,
      status: game.status,
      winner_team_id: winnerTeamId,
    };
  });

  const upsertResult = await supabaseAdmin
    .from("games")
    .upsert(gamePayload, {
      onConflict: "sport_id,external_id",
    });

  if (upsertResult.error) {
    throw new Error(`Unable to upsert games: ${upsertResult.error.message}`);
  }

  return gamePayload.length;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    authorizeRequest(request);

    const payload = request.method === "POST"
      ? await request.json().catch(() => ({} as SyncRequest))
      : ({} as SyncRequest);

    const { startDate, endDate } = resolveDateWindow(request.url, payload);
    const schedulePayload = await fetchSchedule(startDate, endDate);
    const normalized = normalizeScheduleGames(schedulePayload);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for sync.");
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const sportId = await ensureSport(supabaseAdmin);
    const teamIdsByExternalId = await upsertTeams(supabaseAdmin, sportId, normalized.teams);
    const upsertedGames = await upsertGames(
      supabaseAdmin,
      sportId,
      normalized.games,
      teamIdsByExternalId,
    );

    return buildJsonResponse(200, {
      endDate,
      sport: "mlb",
      startDate,
      teamsUpserted: normalized.teams.length,
      gamesUpserted: upsertedGames,
    });
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }

    return buildJsonResponse(500, {
      error: error instanceof Error ? error.message : "Unknown sync failure",
    });
  }
});
