# Dating App Backend | 25 December 2026

## Committed work

- Added guest messaging APIs so event partners can check guest counts, view templates and send custom or preset messages. Added event, date and host access checks.
- Integrated guest messages with push notifications, added Firebase delivery diagnostics and prepared a Postman collection.
- Added APIs for users to submit host ratings and reviews, view their own reviews and browse reviews by host. Hosts can also retrieve reviews they received.
- Added host review SQL setup and checks for booking ownership, payment, booking status, cancellations and event completion. Added host selection for events with multiple hosts.
- Added a paginated history of the user's published organizer reviews with filters for business, event and event date. Included organizer replies and business details.
- Updated My Tickets responses to include organizer profiles, business branding and host details.
- Removed employee authentication and permission checks from the partner incident report list and resolve routes. Resolutions now record a null reviewer.

**Release risk** — Verify admin access controls before deployment and restore reviewer tracking for incident resolutions.

## Seven new API endpoints

Local base URL is `http://localhost:4000/api`.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/event-partner/events/:eventId/guest-messages` | Organizers and hosts can view the eligible guest count and available message templates for an event. |
| POST | `/event-partner/events/:eventId/guest-messages` | Organizers and hosts can send a custom message or a preset notification to eligible event guests. |
| POST | `/users/events/bookings/:bookingId/reviews/host` | Guests with an eligible paid booking can rate and review an assigned host after the event ends. |
| GET | `/users/host-reviews/me` | Users can view the ratings and reviews they submitted for event hosts. |
| GET | `/users/hosts/:hostId/reviews` | Users can read guest reviews for a specific host. |
| GET | `/event-partner/host-management/reviews` | Hosts can view the ratings and reviews they received from guests. |
| GET | `/users/organizer-reviews/me` | Users can browse their published organizer reviews and filter them by business, event or event date. |

## Staged changes

- Enabled MSG91 OTP delivery and verification for event partners and disabled the fixed development OTP flow.
- Removed the default user login OTP, required a configured six-digit value for fixed OTP mode and added configuration diagnostics.

## Verification

Confirmed that the sample host-review booking belongs to the identified user and has confirmed and paid status. No review was submitted. End-to-end testing remains pending.

Three commits (`61707d2`, `a1c7de7`, `7d7fa49`) and two staged authentication files were reviewed. The two Prisma files flagged by Git showed no content differences.
