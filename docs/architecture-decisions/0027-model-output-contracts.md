# ADR 0027 — Decode model proposals before handing them to features

Adopted in the local workbench on 4 December 2026.

Workflow packs, Studio, GitHub and the agent harness interpreted Markdown fences and ambiguous JSON differently. Normalizing a proposal inside a framework could also discard evidence of duplicate keys before Spring saw them.

Spring now reads the entire bounded reply. The strict JSON API requires a raw object. Draft consumers accept one raw object or one complete JSON code block and receive a parsed tree. Each consumer owns its domain checks. The framework bridge validates the original model reply before handing normalized JSON to the worker.

Searching for the first pair of braces can misread examples or choose between conflicting proposals. A second model call to repair the reply adds cost and can change the proposed operation. The chosen contract rejects ambiguity, so an otherwise understandable reply with surrounding commentary can require a user retry. Tests cover these rejections, both route capabilities, and preservation of the approval step. [Verification and walkthrough](../learning-notes/070-model-output.md)
