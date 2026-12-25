# Investigating Inkling in Cloudflare

In Workers Observability, filter by `$workers.scriptName = inkling` and
`message = inkling.request`. Group by operation and status. Use the trace ID
on an event to open the request waterfall. Cloudflare also associates logs
with the invocation's request ID and Ray ID. The application requestId is a
separate random value. Look for auth.session, D1, R2 and fetch spans beneath
the route span. A rejected session can end a request before any database work.

For a rolling 24-hour comparison, count invocation logs once per request,
calculate p50/p95/p99 of `$workers.wallTimeMs`, and divide 5xx responses by
the request count. Track 4xx separately. Compare CPU time against wall time.
Application durationMs stops when the response is returned, excluding streaming.
Use D1 Analytics for engine time and rows read/written. Compare that time with
binding spans to distinguish query cost from round trips.

## Before tracing

In the 24 hours ending around 2026-12-25 20:24 UTC, 24 timed Worker
invocations returned 200 (0% 5xx). Nearest-rank wall times were 103, 179
and 480 ms at p50, p95 and p99. The last figure is the sample maximum.
D1 reported 124 queries, 383 rows read and 56 written. Engine times were
0.19, 1.50 and 2.42 ms at the same percentiles. These are aggregate samples,
not route-specific targets. Exclude verification requests from comparisons.

To repeat the database measurement, use Cloudflare GraphQL Analytics with
the account ID and UTC bounds substituted below.

```graphql
{
 viewer {
  accounts(filter:{accountTag:"ACCOUNT_ID"}) {
   d1QueriesAdaptiveGroups(limit:1,filter:{databaseId:"6cc9d799-a795-46ac-8d7b-1d3da8a60284",datetime_geq:"START",datetime_lt:"END"}) {
    count
    sum{rowsRead rowsWritten queryDurationMs}
    quantiles{queryDurationMsP50 queryDurationMsP95 queryDurationMsP99}
   }
  }
 }
}
```

Keep query redaction enabled. Never add raw request data, SQL parameters,
error messages, or object keys to application telemetry. Platform metadata
can still include paths, network identifiers and binding details. Restrict
dashboard access accordingly. Check ingestion volume before increasing traffic.
