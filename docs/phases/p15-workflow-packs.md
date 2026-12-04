# P15 · Business and daily-life workflow packs

The owner authorized P15.1–P15.9 as one batch. Open **Workflow packs** in the signed-in workbench. Choose a pack, supply evidence, review the calculated case and record it. **Draft fields from a brief** sends the entered brief to the chosen model. The server accepts field values that occur in that brief. Public research sends the separately entered search terms to the configured search service. A case can be prepared entirely by hand.

The draft form counts values it actually accepted. A date or listed choice the browser cannot represent preserves the previous value. A timeout, an unavailable provider and an unusable model reply have separate recovery messages. [Implementation and examples](../learning-notes/070-model-output.md)

| Pack | Working path | Qualification boundary |
| --- | --- | --- |
| Sales | Search public sources, cite a page, count distinct matched criteria, deduplicate the local reference and export an email draft. The Frappe adapter requires one lead with the reviewed email, sends the reviewed message and checks the communication record. | CRM send confirmation depends on the configured mail transport. |
| Recruiting | Link a job requirement to source evidence, prepare a tentative interview event or add a note to a Frappe HRMS application. Selection and hiring remain human decisions. | Calendar and ATS are separate destinations. The calendar export is available with either configuration. |
| Support | Prepare a sourced reply. Frappe verifies the issue reporter before dispatch. A separate **Support refund** action checks the refundable USD balance on a Stripe test charge and reads back the exact refund. | Reply credentials cannot issue a refund. Generic customer-account administration needs its own adapter. |
| Expenses | Import the amount and revision from a private PDF dashboard, enter an independent statement charge, reconcile subtotal plus tax and export a ledger CSV. A differing amount, currency or revision stops the operation. | Local reconciled ledger and CSV. There is no external accounting-system posting connector in this release. |
| Subscriptions and returns | Track deadlines, prepare a claim, record a merchant confirmation, or disable renewal at period end on an explicitly selected Stripe test subscription. | Merchant claim handling uses a handoff and a user-supplied confirmation. A provider read-back has a separate status. |
| Travel and bookings | Compare an itinerary and inclusive price against a budget. Workspace owners can publish a time-limited offer with capacity. Members can reserve one slot, download a receipt and cancel before expiry. | The implemented inventory is a real unpaid workspace reservation. It does not ticket an airline itinerary or charge a card. |
| Permits and inspections | Prepare a San Francisco DBI inspection request tied to an issued permit. Check the city's published filing number, date and status. Export an inspection calendar entry. | A registry match verifies filing of the permit. The applicant completes identification, signatures, payment and inspection scheduling in the municipal portal. [City instructions](https://www.sf.gov/schedule-and-pay-your-inspection) |
| Home and family | Keep a private maintenance case and publish a tentative reminder to an explicitly configured shared CalDAV calendar. Confirm its UID, dates, title and description by reading it back. | Sharing follows the destination calendar's access rules. Household device actuation requires a separate device-specific grant. |
| Trading | Research a symbol, simulate a specific limit order, compare a fresh IEX trade against that limit on demand and optionally submit to Alpaca Paper. Read back the broker's symbol, side, quantity, limit and order identity. | A stale quote cannot trigger a fresh alert. Scenario fills use user-supplied prices. Live-money orders and background market monitoring remain unqualified. |

## Receipts and recovery

### Local qualification on 3 December 2026

The signed-in Edge qualification recorded and exported a synthetic case for each of the nine areas plus the separately scoped refund action. It imported the saved invoice dashboard, reconciled 17.00 USD, reserved and cancelled an unpaid workspace slot, and extracted a reminder date through the configured TokenRouter free model. The San Francisco lookup independently returned the published filing date of 29 June 2018 for permit 201806293452.

A real Radicale 3.9.2 instance accepted a tentative event and returned the expected fields. An isolated ERPNext v16.62.0 site matched the synthetic CRM lead and issue reporter. Its mail queue delivered the two messages to a local SMTP sink. Each adapter then read back its own communication record. Frappe HRMS v16.60.2 accepted a sourced note on a synthetic applicant, and a second read returned the same note receipt. No customer or candidate was contacted. PostgreSQL tests covered concurrent last-slot claims, repeat cancellation and a lost calendar response. Stripe refunds and Alpaca Paper order matching have synthetic contract coverage. Operator account acceptance for those hosted services remains open.

