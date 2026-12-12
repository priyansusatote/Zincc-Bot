# 093 · Workspace MCP registration

**Implemented and locally evaluated** · Protocol lifecycle, scoped credentials and tool discovery.

ToolTransport derives destinations from operator configuration. ToolDesk checks the current workspace before passing a registration to ToolCatalog. ContextTools negotiates the supported protocol and filters pages of tool metadata. A matching tool still needs an exact preview and approval. The endpoint is part of the reviewed specification.

RegisteredMcpTest starts a loopback HTTP server. It checks separate authorization, the MCP session header, a second catalog page and denial of an unlisted tool. A service key has the permissions of the service account. Only expose operations suitable for everyone in the registered workspace. Production third-party OAuth and long-lived SSE reconnection remain separate concerns.
