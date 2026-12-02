# Verifying an action in Windows Paint

**Implemented and experimentally evaluated** an application grant, exclusive desktop lease and local postcondition. The normal path starts in Customer runners. Pairing fixes the grant on the server, creating a job checks it, and only an active device can lease the job. On Windows the runner opens a fresh blank PNG in Paint, identifies its canvas and selects Pencil. Each stroke checks the document, foreground window, lease, canvas geometry and pointer position. Escape or local movement hands control back to the person. A remote pause or revoke cancels the server job and a subsequent heartbeat stops the driver.

An early test saved a PNG with a few lines. Paint had accepted the Save request, but its modern canvas had missed pointer samples. Verifying the saved pixels caught the incomplete drawing. The successful signed-in run used pointer motion events, waited for Paint to finish writing and checked the outline, wheel positions and background before issuing a receipt. A camera screenshot or a successful process exit alone could not establish that result.

The device returns a numeric verification receipt. The drawing and output path stay local. A cancelled job can leave a partially edited file. It cannot be marked successful after its lease has ended.

**Walkthrough.** [Spring broker](../../src/main/java/io/zincc/integrations/RunnerApi.java), [Windows driver](../../frontend/runner/PaintDriver.cs) and [database regression](../../src/test/java/io/zincc/integrations/RunnerLeaseTest.java).
