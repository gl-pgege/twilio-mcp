# 0003: State

Server state: TanStack Query, one hook per endpoint in `features/<name>/api`, validated with `@twilio-mcp/contracts` schemas. Client state: React Context, scoped to the feature that needs it, with the context object and hook in a separate file from the provider. If a context updates frequently and causes re-render pain, move that state to a store library and record it in a new ADR.