The final signed-in release check on 4 December repeated the nine areas, refund handoff, registry lookup, reservation cancellation and model draft. TokenRouter extracted the supplied date. One earlier run timed out waiting for model output and the Numes free route returned HTTP 502 on a separate attempt. The route was explicitly selected for each run.

The calendar and ERP versions above are qualification fixtures. The application uses its existing Java HTTP client, PostgreSQL, Spring and React dependencies. The isolated ERP suite is in [WorkflowErpTest](../../src/test/java/io/zincc/integrations/WorkflowErpTest.java). Run it only against a synthetic local site and a capture-only mail transport. Its HRMS test requires a synthetic Job Applicant identifier. The web service must load the installed HRMS application before that test runs.

Run the [browser probe](../../frontend/tools/qualify-workflow-packs.mjs) against a local synthetic workspace with `ZINCC_TEST_USERNAME` and `ZINCC_TEST_PASSWORD`. Optional variables `ZINCC_TEST_RECEIPT_DASHBOARD`, `ZINCC_TEST_PUBLIC_FILING` and `ZINCC_TEST_PLANNER_ROUTE` enable the corresponding live checks. Run the [calendar harness](../../tools/qualify_workflow_calendar.py) with Radicale installed in the test Python environment. Its synthetic server and storage are temporary.

**Recorded in Zincc** means the private case exists. A downloaded handoff belongs to the user until submitted. **External confirmation supplied by you** records the evidence URL entered by the operator. **Confirmed by provider** requires an independent provider read. A check of a permit filing or a tentative calendar event does not imply a city inspection was booked.

A provider grant binds one workspace and principal. Approval commits a dispatch claim before the external call. After a timeout, **Check provider receipt** reads the target without resending the action. If the provider permanently lacks a matching record, the case stays unresolved. The workbench lists the latest 100 cases. Workspace offers are shared with current members. Private case inputs and receipts are owner-scoped.

## Optional operator configuration

Set these in the workbench service environment and restart it. Find the workspace UUID in its API path and the principal UUID in the operator's workspace membership records. Never use a display name as an authorization identifier. The built-in ledger, workspace reservations and file exports work without provider credentials.

| Environment variables | Purpose |
| --- | --- |
| `ZINCC_PACK_WORKSPACE`, `ZINCC_PACK_OWNER` | Bind optional provider grants to one workspace and principal per deployment. |
| `ZINCC_PACK_CALDAV_COLLECTION`, `ZINCC_PACK_CALDAV_USER`, `ZINCC_PACK_CALDAV_PASSWORD` | Writable calendar collection with a trailing slash. Use HTTPS. The local test profile also accepts a literal loopback HTTP address. |
| `ZINCC_PACK_FRAPPE_ORIGIN`, `ZINCC_PACK_FRAPPE_KEY`, `ZINCC_PACK_FRAPPE_SECRET`, `ZINCC_PACK_FRAPPE_PACKS` | Exact HTTPS ERP origin and operator-granted comma-separated packs from `sales,support,recruiting`. A literal IPv4 loopback origin with a port is supported for isolated tests. Grant the Frappe user the required record, communication and email rights. Recruiting requires the Job Applicant document type. The recruiting action uses the ATS when enabled. |
| `ZINCC_PACK_STRIPE_TEST_KEY` | Test-mode subscription read/update. |
| `ZINCC_PACK_STRIPE_REFUND_TEST_KEY` | Separate restricted test key with charge read and refund read/create. Refunds currently accept USD. |
| `ZINCC_PACK_ALPACA_PAPER_KEY`, `ZINCC_PACK_ALPACA_PAPER_SECRET` | Alpaca paper credentials and IEX data entitlement. The order endpoint is fixed to the paper host. |

The disconnected profile disables hosted dispatch, public filing lookup and hosted market data. No new credentials are inherited from an existing Gmail, Slack, Calendar or GitHub connection.

[Architecture decision](../architecture-decisions/0026-workflow-receipts.md) · [Learning and verification](../learning-notes/069-workflow-packs.md)
