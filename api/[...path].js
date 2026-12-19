
/**
 * MAÇ REHBERİ
 * SofaScore API Proxy
 * Vercel Serverless Functions
 *
 * Routes:
 * /api/health
 * /api/v1/*
 */

const SOFASCORE_API = "https://www.sofascore.com";

const ALLOWED_ORIGINS = [
  "https://macrehberi.vercel.app",
  "http://localhost:3000",
  "http://localhost:5173"
];

const ALLOWED_ORIGIN_REGEX =
  /^https:\/\/macrehberi[a-z0-9-]*\.vercel\.app$/i;

// ------------------------------------------
// CORS
// ------------------------------------------

function getCors(req) {
  const origin = req.headers.origin || "";

  const allowed =
    ALLOWED_ORIGINS.includes(origin) ||
    ALLOWED_ORIGIN_REGEX.test(origin);

  const headers = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };

  if (allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

// ------------------------------------------
// CACHE TTL
// ------------------------------------------

function getTTL(path) {
  if (path.includes("/events/live")) return 10;
  if (path.includes("/incidents")) return 10;
  if (path.includes("/statistics")) return 20;
  if (path.includes("/lineups")) return 30;
  if (path.includes("/scheduled-events/")) return 60;
  if (path.includes("/standings/")) return 300;
  if (path.includes("/search/")) return 120;
  if (path.includes("/team/")) return 600;
  if (path.includes("/player/")) return 600;

  return 60;
}

// ------------------------------------------
// JSON RESPONSE
// ------------------------------------------

function sendJSON(res, status, data, cors) {
  res.statusCode = status;

  res.setHeader(
    "Content-Type",
    "application/json; charset=utf-8"
  );

  Object.entries(cors).forEach(([key, value]) => {
    res.setHeader(key, value);
  });

  res.end(JSON.stringify(data));
}

// ------------------------------------------
// MAIN HANDLER
// ------------------------------------------

export default async function handler(req, res) {

  const cors = getCors(req);

  Object.entries(cors).forEach(([key, value]) => {
    res.setHeader(key, value);
  });

  res.setHeader("X-Proxy-Platform", "Vercel");

  // OPTIONS
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  // GET ONLY
  if (req.method !== "GET") {
    return sendJSON(res, 405, {
      success: false,
      error: "Method not allowed"
    }, cors);
  }

  // REQUEST URL
  const url = new URL(
    req.url,
    "https://vercel.internal"
  );

  // HEALTH CHECK
  if (url.pathname === "/api/health") {
    return sendJSON(res, 200, {
      success: true,
      status: "online",
      service: "Mac Rehberi SofaScore Proxy",
      platform: "Vercel Functions",
      upstream: SOFASCORE_API,
      example: "/api/v1/sport/football/events/live"
    }, cors);
  }

  // PATH VALIDATION
  if (
    !url.pathname.startsWith("/api/v1/") ||
    url.pathname.includes("\\") ||
    url.pathname.includes("..")
  ) {
    return sendJSON(res, 403, {
      success: false,
      error: "Invalid API endpoint",
      requested: url.pathname
    }, cors);
  }

  // TARGET URL
  const apiPath = url.pathname.replace(
    /^\/api\/v1/,
    "/api/v1"
  );

  const target =
    SOFASCORE_API + apiPath + url.search;

  try {

    // UPSTREAM REQUEST
    const upstream = await fetch(target, {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "Accept-Language": "en-US,en;q=0.9"
      },
      redirect: "follow",
      cache: "no-store"
    });

    const body = await upstream.text();

    // RESPONSE HEADERS
    res.setHeader(
      "X-Upstream-Status",
      String(upstream.status)
    );

    res.setHeader(
      "Content-Type",
      upstream.headers.get("Content-Type") ||
      "application/json; charset=utf-8"
    );

    // CACHE
    if (upstream.ok) {

      const ttl = getTTL(url.pathname);

      res.setHeader(
        "Cache-Control",
        `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=5`
      );

    } else {

      res.setHeader(
        "Cache-Control",
        "no-store"
      );

    }

    // ORIGINAL UPSTREAM RESPONSE
    res.statusCode = upstream.status;

    return res.end(body);

  } catch (error) {

    res.setHeader("Cache-Control", "no-store");

    res.setHeader(
      "X-Upstream-Status",
      "CONNECTION_ERROR"
    );

    return sendJSON(res, 502, {
      success: false,
      error: "Upstream request failed",
      message: error.message
    }, cors);

  }
}
