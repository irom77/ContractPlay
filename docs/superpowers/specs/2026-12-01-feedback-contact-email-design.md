# Optional feedback contact email

## Intent

Let players optionally leave an email address so an administrator can follow up on a feedback report.

## Goals and constraints

- Keep the field optional; reports without an address continue to work.
- Validate and bound the submitted address before storage.
- Store it on the report and expose it only in the authenticated admin detail response.
- Show a `mailto:` link in the admin report detail.
- Tell players that an address is optional and used for follow-up.
- Do not send automated mail or attach an address to previously submitted reports.

## Approaches

- **Store contact email with each report (chosen):** admins can follow up from the private inbox, and the existing report deletion lifecycle removes the address too.
- **Keep it only in the browser:** the address would not be available to an admin and would not enable follow-up.

## Implementation

Add nullable `contact_email` to `feedback_reports`, accept validated `contactEmail` on `POST /api/feedback`, return it only from report detail, and render it as an admin-only reply link. The client sends the field only when non-empty.
