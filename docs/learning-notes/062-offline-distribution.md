# Disconnected installation

**Implemented and evaluated on Linux amd64 containers under Windows Docker Desktop.** The loader verifies a separately trusted digest, each file and the loaded image identities. The schema owner runs migrations once. The API starts with its restricted login. A private install directory holds generated credentials outside the transferable release.

Docker Desktop's internal-only network suppressed directly published ports during testing. The final layout gives a small proxy two fixed upstreams and exposes only loopback listeners. The core service can still resolve its local identity issuer while operating without an Internet route. The optional text-model overlay needs preloaded weights and separate hardware qualification. [Architecture decision](../architecture-decisions/0023-release-admission-and-offline-install.md)
