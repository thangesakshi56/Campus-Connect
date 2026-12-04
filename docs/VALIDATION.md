# Validation

Validate all request bodies, query values, headers used for idempotency, and resource identifiers on the server. Current limits include a 256 KiB JSON body, 120-character search term, 128-character idempotency key, 140-character destination name, 500-character report details, 1–20 route directions per route, and 1–240 minute route duration. Staff passwords are 8–128 characters; email fields are capped at 160 characters. Announcement dates use real `YYYY-MM-DD` dates with end not earlier than start.

Location updates require a positive integer `expectedVersion`; a stale value returns 409 with the latest admin view.

Database constraints remain the final integrity guard. Keep frontend error messages compatible with the API client.
