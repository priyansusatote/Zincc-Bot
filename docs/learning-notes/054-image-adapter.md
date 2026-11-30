# A configured image model is a separate capability

**Implemented and fixture-tested – multimodal routing and cancellation.** Text-to-vector design uses the ordinary model gateway. Raster generation sends JSON to an operator-configured image service. Editing sends the source PNG as multipart data. The adapter accepts bounded inline image bytes, validates PNG structure, reports the model and restricts concurrent requests. Its cancellation key contains the workspace, member and attempt. Closing a client request cannot prove the external process stopped computing.

The test runs a loopback HTTP server and inspects the actual generation and edit requests. It also delays a reply to check cancellation ownership. No live raster provider or billing was qualified. [Image adapter](../../src/main/java/io/zincc/knowledge/StudioImages.java) · [Contract test](../../src/test/java/io/zincc/knowledge/StudioImagesTest.java)
