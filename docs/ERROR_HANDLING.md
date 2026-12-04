# Error Handling

Expected validation and business failures return a human-readable `{ "error": "..." }` message with an appropriate 4xx status. Unknown API paths return 404 JSON. Malformed/oversized requests and unexpected server errors pass through centralized Express error handling; internal details are logged with a correlation ID and are not returned to clients.

The frontend currently reads the `error` property. Keep it stable. Never expose stack traces or raw database errors in responses.
