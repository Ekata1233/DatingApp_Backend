# Mobile OTP token rollout

Apply Prisma migration `20261229110000_mobile_refresh_tokens` before deploying
the server. Existing sessions remain valid until their original expiry or
revocation. They receive refresh credentials on the next successful OTP login.

## Login

Send `"supportsRefresh": true` in the JSON body of `POST /api/user/verify-otp`
only once the client implements renewal. This selects a 900-second access token
by default. Set `MOBILE_ACCESS_TOKEN_SECONDS` to override this for refresh-capable
clients (1–2592000 seconds). Omitting the flag preserves the 30-day login JWT.

The response keeps `data.token` as an alias of `data.accessToken`. It also
includes `data.refreshToken`, `data.expiresIn` (seconds) and
`data.refreshTokenExpiresAt` (UTC). Store credentials in secure device storage.
Keep refresh tokens out of logs, URLs and socket handshakes.

## Renewal

Before expiry or on HTTP 401 with `ACCESS_TOKEN_EXPIRED`, send one request
to `POST /api/user/refresh-token` with JSON body
`{"refreshToken":"<current refresh token>"}`. No bearer header is needed.
Share the in-flight request across callers. Save both replacement tokens together,
retry the original request once and reconnect Socket.IO with the new access
token in `auth.token`. Handle the socket event `ACCESS_TOKEN_EXPIRED` and
the same message on connection errors. Server-initiated disconnects require
an explicit reconnect after renewal.

Every successful refresh uses the short lifetime and consumes the old refresh
token. Previously issued access tokens remain usable until expiry or session
revocation. For new logins with `supportsRefresh: true`, set
`MOBILE_REFRESH_TOKEN_DAYS` to a positive whole number of days (default 30).
Rotation keeps the original expiry. Existing sessions and legacy 30-day logins
are unaffected by changes to this setting.
If a rotation response is lost, the old refresh token may already be invalid.
On `REFRESH_TOKEN_INVALID` or `SESSION_EXPIRED`, clear credentials and request
OTP login. For temporary network errors and HTTP 429, back off before retrying.
Use a valid access token for logout, refreshing first if necessary.
